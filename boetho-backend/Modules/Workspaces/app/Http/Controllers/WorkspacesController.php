<?php

namespace Modules\Workspaces\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Modules\Workspaces\Http\Resources\WorkspaceResource;
use Modules\Workspaces\Models\Workspace;
use Modules\Workspaces\Services\ApplicationPorts;

class WorkspacesController
{
    public function __construct(private ApplicationPorts $ports) {}

    public function index(Request $request): JsonResponse
    {
        $workspaces = Workspace::query()
            ->with('applications')
            ->orderBy('id')
            ->get();

        return response()->json([
            'workspaces' => WorkspaceResource::collection($workspaces)->resolve($request),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $fields = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'path' => ['required', 'string', 'max:4096', 'not_regex:/\x00/'],
            'applications' => ['sometimes', 'array', 'list', 'max:2000'],
            'applications.*' => ['required', 'array:name,path,command,port'],
            'applications.*.name' => ['required', 'string', 'max:255'],
            'applications.*.path' => ['required', 'string', 'max:4096', 'not_regex:/\x00/'],
            'applications.*.command' => ['required', 'string', 'max:4096', 'not_regex:/\x00/'],
            'applications.*.port' => ['nullable', 'integer', 'between:1,65535'],
        ]);

        $workspace = DB::transaction(function () use ($request, $fields): Workspace {
            $this->ports->lock();
            $workspace = Workspace::query()
                ->where('path', $fields['path'])
                ->oldest('id')
                ->first();

            if ($workspace === null) {
                $workspace = Workspace::query()->create(['name' => $fields['name'], 'path' => $fields['path']]);
            }

            $this->importApplications($request, $workspace, $fields['applications'] ?? []);

            return $workspace->load('applications');
        }, 3);

        return response()->json([
            'workspace' => (new WorkspaceResource($workspace))->resolve($request),
        ], $workspace->wasRecentlyCreated ? 201 : 200);
    }

    public function update(Request $request, string $workspaceId): JsonResponse
    {
        $workspace = DB::transaction(function () use ($request, $workspaceId): Workspace {
            $this->ports->lock();
            $workspace = Workspace::query()->findOrFail($workspaceId);

            $workspace->update($request->validate([
                'name' => ['required', 'string', 'max:255'],
            ]));

            return $workspace->load('applications');
        }, 3);

        return response()->json([
            'workspace' => (new WorkspaceResource($workspace))->resolve($request),
        ]);
    }

    public function destroy(string $workspaceId): Response
    {
        DB::transaction(function () use ($workspaceId): void {
            $this->ports->lock();
            Workspace::query()->findOrFail($workspaceId)->delete();
        }, 3);

        return response()->noContent();
    }

    /** @param list<array{name: string, path: string, command: string, port?: int|string|null}> $applications */
    private function importApplications(Request $request, Workspace $workspace, array $applications): void
    {
        if ($applications === []) {
            return;
        }

        $seen = [];
        foreach ($workspace->applications as $application) {
            $seen[$application->path][$application->command] = true;
            $seen[$application->path][$this->discoveryCommand($application->command, $application->port)] = true;
        }

        $ports = [];
        $newApplications = [];
        foreach ($applications as $index => $application) {
            $port = isset($application['port']) ? (int) $application['port'] : null;
            $path = $application['path'];
            $command = $application['command'];
            $discoveryCommand = $this->discoveryCommand($command, $port);
            if (isset($seen[$path][$command]) || isset($seen[$path][$discoveryCommand])) {
                continue;
            }

            $seen[$path][$command] = true;
            $seen[$path][$discoveryCommand] = true;
            if ($port !== null) {
                $ports["applications.{$index}.port"] = $port;
            }
            $newApplications[] = $application;
        }

        $this->ports->assertAvailable($request, $ports);
        $workspace->applications()->createMany($newApplications);
    }

    private function discoveryCommand(string $command, ?int $port): string
    {
        $laravel = '/\A(php artisan (?:serve|reverb:start) --host=127\.0\.0\.1 --port=)(\d+)\z/';
        $vite = '/\A((?:npm run (?:dev|start) --|(?:pnpm|yarn|bun) run (?:dev|start)) --port )(\d+)( --strictPort)\z/';
        if ($port !== null && (preg_match($laravel, $command, $matches) || preg_match($vite, $command, $matches))
            && (int) $matches[2] === $port) {
            return $matches[1].'{port}'.($matches[3] ?? '');
        }

        return $command;
    }
}

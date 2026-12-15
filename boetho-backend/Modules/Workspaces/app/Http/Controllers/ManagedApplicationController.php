<?php

namespace Modules\Workspaces\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Modules\Workspaces\Http\Resources\ManagedApplicationResource;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;
use Modules\Workspaces\Services\ApplicationPorts;

class ManagedApplicationController
{
    public function __construct(private ApplicationPorts $ports) {}

    public function store(Request $request, string $workspaceId): JsonResponse
    {
        $application = DB::transaction(function () use ($request, $workspaceId): ManagedApplication {
            $this->ports->lock();
            $workspace = Workspace::query()->findOrFail($workspaceId);
            $fields = $this->validated($request);
            $this->ports->assertAvailable($request, isset($fields['port']) ? ['port' => (int) $fields['port']] : []);

            return $workspace->applications()->create($fields);
        }, 3);

        return response()->json([
            'application' => (new ManagedApplicationResource($application))->resolve($request),
        ], 201);
    }

    public function update(Request $request, string $applicationId): JsonResponse
    {
        $application = DB::transaction(function () use ($request, $applicationId): ManagedApplication {
            $this->ports->lock();
            $application = ManagedApplication::query()->findOrFail($applicationId);
            $fields = $this->validated($request, 'sometimes');
            $this->ports->assertAvailable($request, isset($fields['port']) ? ['port' => (int) $fields['port']] : [], $application);
            $application->update($fields);

            return $application;
        }, 3);

        return response()->json([
            'application' => (new ManagedApplicationResource($application))->resolve($request),
        ]);
    }

    public function destroy(string $applicationId): Response
    {
        DB::transaction(function () use ($applicationId): void {
            $this->ports->lock();
            ManagedApplication::query()->findOrFail($applicationId)->delete();
        }, 3);

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, string $presence = 'required'): array
    {
        $required = $presence === 'sometimes' ? ['sometimes', 'required'] : ['required'];

        return $request->validate([
            'name' => [...$required, 'string', 'max:255'],
            'path' => [...$required, 'string', 'max:4096', 'not_regex:/\x00/'],
            'command' => [...$required, 'string', 'max:4096', 'not_regex:/\x00/'],
            'port' => ['nullable', 'integer', 'between:1,65535'],
        ]);
    }
}

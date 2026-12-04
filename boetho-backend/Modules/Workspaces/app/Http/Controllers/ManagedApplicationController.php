<?php

namespace Modules\Workspaces\Http\Controllers;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Modules\IdentityAccess\Models\User;
use Modules\Workspaces\Http\Resources\ManagedApplicationResource;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;

class ManagedApplicationController
{
    public function store(Request $request, string $workspaceId): JsonResponse
    {
        $workspace = Workspace::query()
            ->whereBelongsTo($request->user(), 'user')
            ->findOrFail($workspaceId);

        $fields = $this->validated($request);
        $application = DB::transaction(function () use ($request, $workspace, $fields): ManagedApplication {
            $this->assertPortAvailable($request, $fields['port'] ?? null);

            return $workspace->applications()->create($fields);
        }, 3);

        return response()->json([
            'application' => (new ManagedApplicationResource($application))->resolve($request),
        ], 201);
    }

    public function update(Request $request, string $applicationId): JsonResponse
    {
        $application = DB::transaction(function () use ($request, $applicationId): ManagedApplication {
            $application = $this->findOwnedApplication($request, $applicationId);
            $fields = $this->validated($request, 'sometimes');
            $this->assertPortAvailable($request, $fields['port'] ?? null, $application);
            $application->update($fields);

            return $application;
        }, 3);

        return response()->json([
            'application' => (new ManagedApplicationResource($application))->resolve($request),
        ]);
    }

    public function destroy(Request $request, string $applicationId): Response
    {
        $this->findOwnedApplication($request, $applicationId)->delete();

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

    private function findOwnedApplication(Request $request, string $applicationId): ManagedApplication
    {
        return ManagedApplication::query()
            ->whereHas('workspace', fn (Builder $query) => $query->whereBelongsTo($request->user(), 'user'))
            ->findOrFail($applicationId);
    }

    private function assertPortAvailable(Request $request, int|string|null $port, ?ManagedApplication $current = null): void
    {
        if ($port === null) {
            return;
        }

        if (getenv('BOETHEOS_DESKTOP_KEY', true) && (int) $request->server('SERVER_PORT') === (int) $port) {
            throw ValidationException::withMessages(['port' => 'This port is reserved by the local Boetheos API.']);
        }

        $user = $request->user();
        // Serialize port assignments per account, including writes to different workspaces.
        User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();

        $claimed = ManagedApplication::query()
            ->where('port', $port)
            ->whereHas('workspace', fn (Builder $query) => $query->whereBelongsTo($user, 'user'))
            ->when($current, fn (Builder $query) => $query->whereKeyNot($current->getKey()))
            ->exists();

        if ($claimed) {
            throw ValidationException::withMessages(['port' => 'This port is already assigned to another application in your workspaces.']);
        }
    }
}

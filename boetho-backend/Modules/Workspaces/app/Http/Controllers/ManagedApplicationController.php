<?php

namespace Modules\Workspaces\Http\Controllers;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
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

        $application = $workspace->applications()->create($this->validated($request));

        return response()->json([
            'application' => (new ManagedApplicationResource($application))->resolve($request),
        ], 201);
    }

    public function update(Request $request, string $applicationId): JsonResponse
    {
        $application = $this->findOwnedApplication($request, $applicationId);
        $application->update($this->validated($request, 'sometimes'));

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
}

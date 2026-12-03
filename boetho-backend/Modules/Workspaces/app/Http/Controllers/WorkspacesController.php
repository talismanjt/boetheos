<?php

namespace Modules\Workspaces\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Modules\Workspaces\Http\Resources\WorkspaceResource;
use Modules\Workspaces\Models\Workspace;

class WorkspacesController
{
    public function index(Request $request): JsonResponse
    {
        $workspaces = Workspace::query()
            ->whereBelongsTo($request->user(), 'user')
            ->with('applications')
            ->orderBy('id')
            ->get();

        return response()->json([
            'workspaces' => WorkspaceResource::collection($workspaces)->resolve($request),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $workspace = new Workspace($request->validate([
            'name' => ['required', 'string', 'max:255'],
            'path' => ['required', 'string', 'max:4096', 'not_regex:/\x00/'],
        ]));

        $workspace->user()->associate($request->user());
        $workspace->save();

        return response()->json([
            'workspace' => (new WorkspaceResource($workspace->load('applications')))->resolve($request),
        ], 201);
    }

    public function destroy(Request $request, string $workspaceId): Response
    {
        Workspace::query()
            ->whereBelongsTo($request->user(), 'user')
            ->findOrFail($workspaceId)
            ->delete();

        return response()->noContent();
    }
}

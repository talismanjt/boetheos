<?php

namespace Modules\Workspaces\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Modules\Workspaces\Models\Workspace;

/** @mixin Workspace */
class WorkspaceResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'path' => $this->path,
            'applications' => ManagedApplicationResource::collection($this->whenLoaded('applications')),
        ];
    }
}

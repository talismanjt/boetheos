<?php

namespace Modules\Workspaces\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Modules\Workspaces\Models\ManagedApplication;

/** @mixin ManagedApplication */
class ManagedApplicationResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'path' => $this->path,
            'command' => $this->command,
            'port' => $this->port,
        ];
    }
}

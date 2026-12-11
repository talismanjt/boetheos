<?php

namespace Modules\Workspaces\Services;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Modules\Workspaces\Models\ManagedApplication;
use RuntimeException;

class ApplicationPorts
{
    /** Take a write lock before any catalog reads in the transaction, including on SQLite. */
    public function lock(): void
    {
        if (DB::table('workspace_catalog_lock')->where('id', 1)->increment('revision') !== 1) {
            throw new RuntimeException('The workspace catalog lock is missing.');
        }
    }

    /** @param array<string, int> $ports Ports keyed by validation field. */
    public function assertAvailable(Request $request, array $ports, ?ManagedApplication $current = null): void
    {
        if ($ports === []) {
            return;
        }

        $claimed = ManagedApplication::query()
            ->whereIn('port', array_values($ports))
            ->when($current, fn (Builder $query) => $query->whereKeyNot($current->getKey()))
            ->pluck('port')
            ->flip()
            ->all();
        $apiPort = (int) $request->server('SERVER_PORT');

        foreach ($ports as $field => $port) {
            if ($apiPort === $port) {
                throw ValidationException::withMessages([$field => "Port {$port} is reserved by the local Boetheos API."]);
            }
            if (isset($claimed[$port])) {
                throw ValidationException::withMessages([$field => "Port {$port} is already assigned to another application in your workspaces or selection."]);
            }
            $claimed[$port] = true;
        }
    }
}

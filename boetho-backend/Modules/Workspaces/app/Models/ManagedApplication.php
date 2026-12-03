<?php

namespace Modules\Workspaces\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\UseFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Modules\Workspaces\Database\Factories\ManagedApplicationFactory;

#[UseFactory(ManagedApplicationFactory::class)]
#[Fillable(['name', 'path', 'command', 'port'])]
class ManagedApplication extends Model
{
    /** @use HasFactory<ManagedApplicationFactory> */
    use HasFactory;

    /** @return BelongsTo<Workspace, $this> */
    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['port' => 'integer'];
    }
}

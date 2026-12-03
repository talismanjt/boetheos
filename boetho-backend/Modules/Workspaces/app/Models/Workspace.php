<?php

namespace Modules\Workspaces\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\UseFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Modules\IdentityAccess\Models\User;
use Modules\Workspaces\Database\Factories\WorkspaceFactory;

#[UseFactory(WorkspaceFactory::class)]
#[Fillable(['name', 'path'])]
class Workspace extends Model
{
    /** @use HasFactory<WorkspaceFactory> */
    use HasFactory;

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<ManagedApplication, $this> */
    public function applications(): HasMany
    {
        return $this->hasMany(ManagedApplication::class)->orderBy('id');
    }
}

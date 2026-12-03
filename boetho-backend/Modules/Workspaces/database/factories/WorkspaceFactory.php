<?php

namespace Modules\Workspaces\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\IdentityAccess\Models\User;
use Modules\Workspaces\Models\Workspace;

/** @extends Factory<Workspace> */
class WorkspaceFactory extends Factory
{
    protected $model = Workspace::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'name' => fake()->words(2, true),
            'path' => '/projects/'.fake()->slug(2),
        ];
    }
}

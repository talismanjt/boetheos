<?php

namespace Modules\Workspaces\Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;

/** @extends Factory<ManagedApplication> */
class ManagedApplicationFactory extends Factory
{
    protected $model = ManagedApplication::class;

    /** @return array<string, mixed> */
    public function definition(): array
    {
        return [
            'workspace_id' => Workspace::factory(),
            'name' => fake()->words(2, true),
            'path' => fake()->slug(2),
            'command' => 'npm run dev',
            'port' => fake()->numberBetween(3000, 9999),
        ];
    }
}

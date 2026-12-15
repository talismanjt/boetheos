<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class WorkspaceCatalogMigrationTest extends TestCase
{
    public function test_upgrade_keeps_existing_workspaces_and_their_services(): void
    {
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');
        $this->artisan('migrate', [
            '--path' => [
                'database/migrations/0001_01_01_000000_create_users_table.php',
                'Modules/Workspaces/database/migrations/2026_12_03_090348_create_workspaces_table.php',
                'Modules/Workspaces/database/migrations/2026_12_03_090349_create_managed_applications_table.php',
            ],
        ])->assertExitCode(0);

        DB::table('users')->insert([
            ['id' => 7, 'name' => 'First', 'email' => 'first@example.test', 'password' => 'legacy'],
            ['id' => 8, 'name' => 'Second', 'email' => 'second@example.test', 'password' => 'legacy'],
        ]);
        DB::table('workspaces')->insert([
            ['id' => 11, 'user_id' => 7, 'name' => 'First workspace', 'path' => '/first'],
            ['id' => 12, 'user_id' => 8, 'name' => 'Second workspace', 'path' => '/second'],
        ]);
        DB::table('managed_applications')->insert([
            'id' => 21, 'workspace_id' => 11, 'name' => 'Service', 'path' => '/first/app', 'command' => 'npm run dev', 'port' => 3000,
        ]);

        $this->artisan('migrate', [
            '--path' => 'Modules/Workspaces/database/migrations/2026_12_10_124805_remove_account_ownership_from_workspaces.php',
        ])->assertExitCode(0);
        DB::table('workspaces')->insert(['id' => 13, 'name' => 'Local workspace', 'path' => '/local']);
        DB::table('users')->whereIn('id', [7, 8])->delete();

        $this->assertDatabaseHas('workspaces', ['id' => 11, 'user_id' => 7]);
        $this->assertDatabaseHas('workspaces', ['id' => 12, 'user_id' => 8]);
        $this->assertDatabaseHas('workspaces', ['id' => 13, 'user_id' => null]);
        $this->assertDatabaseHas('managed_applications', ['id' => 21, 'workspace_id' => 11, 'port' => 3000]);
        $this->assertDatabaseHas('workspace_catalog_lock', ['id' => 1]);
    }
}

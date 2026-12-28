<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;
use Tests\TestCase;

class WorkspaceImportTest extends TestCase
{
    use RefreshDatabase;
    use VerifiesDesktopConnection;

    public function test_import_creates_one_workspace_with_all_selected_services(): void
    {
        $this->verifyDesktop();
        $path = '/projects/example';
        $frontend = [
            'name' => 'Frontend',
            'path' => $path.'/frontend ',
            'command' => 'npm run dev -- --port 5173 --strictPort',
            'port' => 5173,
        ];
        $worker = ['name' => 'Worker', 'path' => $path, 'command' => 'php artisan queue:work'];

        $response = $this->postJson('/api/workspaces', [
            'name' => 'Example',
            'path' => $path,
            'applications' => [$frontend, $worker],
        ]);

        $id = $response->assertCreated()
            ->assertJsonCount(2, 'workspace.applications')
            ->assertJsonPath('workspace.applications.0.path', $frontend['path'])
            ->assertJsonPath('workspace.applications.0.port', 5173)
            ->assertJsonPath('workspace.applications.1.port', null)
            ->json('workspace.id');
        $this->assertDatabaseHas('workspaces', ['id' => $id, 'path' => $path, 'user_id' => null]);
        $this->assertDatabaseHas('managed_applications', [...$frontend, 'workspace_id' => $id]);
        $this->assertDatabaseHas('managed_applications', [...$worker, 'workspace_id' => $id, 'port' => null]);
    }

    public function test_import_reuses_a_workspace_and_deduplicates_services_on_retry(): void
    {
        $workspace = Workspace::factory()->create(['name' => 'Existing', 'path' => '/projects/example']);
        $frontend = ManagedApplication::factory()->for($workspace)->create([
            'name' => 'Renamed frontend',
            'path' => $workspace->path,
            'command' => 'npm run dev -- --port 5173 --strictPort',
            'port' => 5173,
        ]);
        $this->verifyDesktop();
        $payload = [
            'name' => 'Scanned title',
            'path' => $workspace->path,
            'applications' => [
                [
                    'name' => 'Frontend',
                    'path' => $workspace->path,
                    'command' => 'npm run dev -- --port 5174 --strictPort',
                    'port' => 5174,
                ],
                ['name' => 'Frontend', 'path' => $workspace->path, 'command' => 'npm run start'],
            ],
        ];

        $first = $this->postJson('/api/workspaces', $payload);
        $retry = $this->postJson('/api/workspaces', $payload);

        $first->assertOk()
            ->assertJsonPath('workspace.id', $workspace->id)
            ->assertJsonPath('workspace.name', 'Existing')
            ->assertJsonCount(2, 'workspace.applications')
            ->assertJsonPath('workspace.applications.0.id', $frontend->id)
            ->assertJsonPath('workspace.applications.0.port', 5173)
            ->assertJsonPath('workspace.applications.1.command', 'npm run start');
        $retry->assertOk()->assertExactJson($first->json());
        $this->assertDatabaseCount('workspaces', 1);
        $this->assertDatabaseCount('managed_applications', 2);
    }

    public function test_import_keeps_the_first_normalized_service_in_a_batch_and_preserves_edits_on_retry(): void
    {
        $this->verifyDesktop();
        $path = '/projects/example';
        $service = [
            'name' => 'API',
            'path' => $path,
            'command' => 'php artisan serve --host=127.0.0.1 --port=8000',
            'port' => 8000,
        ];
        $payload = [
            'name' => 'Example',
            'path' => $path,
            'applications' => [
                $service,
                [...$service, 'command' => 'php artisan serve --host=127.0.0.1 --port=8001', 'port' => 8001],
            ],
        ];

        $id = $this->postJson('/api/workspaces', $payload)
            ->assertCreated()
            ->assertJsonCount(1, 'workspace.applications')
            ->assertJsonPath('workspace.applications.0.port', 8000)
            ->json('workspace.applications.0.id');

        $edits = [
            'name' => 'Local API',
            'command' => 'php artisan serve --host=127.0.0.1 --port=8010',
            'port' => 8010,
        ];
        $this->patchJson("/api/applications/{$id}", $edits)->assertOk();

        $this->postJson('/api/workspaces', $payload)
            ->assertOk()
            ->assertJsonCount(1, 'workspace.applications')
            ->assertJsonPath('workspace.applications.0.id', $id);
        $this->assertDatabaseHas('managed_applications', ['id' => $id, ...$edits]);
    }

    public function test_import_returns_422_for_cross_workspace_port_conflict_without_creating_a_workspace(): void
    {
        $workspace = Workspace::factory()->create();
        $claimed = ManagedApplication::factory()->for($workspace)->create(['port' => 5173]);
        $this->verifyDesktop();
        $path = '/projects/new';

        $response = $this->postJson('/api/workspaces', [
            'name' => 'New workspace',
            'path' => $path,
            'applications' => [
                ['name' => 'Worker', 'path' => $path, 'command' => 'php artisan queue:work'],
                ['name' => 'Frontend', 'path' => $path, 'command' => 'npm run dev', 'port' => $claimed->port],
            ],
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('applications.1.port');
        $this->assertDatabaseMissing('workspaces', ['path' => $path]);
        $this->assertDatabaseCount('managed_applications', 1);
    }

    public function test_import_returns_422_for_duplicate_selected_ports_without_changing_an_existing_workspace(): void
    {
        $workspace = Workspace::factory()->create(['path' => '/projects/example']);
        $this->verifyDesktop();

        $response = $this->postJson('/api/workspaces', [
            'name' => 'Scanned title',
            'path' => $workspace->path,
            'applications' => [
                ['name' => 'First', 'path' => $workspace->path, 'command' => 'npm run dev', 'port' => 5173],
                ['name' => 'Second', 'path' => $workspace->path, 'command' => 'npm run start', 'port' => '5173'],
            ],
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('applications.1.port');
        $this->assertModelExists($workspace);
        $this->assertDatabaseCount('managed_applications', 0);
    }

    public function test_import_returns_422_for_the_local_api_port(): void
    {
        $this->verifyDesktop();
        $desktopKey = getenv('BOETHEOS_DESKTOP_KEY', true);
        putenv('BOETHEOS_DESKTOP_KEY=test-only');
        $path = '/projects/example';

        try {
            $response = $this->postJson('http://localhost:8765/api/workspaces', [
                'name' => 'Example',
                'path' => $path,
                'applications' => [
                    ['name' => 'Frontend', 'path' => $path, 'command' => 'npm run dev', 'port' => 8765],
                ],
            ]);
        } finally {
            putenv($desktopKey === false ? 'BOETHEOS_DESKTOP_KEY' : 'BOETHEOS_DESKTOP_KEY='.$desktopKey);
        }

        $response->assertUnprocessable()->assertJsonValidationErrors('applications.0.port');
        $this->assertDatabaseCount('workspaces', 0);
    }

    public function test_import_returns_403_without_desktop_connection(): void
    {
        $this->postJson('/api/workspaces', ['name' => 'Example', 'path' => '/projects/example'])
            ->assertForbidden();

        $this->assertDatabaseCount('workspaces', 0);
    }

    public function test_import_returns_422_for_an_unexpected_service_field(): void
    {
        $this->verifyDesktop();
        $path = '/projects/example';

        $response = $this->postJson('/api/workspaces', [
            'name' => 'Example',
            'path' => $path,
            'applications' => [
                ['name' => 'Frontend', 'path' => $path, 'command' => 'npm run dev', 'workspace_id' => 7],
            ],
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('applications.0');
        $this->assertDatabaseCount('workspaces', 0);
        $this->assertDatabaseCount('managed_applications', 0);
    }
}

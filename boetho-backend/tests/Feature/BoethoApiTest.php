<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;
use Tests\TestCase;

class BoethoApiTest extends TestCase
{
    use RefreshDatabase;
    use VerifiesDesktopConnection;

    public function test_authentication_routes_are_gone_and_the_desktop_gate_fails_closed(): void
    {
        $this->getJson('/api/workspaces')->assertForbidden();
        $this->verifyDesktop(['BOETHEOS_DESKTOP_VERIFIED' => null, 'HTTP_BOETHEOS_DESKTOP_VERIFIED' => '1']);
        $this->getJson('/api/workspaces')->assertForbidden();
        $this->verifyDesktop(['REMOTE_ADDR' => '192.0.2.1', 'HTTP_X_FORWARDED_FOR' => '127.0.0.1']);
        $this->getJson('/api/workspaces')->assertForbidden();
        $this->verifyDesktop();
        $this->getJson('/api/workspaces')->assertOk();
        $this->getJson('/api/auth/me')->assertNotFound();
        foreach (['register', 'login', 'logout'] as $action) {
            $this->postJson('/api/auth/'.$action)->assertNotFound();
        }
    }

    public function test_desktop_can_create_edit_and_remove_workspaces_and_applications(): void
    {
        $this->verifyDesktop();

        $workspace = $this->postJson('/api/workspaces', [
            'name' => 'My workspace',
            'path' => '/projects/my-workspace',
        ])->assertCreated()
            ->assertJsonPath('workspace.applications', [])
            ->json('workspace.id');

        $application = $this->postJson("/api/workspaces/{$workspace}/applications", [
            'name' => 'Local frontend',
            'path' => '/projects/my-workspace/frontend',
            'command' => 'npm run dev',
            'port' => 5173,
        ])->assertCreated()
            ->assertJsonPath('application.port', 5173)
            ->json('application.id');

        $this->patchJson("/api/applications/{$application}", ['port' => 65536])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('port');

        $this->patchJson("/api/applications/{$application}", ['port' => null])
            ->assertOk()
            ->assertJsonPath('application.port', null)
            ->assertJsonPath('application.command', 'npm run dev');

        $this->getJson('/api/workspaces')->assertOk()
            ->assertJsonPath('workspaces.0.id', $workspace)
            ->assertJsonPath('workspaces.0.applications.0.id', $application)
            ->assertJsonPath('workspaces.0.applications.0.port', null);

        $this->deleteJson("/api/applications/{$application}")->assertNoContent();
        $this->assertDatabaseMissing('managed_applications', ['id' => $application]);

        $secondApplication = ManagedApplication::factory()->create(['workspace_id' => $workspace]);
        $this->deleteJson("/api/workspaces/{$workspace}")->assertNoContent();
        $this->assertDatabaseMissing('managed_applications', ['id' => $secondApplication->id]);
        $this->getJson('/api/workspaces')->assertOk()->assertJsonPath('workspaces', []);
    }

    public function test_unverified_requests_cannot_read_or_modify_records(): void
    {
        $workspace = Workspace::factory()->create();
        $application = ManagedApplication::factory()->create(['workspace_id' => $workspace->id]);

        $this->getJson('/api/workspaces')->assertForbidden();
        $this->postJson("/api/workspaces/{$workspace->id}/applications", [
            'name' => 'Other application',
            'path' => '/projects/other',
            'command' => 'npm run dev',
        ])->assertForbidden();
        $this->patchJson("/api/applications/{$application->id}", ['name' => 'Other name'])->assertForbidden();
        $this->deleteJson("/api/applications/{$application->id}")->assertForbidden();
        $this->deleteJson("/api/workspaces/{$workspace->id}")->assertForbidden();

        $this->assertDatabaseHas('workspaces', ['id' => $workspace->id]);
        $this->assertDatabaseHas('managed_applications', ['id' => $application->id]);
    }

    public function test_manual_creation_allows_identical_portless_queue_workers(): void
    {
        $workspace = Workspace::factory()->create();
        $this->verifyDesktop();
        $url = "/api/workspaces/{$workspace->id}/applications";
        $worker = ['name' => 'Worker', 'path' => $workspace->path, 'command' => 'php artisan queue:work'];

        $first = $this->postJson($url, $worker)->assertCreated()->json('application.id');
        $second = $this->postJson($url, $worker)->assertCreated()->json('application.id');

        $this->assertNotSame($first, $second);
        $this->assertSame(2, $workspace->applications()->where($worker)->whereNull('port')->count());
    }

    public function test_configured_ports_are_unique_across_the_local_catalog(): void
    {
        $first = Workspace::factory()->create();
        $second = Workspace::factory()->create();
        $firstApplication = ManagedApplication::factory()->create(['workspace_id' => $first->id, 'port' => 5173]);
        $this->verifyDesktop();

        $fields = ['name' => 'Second frontend', 'path' => '/projects/second', 'command' => 'npm run dev'];
        $this->postJson("/api/workspaces/{$second->id}/applications", [...$fields, 'port' => 5173])
            ->assertUnprocessable()->assertJsonValidationErrors('port');

        $secondApplication = $this->postJson("/api/workspaces/{$second->id}/applications", $fields)
            ->assertCreated()->assertJsonPath('application.port', null)->json('application.id');
        $this->patchJson("/api/applications/{$secondApplication}", ['name' => 'Conflicting edit', 'port' => 5173])
            ->assertUnprocessable()->assertJsonValidationErrors('port');
        $this->assertDatabaseHas('managed_applications', ['id' => $secondApplication, ...$fields, 'port' => null]);
        $this->patchJson("/api/applications/{$firstApplication->id}", ['port' => 5173])
            ->assertOk()->assertJsonPath('application.port', 5173);
        $this->patchJson("/api/applications/{$firstApplication->id}", ['name' => 'Renamed frontend'])
            ->assertOk()->assertJsonPath('application.port', 5173);
        $this->patchJson("/api/applications/{$firstApplication->id}", ['port' => null])
            ->assertOk()->assertJsonPath('application.port', null);
        $this->patchJson("/api/applications/{$secondApplication}", ['port' => 5173])
            ->assertOk()->assertJsonPath('application.port', 5173);

        $another = Workspace::factory()->create();
        $this->verifyDesktop();
        $this->postJson("/api/workspaces/{$another->id}/applications", [...$fields, 'port' => 5173])
            ->assertUnprocessable()->assertJsonValidationErrors('port');
    }
}

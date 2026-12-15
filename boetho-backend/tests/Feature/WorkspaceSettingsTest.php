<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;
use Tests\TestCase;

class WorkspaceSettingsTest extends TestCase
{
    use RefreshDatabase;
    use VerifiesDesktopConnection;

    public function test_desktop_can_rename_a_workspace_without_changing_its_folder_or_services(): void
    {
        $workspace = Workspace::factory()->create();
        $service = ManagedApplication::factory()->for($workspace)->create();
        $this->verifyDesktop();
        $route = '/api/workspaces/'.$workspace->id;

        $this->patchJson($route, ['name' => ''])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('name');

        $this->patchJson($route, ['name' => 'Renamed', 'path' => '/another/folder'])
            ->assertOk()
            ->assertJsonPath('workspace.id', $workspace->id)
            ->assertJsonPath('workspace.name', 'Renamed')
            ->assertJsonPath('workspace.path', $workspace->path)
            ->assertJsonPath('workspace.applications.0.id', $service->id);
        $this->assertDatabaseHas('workspaces', ['id' => $workspace->id, 'name' => 'Renamed', 'path' => $workspace->path]);
    }

    public function test_rename_and_delete_require_desktop_connection_and_delete_cascades_only_to_target(): void
    {
        $workspace = Workspace::factory()->create();
        $otherWorkspace = Workspace::factory()->create(['path' => $workspace->path]);
        $service = ManagedApplication::factory()->for($workspace)->create();
        $otherService = ManagedApplication::factory()->for($otherWorkspace)->create();
        $route = '/api/workspaces/'.$workspace->id;

        $this->patchJson($route, ['name' => 'Renamed'])->assertForbidden();
        $this->deleteJson($route)->assertForbidden();

        $this->assertModelExists($workspace);
        $this->assertModelExists($service);

        $this->verifyDesktop();
        $this->deleteJson($route)->assertNoContent();
        $this->assertModelMissing($workspace);
        $this->assertModelMissing($service);
        $this->assertModelExists($otherWorkspace);
        $this->assertModelExists($otherService);
    }
}

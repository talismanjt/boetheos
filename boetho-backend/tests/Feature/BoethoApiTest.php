<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Modules\IdentityAccess\Models\User;
use Modules\Workspaces\Models\ManagedApplication;
use Modules\Workspaces\Models\Workspace;
use Tests\TestCase;

class BoethoApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_login_and_logout_use_revocable_tokens(): void
    {
        $this->get('/api/auth/me')->assertUnauthorized();

        $email = 'Developer@Boetho.test';
        $password = 'an example password';

        $registration = $this->postJson('/api/auth/register', [
            'name' => 'Developer',
            'email' => $email,
            'password' => $password,
            'password_confirmation' => $password,
        ])->assertCreated()
            ->assertJsonPath('user.email', 'developer@boetho.test')
            ->assertJsonMissingPath('user.password');

        $accountId = $registration->json('user.id');

        $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => 'incorrect password',
        ])->assertUnprocessable()->assertJsonValidationErrors('email');

        $token = $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => $password,
        ])->assertOk()->assertJsonPath('user.id', $accountId)->json('token');

        Auth::forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')
            ->assertOk()->assertJsonPath('user.id', $accountId);

        $this->postJson('/api/auth/logout')->assertNoContent();
        Auth::forgetGuards();
        $this->getJson('/api/auth/me')->assertUnauthorized();

        Auth::forgetGuards();
        $this->withToken($registration->json('token'))->getJson('/api/auth/me')
            ->assertOk()->assertJsonPath('user.id', $accountId);
    }

    public function test_owners_can_create_edit_and_remove_workspaces_and_applications(): void
    {
        $owner = User::factory()->create();
        $this->withToken($owner->createToken('test')->plainTextToken);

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

    public function test_other_accounts_cannot_read_or_modify_owned_records(): void
    {
        $workspace = Workspace::factory()->create();
        $application = ManagedApplication::factory()->create(['workspace_id' => $workspace->id]);
        $other = User::factory()->create();

        $this->withToken($other->createToken('test')->plainTextToken);
        $this->getJson('/api/workspaces')->assertOk()->assertJsonPath('workspaces', []);
        $this->postJson("/api/workspaces/{$workspace->id}/applications", [
            'name' => 'Other application',
            'path' => '/projects/other',
            'command' => 'npm run dev',
        ])->assertNotFound();
        $this->patchJson("/api/applications/{$application->id}", ['name' => 'Other name'])->assertNotFound();
        $this->deleteJson("/api/applications/{$application->id}")->assertNotFound();
        $this->deleteJson("/api/workspaces/{$workspace->id}")->assertNotFound();

        $this->assertDatabaseHas('workspaces', ['id' => $workspace->id]);
        $this->assertDatabaseHas('managed_applications', ['id' => $application->id]);
    }

    public function test_configured_ports_are_unique_across_an_accounts_workspaces(): void
    {
        $owner = User::factory()->create();
        $first = Workspace::factory()->create(['user_id' => $owner->id]);
        $second = Workspace::factory()->create(['user_id' => $owner->id]);
        $firstApplication = ManagedApplication::factory()->create(['workspace_id' => $first->id, 'port' => 5173]);
        $this->withToken($owner->createToken('test')->plainTextToken);

        $fields = ['name' => 'Second frontend', 'path' => '/projects/second', 'command' => 'npm run dev'];
        $this->postJson("/api/workspaces/{$second->id}/applications", [...$fields, 'port' => 5173])
            ->assertUnprocessable()->assertJsonValidationErrors('port');

        $secondApplication = $this->postJson("/api/workspaces/{$second->id}/applications", $fields)
            ->assertCreated()->assertJsonPath('application.port', null)->json('application.id');
        $this->patchJson("/api/applications/{$secondApplication}", ['port' => 5173])
            ->assertUnprocessable()->assertJsonValidationErrors('port');
        $this->patchJson("/api/applications/{$firstApplication->id}", ['port' => 5173])
            ->assertOk()->assertJsonPath('application.port', 5173);
        $this->patchJson("/api/applications/{$firstApplication->id}", ['port' => null])
            ->assertOk()->assertJsonPath('application.port', null);
        $this->patchJson("/api/applications/{$secondApplication}", ['port' => 5173])
            ->assertOk()->assertJsonPath('application.port', 5173);

        Auth::forgetGuards();
        $another = Workspace::factory()->create();
        $this->withToken($another->user->createToken('test')->plainTextToken);
        $this->postJson("/api/workspaces/{$another->id}/applications", [...$fields, 'port' => 5173])
            ->assertCreated()->assertJsonPath('application.port', 5173);
    }
}

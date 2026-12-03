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
}

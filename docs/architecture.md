# Boetho architecture

Boetho runs desktop commands on the same Mac as the selected workspace. Laravel and PostgreSQL hold the account and the workspace configuration so they can be restored after reopening Boetho.

| Layer | Responsibility |
| --- | --- |
| Electron renderer | React and shadcn/ui views for sign-in, workspaces, app configuration, status, and logs |
| Electron preload | A typed bridge for the desktop actions exposed to the renderer |
| Electron main | Native folder selection, Node and Laravel discovery, local processes, recent logs, environment files, Git status, and API requests |
| Laravel `IdentityAccess` module | Accounts and authentication |
| Laravel `Workspaces` module | Workspace and managed application models, ownership, validation, and read/write API |
| PostgreSQL | Durable account and workspace records |

## From folder to running app

1. Choose a local workspace. Electron scans the folder for supported project manifests and shows possible launch commands.
2. Save the workspace and confirm each app’s working directory, launch command, and expected port. Laravel stores the configuration under the signed-in account.
3. Start an individual app or use **Run Setup**. Electron launches the configured processes and reports their state and output to the dashboard.
4. Open an app when its local URL is available. Use its logs to diagnose a failed command and its status to spot an occupied port.

Process IDs, open ports, and output refer to the current machine and session. Electron retains up to 500 recent log lines per app in memory. App and workspace settings survive a restart through PostgreSQL. Boetho’s own Laravel service has a separate runner and log buffer, with controls available before sign-in.

## Desktop and API boundary

The renderer asks the preload bridge for specific desktop actions. Electron resolves each configured working directory under the selected workspace before saving or starting an app. It reserves configured ports for active launches and checks for existing listeners. **Stop** targets the process group on macOS and the tracked process tree on Windows. Git checks compare the workspace or app’s current branch with its upstream after fetching remote references.

The environment editor reads `.env` and `.env.example` directly from a selected local folder. Saving writes `.env` to disk after checking the file revision. PostgreSQL stores workspace configuration, while environment values stay in project files. The editor displays `.env.example` as read-only.

Laravel serves the JSON API on `127.0.0.1:8090`. Electron sends requests for the supported routes and attaches the Sanctum bearer token for authenticated calls. Workspace and app data are scoped to the signed-in account. PostgreSQL accepts Laravel’s database connection and remains outside the renderer’s request path.

| Method and path | Behavior |
| --- | --- |
| `POST /api/auth/register` | Create an account from `name`, `email`, `password`, and `password_confirmation`. Return `token` and `user`. |
| `POST /api/auth/login` | Exchange `email` and `password` for `token` and `user`. |
| `GET /api/auth/me` | Return the signed-in `user`. |
| `POST /api/auth/logout` | Revoke the current token. |
| `GET /api/workspaces` | Return the account’s `workspaces`, each including its `applications`. |
| `POST /api/workspaces` | Create a workspace from `name` and `path`. |
| `DELETE /api/workspaces/{id}` | Remove a workspace and its saved apps. |
| `POST /api/workspaces/{id}/applications` | Save an app with `name`, `path`, `command`, and an optional `port`. |
| `PATCH /api/applications/{id}` | Update the supplied app configuration fields. |
| `DELETE /api/applications/{id}` | Remove a saved app. |

## Extending the MVP

| When you need | Extend |
| --- | --- |
| Discovery for Python or Docker Compose | Add a manifest detector alongside the Node and Laravel detectors. Return the same suggested app fields so the configuration and launch flow can be reused. |
| Apps that must start in order | Add explicit app dependencies and readiness checks. Start independent apps in parallel and gate dependents on readiness. Validate dependency cycles when saving a setup. |
| Many projects per user | Page workspace and application lists. Use PostgreSQL query plans to choose indexes for owner, workspace, and sort keys as table sizes grow. |
| Searchable run history | Store run metadata in PostgreSQL. Keep high-volume output in bounded local logs or dedicated log storage with a retention limit. |
| Team access or several machines | Add workspace membership and a machine record. Scope paths, ports, and live process state to that machine before enabling synchronization. |
| A managed release | Build and test each OS and architecture independently. Add platform code signing, macOS notarization, and an authenticated update feed before distributing broadly. |

Keep module boundaries aligned with ownership. IdentityAccess owns account and token behavior, and Workspaces owns app configuration. Polling and output handling can evolve in the desktop runtime independently of database writes.

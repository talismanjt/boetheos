# Boetheos architecture

Boetheos is a local desktop client for development workspaces. Electron owns local processes and all access to project files and Git. Laravel validates desktop requests and stores workspace configuration in SQLite by default or an existing configured PostgreSQL database.

```text
React renderer             Electron main                        Local services
──────────────────        ────────────────────────             ─────────────────
Navigation + shadcn/ui ──► Context-isolated IPC ───────────────► Project processes
Architecture + docs   ──► Scoped filesystem bridge ──────────► Selected workspace
Git Workflow           ──► Fixed Git action contracts ────────► Selected repository
Terminal               ──► Workspace and service checks ──────► node-pty → shell or tmux client
Databases              ──► Session and target validation ─────► Isolated read-only adapter process
Find action            ──► Manifest discovery / named tools ─► Local executables and reviewed links
Workspace catalog     ──► Owned loopback API with run key ────► Laravel ↔ SQLite or PostgreSQL
```

## Workbench ownership

`WorkspaceScreen` renders one module navigation landmark using the module registry plus Home and App settings. CSS grid changes its placement according to the local `boetho.navigation` preference. Both layouts use the same navigation handler for unsaved-document checks and focus management. The current module scrolls independently of the header and dock. Changing appearance keeps the current session owners mounted.

`src/workbench-model.ts` defines the renderer contracts. The sandboxed preload exposes individual operations. Main verifies the sender, frame, selected workspace, service registration and canonical paths before launch. A PTY has a random ID, owner and service association. xterm acknowledges parsed output for backpressure. Inactive sessions can receive output; their input is disabled. Hiding a tab keeps it alive. Closing a shared tab disconnects the tmux client. Managed service logs and Stop Setup use a separate process registry.

`electron/database/manager.cjs` has one current session. It sends credentials to a dedicated child over IPC. Stop, timeout, workspace switch and teardown invalidate the session and terminate that child, including synchronous SQLite work. File selection rejects the local catalog and linked files. Literal environment previews exclude passwords. Using a saved password requires a matching target and file revision. TCP connections accept loopback only; use a restricted account and check tunnels.

Only generated operations are supported. The adapter checks table eligibility and column metadata, binds values, caps rows and projections, masks common secret columns and omits binary previews. SQLite opens read-only with query-only mode. PostgreSQL and MySQL use read-only transactions and rollback. Opaque cursors expire; keyless results stop after 10,000 rows. The Laravel catalog never stores connection settings or result rows.

Managed services share a shell PATH lookup. A failed lookup falls back for that launch and is retried on the next start. On macOS, standard user pnpm directories follow the existing search path. A missing literal launcher triggers one refresh of a previously cached lookup. The check inspects executables in the service environment and never runs project scripts as probes. The user chooses when to retry.

Tool discovery reads bounded manifests. Editor links resolve inside the workspace. GitHub, Compose, Bruno, DBeaver and Mailpit require explicit actions. Only use trusted projects: shell commands and API collections can change state.

## Desktop service lifecycle

On startup, Electron locates the configured Laravel source or prepares a writable copy of the bundled source. It launches a foreground PHP server on a free loopback port. A per-run challenge proves the listener belongs to Boetheos before Electron forwards API requests. The renderer receives the service state and logs. On normal quit, the app stops its owned API and project processes. Laravel's `.env` contains database configuration and app secrets. The API listening port is assigned at runtime.

The local PHP service and workspace database retain independent upgrade and recovery paths. A new bundled PHP source uses its own writable release folder. The app can reuse a previous bundled environment or a configured source checkout against the existing database. Fresh installations keep their SQLite catalog in the desktop app's user data directory.

## Workspace and process boundaries

`electron/port-checks.cjs` combines saved assignments, managed reservations, transient selections and both loopback families. A refused connection also needs a successful bind. Candidate checks are bounded to 12 per request. The desktop write queue checks new rows again and serializes environment saves with Git checkout. Setup inspects registered folders only. `env-files.cjs` validates ignored, untracked destinations and derives local edits from selected key names and fresh file revisions. Templates contribute keys only.

`git-workflow.cjs` checks the reviewed ref, commit and worktree before and after shutdown. The lifecycle snapshots active services by Git root and compares launch fingerprints before restarting them. It pauses recovery when the original checkout cannot be verified. Terminals remain separate.

Project migrations have a separate lifecycle from catalog initialization. `migration-settings.cjs` atomically saves opt-ins and approval fingerprints under Electron user data. IPC takes saved IDs and boolean choices. `migration-target.cjs` checks the generated HTTP command, Laravel files, uncached configuration, ignored local environment and database identity. A native prompt confirms the target. Approval is tied to the saved service and the inspected inputs; migration PHP itself comes from the trusted checkout.

`migration-starts.cjs` groups starts by real directory, holds a database reservation through child cleanup and shares the result with dependent workers. The runner executes `php artisan migrate --no-interaction` before server spawn and discards Artisan output. The launch checks run again before serving. The Git preview includes the enabled backends and a settings revision. Verified target restarts and recovery of the original checkout have different policies. A failed Git migration retains its checkout check for explicit retries in the same session. Boetheos cannot coordinate external writers or sandbox project code.

`live-manager.cjs` tracks site and dependency run generations outside the write queue. It checks process ownership, bounded unauthenticated HTTP requests and local redirects, then monitors listener ownership. `live-page.cjs` serves a session-specific loopback URL with a same-origin, read-only event stream. The browser recreates its frame at the original service origin once per ready generation. No credentials, project responses or control commands travel over the stream. Closing the app or removing the registration revokes the page.

`electron/workspaces.cjs` recognizes literal `next dev` commands and simple npm, pnpm, Yarn and Bun script invocations. It reads up to 1 MiB from a regular `package.json` and skips symlinks. Discovery, editor review, saves and starts use the same parser. Wrappers, shell expressions and ambiguous project targets keep their custom behavior.

In the serialized Electron write queue, imports reuse the existing server by canonical project directory. Create and edit validate the resulting fields against a fresh catalog, excluding the edited ID. When other copies have no port, the user can configure one existing server in place. A rescan prefers that entry. In a batch, services with saved ports get the first launch attempt in their directory. Laravel retains its locked import and port checks. There is no migration or automatic rewrite of saved services.

`electron/processes.cjs` reserves the directory across workspaces before spawn and keeps it through shutdown. Starting a second recognized server reports the active service ID. Branch restarts repeat the checks. A portless worker gets a process-liveness check after 800 ms. For configured services and recognized Next.js servers, readiness requires a loopback TCP connection. The 30-second warning keeps polling; a premature exit fails even with exit code zero. HTTP health is a separate check.

The renderer receives status, reason, guidance, owner ID and the effective port. An explicit **Free port** request must match a current listener conflict. Electron checks for one listener, asks for confirmation, then rechecks its PID and managed reservations before attempting to stop it. Stop Setup only targets owned service processes.

| Component | Responsibility |
| --- | --- |
| Laravel Workspaces | Device-local workspaces and services. Serialized catalog writes reject duplicate saved ports. |
| Electron process runner | Validates directories, reserves ports before launch, captures a bounded log tail, and stops owned process trees. |
| Terminal launcher | Stores a choice made through the native application picker. Opens a saved service’s validated directory with the configured app. |
| Environment editor | Writes local `.env` files with revision checks. The form preserves comments and formatting; raw text stays available. |
| Documents and Architecture | Traverse a bounded folder tree without following symlinks. Markdown writes use scoped revalidation and atomic replacement. |
| Git Workflow | Uses explicit Git arguments, worktree checks, and one action at a time per repository. Remote actions require the user's selection and confirmation. |

## Extending the product

Keep new operating-system operations in Electron main, behind explicit preload contracts. Add API entities inside the relevant Laravel module. Keep architecture scans capped and logs bounded as projects grow. For remote runner support, give each runner its own identity, authorization boundary, process state, and audit trail. Use the [enterprise sprint record](enterprise-sprint.md) to track evidence required before broader distribution.

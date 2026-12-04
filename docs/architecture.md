# Boetheos architecture

Boetheos is a local desktop client for development workspaces. Electron owns local processes and all access to project files and Git. Laravel checks account ownership and stores workspace configuration in PostgreSQL.

```text
React renderer             Electron main                        Local services
──────────────────        ────────────────────────             ─────────────────
Navigation + shadcn/ui ──► Context-isolated IPC ───────────────► Project processes
Architecture + docs   ──► Scoped filesystem bridge ──────────► Selected workspace
Git Workflow           ──► Fixed Git action contracts ────────► Selected repository
Accounts + workspace  ──► Owned loopback API with run key ────► Laravel ↔ PostgreSQL
```

## Desktop service lifecycle

On startup, Electron locates the configured Laravel source or prepares a writable copy of the bundled source. It launches a foreground PHP server on a free loopback port. A per-run challenge proves the listener belongs to Boetheos before Electron forwards API requests. The renderer receives the service state and logs. On normal quit, the app stops its owned API and project processes. Laravel's `.env` contains database configuration and app secrets. The API listening port is assigned at runtime.

The local PHP service and PostgreSQL retain independent upgrade and recovery paths. A new bundled PHP source uses its own writable release folder. The app can reuse a previous bundled environment or a configured source checkout against the existing database.

## Workspace and process boundaries

| Component | Responsibility |
| --- | --- |
| Laravel IdentityAccess | Registration, sign-in, token authentication, and sign-out. |
| Laravel Workspaces | Account-scoped workspaces and apps. A serialized account write rejects duplicate saved ports. |
| Electron process runner | Validates directories, reserves ports before launch, captures a bounded log tail, and stops owned process trees. |
| Environment editor | Writes local `.env` files with revision checks. The form preserves comments and formatting; raw text stays available. |
| Documents and Architecture | Traverse a bounded folder tree without following symlinks. Markdown writes use scoped revalidation and atomic replacement. |
| Git Workflow | Uses explicit Git arguments, worktree checks, and one action at a time per repository. Remote actions require the user's selection and confirmation. |

## Extending the product

Keep new operating-system operations in Electron main, behind explicit preload contracts. Add account-owned API entities inside the relevant Laravel module. Keep architecture scans capped and logs bounded as projects grow. For remote runner support, give each runner its own identity, authorization boundary, process state, and audit trail. Use the [enterprise sprint record](enterprise-sprint.md) to track evidence required before broader distribution.

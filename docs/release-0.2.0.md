# Boetho 0.2.0

Boetho can now start the Laravel API from the sign-in screen, discover local Laravel projects, and edit environment files in place. The release adds a Windows x64 installer alongside the Apple Silicon build.

| Download | File |
| --- | --- |
| Windows x64 | [Boetho Setup](../boetho-frontend/release/0.2.0/Boetho-Setup-0.2.0-x64.exe) |
| macOS Apple Silicon | [Boetho disk image](../boetho-frontend/release/0.2.0/Boetho-0.2.0-arm64.dmg) |
| Laravel API | [Backend source ZIP](../boetho-frontend/release/0.2.0/Boetho-Backend-0.2.0.zip) |

Start with the [installation guide](install.md) for PHP, PostgreSQL, and first sign-in.

## What changed

- **Boetho backend.** Select the prepared Laravel source folder before sign-in. The panel shows API health and recent output and can stop a process it started. An API already running in another terminal appears as **Running outside Boetho**. [Backend panel](evidence/backend-panel.png)
- **Project backends.** Folder discovery suggests an Artisan serve command for Laravel projects. Other backends can be saved with their own command and port. Boetho uses the same status, logs, and **Run Setup** controls for frontend and backend projects.
- **Environment editor.** View `.env.example`, edit `.env`, and save the file directly to disk. Boetho rejects a save if the original changed on disk while the editor was open. [Environment editor](evidence/environment-panel.png)

## Release checks

| Gate | Result |
| --- | --- |
| Desktop build, lint, and regression suite | Passed on macOS with eight tests covering service ownership, port conflicts, environment saves and path checks |
| Laravel | Five tests with 48 assertions. A separate smoke test started a real Artisan server, read its output, and confirmed that Stop released its port. |
| Packaged Apple Silicon app | Passed disk image integrity and ad-hoc signature verification. Native QA exercised Laravel discovery, backend controls, example view, an immediate save to disk, and stale-edit rejection. |
| Windows x64 | Cross-built on Apple Silicon. The NSIS installer and embedded archive passed integrity checks, and the embedded app matched the staged x64 payload. Native installation, process launch and cleanup, and environment editing still require a Windows host. |
| Real-user pilot | Pending an opt-in cohort and a feedback channel. [NEXUS-Sprint runbook](nexus-sprint.md) |

The Windows installer is unsigned. The macOS build is ad-hoc signed. Both use a local Laravel API on port 8090 and a separately configured PostgreSQL database.

### SHA-256

| Artifact | SHA-256 |
| --- | --- |
| Windows Setup | `fcc1bcd5717a8999f7ffc8a5faf838a7f5aa9f307b9f9c91aa038678c879c508` |
| macOS disk image | `da8258b550a51f01125e05ba87aff99a3e80bac3259227132bab124a7b2de8e0` |
| Backend source ZIP | `d7d4825d981ff1521dbd7b2ea784595d048dfa858490835b0a7375cc749b0b89` |

## Windows acceptance test

On a Windows x64 machine, install Boetho and follow the local API guide. From the sign-in screen, start the API, observe its logs, and sign in. Discover one Laravel backend and one frontend in a folder whose name contains spaces. Give them distinct ports, use **Run Setup**, open both URLs, and confirm **Stop** releases both ports. Create an environment file from the example, save an edit, and confirm it on disk. Change the file externally with the editor open and confirm Boetho warns before overwriting it.

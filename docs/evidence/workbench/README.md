# Boetheos 0.10.0 · Packaged Mac checks

Captured 2026-12-26 with Electron 45.6.0 on macOS ARM64. The Atlas workspace, Git repository, services, profile and database rows were disposable. Playwright drove the packaged app. The folder picker, confirmation responses and editor executable used controlled fixtures.

| Journey | Desktop | Narrow |
| --- | --- | --- |
| Navigation | [Sidebar](home.png) · [Island](island.png) · [Appearance](appearance.png) | [Sidebar with dock](native-minimum.png) |
| Overview | [Health](overview.png) | [Health](overview-narrow.png) |
| Services | [More actions](services.png) · [Shell](services-shell.png) | [More actions](services-narrow.png) |
| Logs and commands | [Streams](logs.png) · [Find action](actions.png) | [Streams](logs-narrow.png) · [Find action](actions-narrow.png) |
| Project | [Architecture](architecture.png) · [Documents](documents.png) · [Git](git.png) | [Architecture](architecture-narrow.png) · [Documents](documents-narrow.png) · [Git](git-narrow.png) |
| Local data | [Review](review.png) · [SQLite](desktop.png) · [Island](island-grid.png) · [PostgreSQL](postgres.png) · [MySQL](mysql.png) | [Grid](narrow.png) · [390px stress](stress.png) |
| Other states | [Empty table](empty.png) · [Invalid login](error.png) | |

## Results

- Changed navigation in Appearance and reloaded to confirm persistence. Switched layouts with a table filter and an active shell. Both survived. Tested the native minimum of 640×540 (640×508 content), 1200×820 content, and a 390px stress case with the minimum temporarily overridden.
- Started a Laravel API, worker and Vite. Checked both HTTP responses, Tinker, full-screen Vim, high output, Ctrl+C, F6, multiline paste review, maximize and restore. Opened an editor link and verified file and line arguments. Pinned and inserted an npm script; execution started only after Enter.
- Filtered SQLite rows, inspected a JSON field, followed a foreign key and restored filters. Read a shipment from each server engine. Verified a failed MySQL login. A literal search of the final disposable Electron profile found none of the synthetic token or shell output markers checked.
- Tested keyboard focus after closing the inspector and palette, Markdown discard protection, workspace isolation, cancellation of a branch action with an active shell, and cancelled then confirmed workspace deletion. The fixture files remained in place. Stop Setup left the shell running.
- axe-core 4.14.1 reported zero violations on Home, Appearance, the palette, the open inspector, the narrow grid and the light-theme stress case. These checks cover selected states only. Manual screen-reader testing, native picker interactions, live third-party handoffs and native Windows validation remain open.
- Desktop suite: 80 passed, zero skips. SQLite returned the first 100 indexed rows out of one million in 32.21 ms after connection (Node 22.16.0). Laravel suite: 16 passed, 122 assertions.
- `npm run dist:mac`, `npm run lint`, `npm run check:release`, `hdiutil verify` and strict deep code-signature verification passed. Ad hoc signature; no notarization. Local DMG SHA-256: `52ce377a13015174491e982b39fcdb5621e2883516abb27882a88b9530a51e78`.

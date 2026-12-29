# Developing Boetheos

## First run

Use this path for the **0.11.0 local development preview**. The steps below were checked on Apple Silicon with PHP 8.5, `pdo_sqlite`, Composer 2, Git and Node.js 22.16 with npm. Install your own project’s tools separately. You can try Boetheos without a PostgreSQL or MySQL server.

**1. Clone the repo and install Laravel dependencies.** If you plan to submit a pull request, clone your fork instead.

```sh
git clone https://github.com/talismanjt/boetheos.git
cd boetheos/boetho-backend
composer install
cp .env.example .env
```

Only copy the example on a **fresh checkout**. On Windows, use `Copy-Item .env.example .env` in PowerShell.

**2. Choose a local catalog.** Open `boetho-backend/.env`, change `DB_CONNECTION` to `sqlite` and **remove the entire `DB_DATABASE=boetho` line**. Leaving a blank value also overrides the desktop default. Leave `DB_URL` unset. Check that your shell has no exported database settings pointing elsewhere.

Electron supplies the SQLite file path in its app data directory and runs migrations at startup. Use a dedicated catalog. Never point the backend at a project database. You can inspect project tables separately from **Databases** in the app.

**3. Generate a local key and install the desktop dependencies.** From `boetho-backend`:

```sh
php artisan key:generate
cd ../boetho-frontend
npm ci
```

**4. Start with an isolated profile.** Use a new folder so automatic catalog migrations and settings stay separate from an existing installation. In a macOS shell, from `boetho-frontend`:

```sh
profile="$(mktemp -d)"
npm run desktop -- --user-data-dir="$profile"
```

Keep the same `$profile` path to reopen that test workspace. A temporary directory may be cleaned up by the OS. On Windows PowerShell, the equivalent command to try is `npm run desktop -- "--user-data-dir=$env:TEMP\boetheos-$([guid]::NewGuid())"`; Windows validation is pending.

The first start may download Electron. Look for **Add your first workspace** on a fresh profile. The **API diagnostics** button shows the status of the Laravel service. Electron launches it for you.

## Everyday development

`npm run desktop` without the flag uses the default profile. `npm run desktop:dev` also uses the default profile and starts Vite on `127.0.0.1:5173` for renderer changes. Restart it after changing main or preload code. If port 5173 is busy or you need isolation, use the built renderer in step 4.

| If you see… | Check… |
| --- | --- |
| API won’t start | Is `php` on PATH? Does `php -m` list `pdo_sqlite`? Does API diagnostics point to the sibling `boetho-backend` folder? |
| A PostgreSQL error on first launch | Recheck the catalog configuration in step 2. Run `php artisan config:clear` in the backend and restart. |
| Shell fails to open | Run `npm ci` on the target OS with install scripts enabled. Verify that the service directory still exists. The external terminal remains available under More actions. |
| A managed service cannot find `pnpm` on macOS | Check `command -v pnpm` in Terminal. Boetheos also looks in `~/Library/pnpm` and `~/Library/pnpm/bin` and retries a failed shell lookup on the next start. |
| A Next.js service is blocked or still starting | Check the real project directory and script flags. Use **View logs** for the active owner, then [review the saved port](workspace-guide.md#recover-a-service). |
| No commands in Find action | Set **Run in** to the service containing `artisan`, `composer.json` or `package.json`. |

## Verification

- Frontend: `npm run lint`, `npm run build`, `npm run test:desktop`, `npm run check:release`.
- Startup migrations: `node --experimental-strip-types --test electron/tests/migration-*.test.cjs` from `boetho-frontend`. The real Laravel SQLite fixture uses the installed `boetho-backend/vendor` and PHP with PDO SQLite. For network smoke tests, initialize private loopback servers on unused ports with disposable databases, verify one pending migration and a repeat no-op, then stop those instances. Never use the development catalog or a saved project. Check a rejected confirmation, a stale switch preview, cancellation, branch recovery, worker retry and shutdown. Keep raw migration output out of evidence.
- For focused startup tests in `boetho-frontend`, run `node --experimental-strip-types --test electron/tests/{processes,workspace-lifecycle,workspaces,environment-form,backend-service}.test.cjs` in Bash or Zsh. Use a disposable workspace for duplicate IDs, symlink aliases and branch restarts. Keep existing catalogs and project locks intact. See the [packaged startup results](evidence/workbench/README.md#managed-service-startup-2026-12-28).
- The default suite leaves Chrome closed. The optional macOS tests in `pty-dock.test.cjs` and `live-switch.test.cjs` require explicit `BOETHO_TEST_CHROME=1` and Chrome. They use disposable profiles, mock Keychain and synthetic data only. The switch test checks the same tab, rendered content and API response across two checkouts. Check Sidebar and Island with the dock open in both themes.
- Backend: `php artisan test --compact`. No project database is required.
- The server tests opt in with `BOETHO_TEST_PG_PORT` and `BOETHO_TEST_MYSQL_PORT`. Use only disposable loopback instances with a `boetho_test` database. Optional variables replace `_PORT` with `_USER` and `_PASSWORD`. The tests create and drop fixtures, verify denied writes, and try invalid users. Never use a development or production server.
- Run `npm run dist:mac` on Apple Silicon or `npm run dist:win` on Windows x64. Electron Builder uses the Node-API prebuilds included in node-pty. Rebuild is disabled because the existing tar override breaks node-gyp extraction. The install hook restores execute permission on the macOS spawn helper. Reassess native dependencies before adding any ABI-specific addons.
- To preserve an existing Mac build, use `npm run dist:mac -- --config.directories.output="$(mktemp -d)"`. Test the unpacked app using a fresh profile and a synthetic Next.js, Laravel, worker and Vite workspace. Check real HTTP responses independently of the TCP status. Confirm that retrying one missing launcher leaves healthy services alone and that stopping the setup preserves the terminal and unrelated listeners.
- Launch the packaged executable with `--user-data-dir=<absolute disposable folder>`. Check an interactive shell, Ctrl+C, resize, a full-screen command, shared tmux detach on macOS, and a real table at the same time. Verify logs, keyboard focus, filtered relationships, cancellation, workspace isolation and quit. Use only synthetic records for evidence. Never use the owner’s catalog for smoke tests.

See [architecture](architecture.md) and [workspace guide](workspace-guide.md). Keep credentials, terminal contents and result values out of logs, saved preferences and automated reports.

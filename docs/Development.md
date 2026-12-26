# Developing Boetheos

Use the existing Git root. Install the locked Composer dependencies in `boetho-backend` and run `npm ci` in `boetho-frontend`. Use Node 22.16 or a compatible newer runtime for the desktop tests. See [installation](install.md) for PHP requirements. Run `npm run desktop:dev` for Electron with Vite.

## Verification

- Frontend: `npm run lint`, `npm run build`, `npm run test:desktop`, `npm run check:release`.
- `node --test electron/tests/pty-dock.test.cjs` uses an isolated Chrome profile on macOS and skips when Chrome is absent. Check Sidebar and Island in the package as well: change the layout while a table is filtered and a shell is running, return to Databases, verify both states and check the saved preference after a reload.
- Backend: `php artisan test --compact`. No project database is required.
- The server tests opt in with `BOETHO_TEST_PG_PORT` and `BOETHO_TEST_MYSQL_PORT`. Use only disposable loopback instances with a `boetho_test` database. Optional variables replace `_PORT` with `_USER` and `_PASSWORD`. The tests create and drop fixtures, verify denied writes, and try invalid users. Never use a development or production server.
- Run `npm run dist:mac` on Apple Silicon or `npm run dist:win` on Windows x64. Electron Builder uses the Node-API prebuilds included in node-pty. Rebuild is disabled because the existing tar override breaks node-gyp extraction. The install hook restores execute permission on the macOS spawn helper. Reassess native dependencies before adding any ABI-specific addons.
- Launch the packaged executable with `--user-data-dir=<absolute disposable folder>`. Check an interactive shell, Ctrl+C, resize, a full-screen command, shared tmux detach on macOS, and a real table at the same time. Verify logs, keyboard focus, filtered relationships, cancellation, workspace isolation and quit. Use only synthetic records for evidence. Never use the owner’s catalog for smoke tests.

See [architecture](architecture.md) and [workspace guide](workspace-guide.md). Keep credentials, terminal contents and result values out of logs, saved preferences and automated reports.

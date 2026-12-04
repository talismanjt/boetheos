# Boetheos local API

Laravel stores accounts, workspaces, and application configuration in PostgreSQL. Electron starts and owns the local listener, selects its port, and stops it when the desktop app quits.

## Develop locally

Install PHP 8.5 and Composer, run `composer install`, and prepare PostgreSQL and `.env` using the [installation guide](../docs/install.md). Run `php artisan migrate` after configuring the database. Open the frontend desktop command or choose this source folder in **API diagnostics** to run it with Boetheos.

| Module | Responsibility |
| --- | --- |
| IdentityAccess | Registration, sign-in, and Sanctum tokens |
| Workspaces | Workspace ownership, managed applications, and port assignment |

Run `php artisan module:list` to inspect enabled modules, and `php artisan test` for the test suite. Read [architecture](../docs/architecture.md) for the desktop trust boundary.

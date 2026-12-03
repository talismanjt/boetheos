# Boetho API

Laravel stores Boetho accounts, workspaces, and application configurations in PostgreSQL. The desktop app connects to `127.0.0.1:8090`.

## Start the service

Set up PHP, Composer, PostgreSQL, and your local `.env` using the [installation guide](../docs/install.md). Then start the API from **Manage Boetho backend** on the desktop sign-in screen. You can also run it in a terminal from this folder.

```sh
php artisan serve --host=127.0.0.1 --port=8090
```

Open `http://127.0.0.1:8090/up` to check health.

## Modules and checks

| Module | Responsibility |
| --- | --- |
| IdentityAccess | Registration, sign-in, and Sanctum tokens |
| Workspaces | Workspaces, managed applications, and account ownership |

Run `php artisan module:list` to inspect enabled modules and `php artisan test` for the API suite. See [architecture](../docs/architecture.md) for routes and data ownership.

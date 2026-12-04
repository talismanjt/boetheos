# Install Boetheos desktop

Boetheos includes a native Electron client and its Laravel application. Install PHP and PostgreSQL once, configure the local database, and open Boetheos normally. Electron finds an available loopback port and runs Laravel for the lifetime of the desktop window.

## Download

| Platform | Package |
| --- | --- |
| macOS, Apple Silicon | [Boetheos 0.3.0 disk image](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-0.3.0-arm64.dmg) |
| Windows, x64 | [Boetheos 0.3.0 installer](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-Setup-0.3.0-x64.exe) |

On macOS, open the disk image and drag **Boetheos** to **Applications**. On Windows, run the installer and open **Boetheos** from Start. The internal beta uses an ad-hoc macOS signature and an unsigned Windows installer. Follow your organization's approval process for these builds.

## First launch

1. Install PHP **8.5** and make sure its CLI is available to the desktop process. Enable the extensions required by the bundled Laravel dependencies, including `pdo_pgsql`. Confirm with `php --version` and `php -m`. Install Git **2.38+** and any interpreters used by your project processes.
2. Prepare a PostgreSQL database and a login that owns it. A dedicated database keeps the desktop data separate from your tracked projects.
3. Open Boetheos and select **API diagnostics** on the sign-in screen. Open **Edit .env** for the displayed Laravel folder. Set `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD` and save. These values describe PostgreSQL. Leave the Laravel API listener to Boetheos.
4. Open a terminal in that same Laravel folder and run `php artisan migrate`. The packaged folder has an application key and PHP dependencies already prepared. For a source checkout, run `composer install`, copy `.env.example` to `.env`, configure PostgreSQL, and run `php artisan key:generate` for a new environment before migration.
5. Quit and reopen Boetheos, then create your account or sign in.

Use **API diagnostics** to see the Laravel folder, service status, or startup output. Commands on a workspace are separate from Boetheos's API. Each project needs its own dependencies and correct startup command.

## Upgrade from Boetho

Quit the previous app and open **Boetheos 0.3.0**. If your previous version used a checkout or a separate backend source folder, open **API diagnostics → Use another source** and select that Laravel folder, or point the bundled backend at the same PostgreSQL database. When switching to the bundled backend with the existing database, copy the database settings and existing `APP_KEY` into the bundled environment. Your account and saved workspaces live in PostgreSQL. The desktop reuses its previous profile directory. To roll back, open the previous installer with your pre-upgrade backend and database configuration.

## Build from source

From `boetho-frontend`, run `npm ci`, then `npm run desktop`. Install Composer dependencies and migrate PostgreSQL in the sibling `boetho-backend` source folder before signing in. To build distributables, run `npm run dist:mac` or `npm run dist:win`. These commands stage the backend using the Composer lockfile and package it with the desktop app.

See the [workspace guide](workspace-guide.md) for service controls and the [release history](releases.md) for verification details.

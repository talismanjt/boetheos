# Install Boetheos desktop

Boetheos includes a native Electron client and its Laravel application. Install PHP and open Boetheos. A fresh desktop installation prepares a local SQLite database automatically. Electron finds an available loopback port and runs Laravel for the lifetime of the desktop window.

## Download

Check [GitHub Releases](https://github.com/talismanjt/boetheos/releases) for v0.7.0 Beta. The older installers below require PostgreSQL rather than SQLite.

| Platform | Package |
| --- | --- |
| macOS, Apple Silicon | [Boetheos 0.3.0 disk image](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-0.3.0-arm64.dmg) |
| Windows, x64 | [Boetheos 0.3.0 installer](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-Setup-0.3.0-x64.exe) |

On macOS, open the disk image and drag **Boetheos** to **Applications**. On Windows, run the installer and open **Boetheos** from Start. The internal beta uses an ad-hoc macOS signature and an unsigned Windows installer. Follow your organization's approval process for these builds.

## First launch

1. Install PHP **8.5** and enable `pdo_sqlite`. Confirm the CLI with `php --version` and `php -m`. Install Git **2.38+** and the interpreters and dependencies your projects need.
2. Open Boetheos. Home appears immediately. When the local catalog is ready, select **Add workspace**.
3. Use **API diagnostics** in the toolbar to inspect backend or migration errors. Select **Retry connection** on Home after fixing the configuration.

## Upgrade from an account-based release

Quit the previous app before opening 0.7.0. Boetheos keeps your existing backend database configuration and updates its schema at startup. Previous workspaces and service IDs remain in the single local catalog. The catalog contains workspaces from all former Boetheos accounts. Use a database dedicated to this desktop installation.

Existing PostgreSQL configurations still work. Enable `pdo_pgsql` for PostgreSQL. If you previously chose a custom Laravel source, use the matching updated Boetheos backend source. Keep a pre-upgrade database backup if you plan to roll back to an account-based release.

## Choose a terminal app

Open **App settings → Choose terminal app**. On macOS, select an `.app` bundle. On Windows, select the terminal's `.exe`. The picker lets you browse to the app's location, including apps installed outside the usual folders. Choose **Use default terminal** to restore the built-in choice. The preference is local to your device. [How service folders open](workspace-guide.md#open-a-service-in-a-terminal)

## Build from source

From `boetho-frontend`, run `npm ci`, then `npm run desktop`. Install Composer dependencies and configure `.env` in the sibling `boetho-backend` source folder before opening the desktop app. To build distributables, run `npm run dist:mac` or `npm run dist:win`. These commands stage the backend using the Composer lockfile and package it with the desktop app.

See the [workspace guide](workspace-guide.md) for service controls and the [release history](releases.md) for verification details.

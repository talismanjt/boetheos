# Boetho releases

## 0.2.1 Beta

Boetho shows its release channel and version next to the wordmark on the sign-in screen and dashboard. The version comes from the same package manifest used to build the installer.

| Sign-in · Dark | Dashboard · Light |
| --- | --- |
| ![Beta v0.2.1 on sign-in](evidence/beta-badge.png) | ![Beta v0.2.1 in the light dashboard](evidence/beta-badge-light.png) |

| Platform | Download |
| --- | --- |
| Windows x64 | [Boetho 0.2.1 Setup](../boetho-frontend/release/0.2.1/Boetho-Setup-0.2.1-x64.exe) |
| macOS Apple Silicon | [Boetho 0.2.1 disk image](../boetho-frontend/release/0.2.1/Boetho-0.2.1-arm64.dmg) |
| Laravel API source | [Boetho backend 0.2.0 ZIP](../boetho-frontend/release/0.2.0/Boetho-Backend-0.2.0.zip) |

The backend source ZIP is shared with v0.2.0. Follow the [installation guide](install.md) to install or update the desktop app.

The Apple Silicon build passed disk image verification and native smoke testing. The unsigned Windows installer and embedded v0.2.1 payload passed archive integrity checks. Native Windows runtime testing remains pending.

## 0.2.0 Beta

Added Windows x64 packaging, Laravel backend controls and discovery, live API logs, and local editing of `.env` alongside a read-only `.env.example`. [0.2.0 release notes and QA](release-0.2.0.md)

## 0.1.0 MVP

First Apple Silicon release with folder discovery, saved applications, one-click **Run Setup**, live logs, and Git update checks. [NEXUS-Sprint baseline and pilot status](nexus-sprint.md)

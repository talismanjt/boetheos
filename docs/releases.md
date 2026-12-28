# Boetheos releases

## 0.11.0 · Source preview

Choose ports, review local environment files and refresh the same browser tab after a confirmed branch switch. [Workspace setup and live pages](releases/v0.11.0.md) · [Run from source](Development.md#first-run).

## 0.10.0 · Source preview

[Daily workbench changes and verification](releases/v0.10.0.md). The public downloads below are unchanged.

## 0.9.0

### Phase 3 UI rollout

- Home now leads with the current workspace, service state, and direct service/setup actions.
- Overview has a clearer health summary and metric hierarchy.
- The workspace picker shows the selected project path; narrow module navigation uses a scrollable section strip.
- Services keeps frequent controls visible and puts less-frequent actions in a keyboard-operable expandable row. On narrow screens, the action toolbar wraps rather than widening the whole page.
- Git Workflow, Documents, Architecture, and settings have focused hierarchy and responsive refinements. Unsaved Markdown navigation and document switching use named in-app confirmations instead of native browser confirms.

### Phase 4 database suggestions

The environment editor now recognizes a Laravel project only when a regular `artisan` file and valid `composer.json` with `laravel/framework` are present. It offers reviewable SQLite, PostgreSQL, and MySQL variable suggestions in the editor draft. Existing values require an explicit keep-current/use-suggestion choice, unrelated comments and lines are preserved, and **Save** remains the only operation that writes an environment file.

Suggestions do not collect passwords, install drivers, create databases or SQLite files, run migrations, validate credentials, or test a connection. Suggestions cannot be applied to `.env.example`; other frameworks are not yet supported.

| Platform | Package | SHA-256 |
| --- | --- | --- |
| macOS Apple Silicon | [Boetheos 0.9.0 DMG](https://github.com/talismanjt/boetheos/releases/download/v0.9.0/Boetheos-0.9.0-arm64.dmg) | `c21a1524c42482468764d673239da92610257c88684ad9e8dc5df13115944d99` |

See the [UI refresh contract and finish notes](ui-refresh.md) and [0.9.0 screenshot evidence](evidence/release-0.9.0/README.md). Screenshots use representative mock data in a local frontend preview. Native Electron, screen-reader, and full manual app smoke tests are not claimed.

## 0.8.1

**Overview service ports** now shows each configured service port with its service name and process state, rather than only reporting an aggregate count. Invalid or missing port values are excluded from the count. The new row entrance is brief and disabled when reduced motion is preferred.

This update also removes the presentation-only database cycling control: it did not configure a project database. Environment-file variants remain file editing, not persisted profile switching. See the [UI refresh contract](ui-refresh.md) for the staged redesign and finish gate.

| Platform | Package | SHA-256 |
| --- | --- | --- |
| macOS Apple Silicon | [Boetheos 0.8.1 DMG](https://github.com/talismanjt/boetheos/releases/download/v0.8.1/Boetheos-0.8.1-arm64.dmg) | `169fd1e65a9d3de75f4afc258162af70eed26ac8673308180819092f4b0b33c0` |

## 0.8.0

The source history includes the Free port action for port-conflict rows. It does not implement persisted environment profiles or database templates. The former database selector only cycled labels and did not configure a database; it has been removed in 0.8.1. Environment-file editing and environment profiles are separate capabilities.

[Workspace guide](workspace-guide.md) · [Installation](install.md) · [Enterprise gate evidence](enterprise-sprint.md#git-stashes-and-terminal-picker)

## 0.7.0 Beta

**Git Workflow → Stashes** adds named stashes, optional untracked files, and a choice between Apply and Pop. Apply keeps the stash. Pop removes it after a successful restore. Git keeps the stash if it reports a conflict.

**App settings → Choose terminal app** opens the native picker for a macOS `.app` or Windows `.exe`. Service rows open the chosen app with the service folder, and you can restore the built-in terminal from Settings.

![Boetheos workspace tour featuring Git stashes and terminal settings](evidence/workspace-tour.gif)

[Git stash preview](evidence/stash-pop-0.7.png) · [Terminal picker preview](evidence/terminal-picker-0.7.png) · [GitHub Releases](https://github.com/talismanjt/boetheos/releases)

| Beta installer | SHA-256 |
| --- | --- |
| `Boetheos-0.7.0-arm64.dmg` | `625cb12e0787c688560a1e6ad22b81e7240de91dc27d0c0a788cf086b585b0df` |
| `Boetheos-Setup-0.7.0-x64.exe` | `dd13cc243eed4d98ba89666177fdce509509114498b3919d7d8e86dac6e35feb` |

[Workspace guide](workspace-guide.md) · [Installation](install.md) · [Enterprise gate evidence](enterprise-sprint.md#git-stashes-and-terminal-picker)

## 0.6.0 Beta

Boetheos opens directly to a module Home without an account. A fresh desktop installation starts with local SQLite. Existing catalogs retain their workspace and service records. The workspace selector stays visible in every module, and the adjacent settings cog can rename or delete the workspace.

**Add workspace** previews detected services before import. **Services → Switch branch** opens the selected service’s Git repository. **Git Workflow** can switch the workspace repository and restart its previously active services.

## 0.4.0 Beta

Use **Add workspace** to scan a local folder, preview the detected services, and save the selected services together. Switch between saved folders from the sidebar while their services run. The scan flags conflicting ports before import, and **Services** replaces **Applications** in the sidebar.

Enable **Remember me on this device** to restore your sign-in when you reopen Boetheos.

Open the book icon beside the theme switch and Profile for the **Boetheos Playbook**. The offline manual also opens from sign-in. **Documents** now shows Markdown from the selected workspace. Previously edited product guides remain in the versioned `guides` folder under the desktop user-data directory. [Workspace guide](workspace-guide.md) · [Playbook verification](enterprise-sprint.md#boetheos-playbook)

## 0.3.0 Beta

Boetho is now **Boetheos**. The desktop starts its own Laravel API on an available loopback port, runs or stops a workspace in one action, and adds row selection, form-first environment editing, four- and six-pane logs, Architecture, Documents, and Git Workflow.

| Platform | Download |
| --- | --- |
| macOS Apple Silicon | [Boetheos 0.3.0 disk image](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-0.3.0-arm64.dmg) |
| Windows x64 | [Boetheos 0.3.0 Setup](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-Setup-0.3.0-x64.exe) |

| Documents | Git Workflow |
| --- | --- |
| ![Markdown library and preview](evidence/documents-0.3.png) | ![Git history and working tree](evidence/git-workflow-0.3.png) |

[Install and upgrade](install.md) · [Workspace guide](workspace-guide.md) · [Enterprise sprint gates](enterprise-sprint.md)

The Apple Silicon disk image passed checksum and strict signature verification. A native test from the mounted image verified fresh PostgreSQL setup, automatic Laravel startup and shutdown, account registration, workspace scoping, Markdown saves, and Git history. The Windows NSIS installer and its embedded x64 application archive passed integrity checks. Native Windows testing remains open.

| Download | SHA-256 |
| --- | --- |
| macOS ARM64 | `d3d9fd217b2c31ee663eee80eb48a7e2bc0f633473ae52c8bafec1252c19764f` |
| Windows x64 | `441afb6bd943973cd2fa208c70ef700838d69498523d481034d5eea36fbea25f` |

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

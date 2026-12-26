<p align="center"><img src="boetho-frontend/src/assets/boetho.svg" alt="" width="48" height="48"></p>

<h1 align="center">Boetheos</h1>

<p align="center">An <a href="LICENSE">open-source</a> desktop app for running local development projects on macOS and Windows.</p>

<p align="center"><strong><a href="#downloads">Downloads</a></strong> &nbsp;·&nbsp; <a href="#screenshots">Screenshots</a> &nbsp;·&nbsp; <a href="#contributing">Contributing</a></p>

<p align="center"><strong>v0.8.1</strong> &nbsp;·&nbsp; <a href="docs/workspace-guide.md">Workspace guide</a> &nbsp;·&nbsp; <a href="docs/install.md">Installation</a> &nbsp;·&nbsp; <a href="docs/releases.md">Release notes</a></p>

I built Boetheos because starting a project often meant opening four terminals: one for the frontend, one for the Laravel API, one for a queue worker, and one for Reverb. Now I can start them together and see what each one is doing.

![Six live service logs side by side in Boetheos](docs/evidence/live-logs-0.3.png)

<details>
<summary>Watch the 14-second tour · Live logs, Git history, stashes, and terminal settings</summary>

![Live logs and Git history, followed by the v0.7.0 stash dialog and terminal picker](docs/evidence/workspace-tour.gif)

</details>

## What you can do

- **Run a project.** Pick a folder, review the detected services and ports, then start or stop the whole stack or just the services you need.
- **Trace a request.** Watch up to six log streams side by side. For example, trigger a notification in the frontend and follow it from the API to the Laravel queue worker.
- **Change environment variables.** Edit `.env` or `.env.local` in a form with values hidden by default, or switch to the text editor for multiline settings. Laravel projects can preview SQLite, PostgreSQL, and MySQL suggestions in an unsaved draft.
- **Check Git history.** Follow the commit graph, check the working tree, or stash and restore unfinished changes.
- **Explore the project.** Browse the folder tree, edit Markdown, or open your preferred terminal in a service’s directory.

### Workbench preview · 0.10.0

Choose **App settings → Appearance → Navigation** to switch between a left **Sidebar** and a floating **Island** across the top. Both give you direct access to every module. Home shows service health, ports and quick actions. Select a service name to see its logs.

This branch adds a docked interactive terminal, local read-only SQLite, PostgreSQL and MySQL browsing, and a searchable action palette. Open a service shell, inspect `failed_jobs`, follow a related row and return to the same prompt. Use **Find action** to review scripts before inserting them in a fresh shell.

The database browser never saves passwords or edits project settings. Verify local ports before connecting: a tunnel can point to production. Shells and external tools run with your own permissions.

[Workspace walkthrough](docs/workspace-guide.md) · [Build and verify](docs/Development.md) · [Work on this version](docs/releases/v0.10.0.md)

## Downloads

[Boetheos v0.9.0](https://github.com/talismanjt/boetheos/releases/tag/v0.9.0) · [Source code](https://github.com/talismanjt/boetheos/tree/v0.9.0)

| Platform | Package |
| --- | --- |
| macOS Apple Silicon | [Download Boetheos 0.9.0 for macOS](https://github.com/talismanjt/boetheos/releases/download/v0.9.0/Boetheos-0.9.0-arm64.dmg) |
| Windows x64 | [Download Boetheos 0.7.0 for Windows](https://github.com/talismanjt/boetheos/releases/download/v0.7.0/Boetheos-Setup-0.7.0-x64.exe) |

The macOS v0.9.0 installer includes Laravel and its PHP dependencies. The Windows x64 download remains v0.7.0. Follow the [installation guide](docs/install.md) to configure PHP once. Boetheos opens directly to Home and starts its private local API. A fresh desktop install stores workspaces in SQLite.

## Your first workspace

1. Install your project’s dependencies. Choose **Add workspace**, select the project folder, and check the suggested commands and ports.
2. Save the services and choose **Start Setup**. Use **Stop Setup** for the entire workspace, or select rows to start or stop a batch.
3. Use **Logs** to watch one, two, four, or six live streams. Edit `.env` or open a terminal from any service row. Choose the terminal app in **App settings**.
4. Open **Architecture** for the folder tree, **Documents** for Markdown, and **Git Workflow** for branch history, branch switches, and stash actions.
5. Open the book icon in the toolbar for the **Boetheos Playbook**, with setup instructions, everyday workflows, and troubleshooting.

See [architecture and scalability](docs/architecture.md) for ownership boundaries and the [Enterprise Feature Development sprint](docs/enterprise-sprint.md) for verification and rollout gates.

## Screenshots

### New in v0.7.0 Beta

| [Restore a Git stash](docs/evidence/stash-pop-0.7.png) | [Choose your terminal](docs/evidence/terminal-picker-0.7.png) |
| --- | --- |
| ![Pop a named stash onto the current branch](docs/evidence/stash-pop-0.7.png) | ![Terminal app selection in App settings](docs/evidence/terminal-picker-0.7.png) |
| **Apply** keeps the stash. **Pop** removes it after a successful restore. | Open a service folder in your preferred macOS or Windows terminal. |

### Workspace views from v0.3.0

| [Markdown documents](docs/evidence/documents-0.3.png) | [Environment variables](docs/evidence/env-editor-0.3.png) |
| --- | --- |
| ![Workspace Markdown viewer](docs/evidence/documents-0.3.png) | ![Environment editor with the APP_MODE value masked](docs/evidence/env-editor-0.3.png) |
| **[Git history](docs/evidence/git-workflow-0.3.png)** | **[Project structure](docs/evidence/architecture-0.3.png)** |
| ![Branch details, commit graph, and working tree](docs/evidence/git-workflow-0.3.png) | ![Project folders alongside configured services](docs/evidence/architecture-0.3.png) |

## Contributing

Boetheos is released under the [MIT License](LICENSE). Bug reports, documentation fixes, and pull requests are welcome. For a bug report, include your operating system, Boetheos version, and steps to reproduce the issue. Remove secrets from any logs or screenshots.

### Run from source

Prepare the backend using the [installation guide](docs/install.md), then run the desktop client from the source checkout.

```bash
cd boetho-frontend
npm ci
npm run desktop
```

Use `npm run desktop:dev` while editing the renderer. Run `npm run test:desktop` and `npm run lint` in the frontend, and `php artisan test` in `boetho-backend`. View the [Graphify project graph](graphify-out/graph.html) or its [summary](graphify-out/GRAPH_REPORT.md).

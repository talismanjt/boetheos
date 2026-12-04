<p align="center"><img src="boetho-frontend/src/assets/boetho.svg" alt="" width="48" height="48"></p>

<h1 align="center">Boetheos</h1>

<p align="center">Start your local stack, follow its logs, and manage the workspace from one desktop window.</p>

<p align="center"><strong>Beta · v0.3.0</strong> &nbsp;·&nbsp; <a href="docs/workspace-guide.md">Workspace guide</a> &nbsp;·&nbsp; <a href="docs/install.md">Installation</a> &nbsp;·&nbsp; <a href="docs/releases.md">Release notes</a></p>

## Downloads

| Platform | Package |
| --- | --- |
| macOS Apple Silicon | [Download Boetheos 0.3.0 for macOS](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-0.3.0-arm64.dmg) |
| Windows x64 | [Download Boetheos 0.3.0 for Windows](https://github.com/talismanjt/boetheos/releases/download/v0.3.0/Boetheos-Setup-0.3.0-x64.exe) |

The installers include Laravel and its PHP dependencies. Follow the [installation guide](docs/install.md) to configure PHP and PostgreSQL once. Boetheos then starts Laravel automatically whenever you open the app.

## Your first workspace

1. Select your project folder and review detected frontends, Laravel apps, queue workers, and Reverb services.
2. Save the services and choose **Start Setup**. Use **Stop Setup** for the entire workspace, or select rows to start or stop a batch.
3. Use **Logs** to watch one, four, or six live streams. Use any service row to edit its `.env`.
4. Open **Architecture** for the folder tree, **Documents** for Markdown, and **Git Workflow** for branch history and actions.

See [architecture and scalability](docs/architecture.md) for ownership boundaries and the [Enterprise Feature Development sprint](docs/enterprise-sprint.md) for verification and rollout gates.

## Develop Boetheos

Prepare the backend and PostgreSQL using the [installation guide](docs/install.md), then run the desktop client from the source checkout.

```bash
cd boetho-frontend
npm ci
npm run desktop
```

Use `npm run desktop:dev` while editing the renderer. Run `npm run test:desktop` and `npm run lint` in the frontend, and `php artisan test` in `boetho-backend`. View the [Graphify project graph](graphify-out/graph.html) or its [summary](graphify-out/GRAPH_REPORT.md).

<p align="center">
  <img src="boetho-frontend/src/assets/boetho.svg" alt="" width="48" height="48">
</p>

<h1 align="center">Boetho</h1>

<p align="center">Start your local stack, watch it run, and edit its environment in one desktop window.</p>

<p align="center"><strong>Beta · v0.2.1</strong> &nbsp;·&nbsp; <a href="docs/install.md">Installation</a> &nbsp;·&nbsp; <a href="docs/releases.md">Release notes</a></p>

## Downloads

| Platform | Desktop app |
| --- | --- |
| **Windows x64** | [Download the Windows installer](boetho-frontend/release/0.2.1/Boetho-Setup-0.2.1-x64.exe) |
| **macOS Apple Silicon** | [Download the macOS installer](boetho-frontend/release/0.2.1/Boetho-0.2.1-arm64.dmg) |

Both installers require a local Laravel API and PostgreSQL database. If you have only the desktop installer, get the [backend source ZIP](boetho-frontend/release/0.2.0/Boetho-Backend-0.2.0.zip) and follow the [installation guide](docs/install.md) before signing in.

## In the app

<p align="center"><img src="docs/evidence/overview-0.2.1.png" alt="Boetho dashboard with Beta v0.2.1, running apps, ports, and live logs" width="900"></p>

| If you want to… | Go to… |
| --- | --- |
| See which version you opened | The **Beta** label and version beside the Boetho wordmark |
| Start the Boetho API | **Manage Boetho backend** on the sign-in screen or in Settings |
| Start your frontend and backend together | **Select Folder**, save the apps, then choose **Run Setup** |
| Inspect a process | Its app row and the **Live logs** panel |
| Edit a project’s environment | **Edit environment** on its row to view `.env.example` and save `.env` |

## Start your first workspace

1. Select **Create an account** when you first open Boetho.
2. Choose **Select Folder** and select the root of a development workspace. Boetho can suggest Node apps with a `dev` or `start` script and Laravel apps with an Artisan entry point.
3. Click **Review** and pick a discovered app, or click **Add app** to configure one manually. Confirm its working directory and launch command. Enter the expected port to use port readiness and browser opening, then use **Save application**. Install and configure the app’s own dependencies in advance.
4. Start the app and watch its output. Once its port responds, use **Open in browser**. Use **Stop** to stop the process Boetho started. When the workspace has several saved apps, use **Run Setup** to start them together.
5. Use **Check updates** for the workspace repository or the Git button on an app row for that app’s repository. Boetho fetches remote references and compares the current branch with its upstream. Use your normal Git workflow to apply updates.

Use start commands for projects you trust. Commands run locally with your operating system account’s permissions.

## Run from source

Start the API first using the [installation guide](docs/install.md). In a separate terminal, run these commands from the project root. Use Node.js 22.16 or newer on a supported release line.

```bash
cd boetho-frontend
npm ci
npm run desktop
```

Use `npm run desktop:dev` while editing the renderer. From `boetho-frontend`, use `npm run dist:mac` for Apple Silicon or `npm run dist:win` for Windows x64. Run `npm run test:desktop` for the desktop regression test and `php artisan test` from `boetho-backend` for the Laravel suite.

## Project tracking

See the [release notes](docs/releases.md) for screenshots and verification results, [architecture and scalability](docs/architecture.md) for module boundaries and growth paths, and [NEXUS-Sprint](docs/nexus-sprint.md) for the sprint backlog and pilot gate.

Open the [Graphify project graph](graphify-out/graph.html) or read its [report](graphify-out/GRAPH_REPORT.md). The graph indexes source code locally. From the project root, refresh it after code changes with:

```bash
graphify extract . --code-only
graphify cluster-only . --no-label
```

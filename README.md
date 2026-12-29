<h1 align="center">
  <img src="docs/images/boetheos.svg" width="100%" alt="Boetheos · A desktop workbench for local development">
</h1>

<p align="center">
  <strong>Start your stack. Follow a request. Keep your shell open.</strong>
</p>

<p align="center">
  <a href="#get-boetheos">Downloads</a> &nbsp; · &nbsp;
  <a href="docs/tour.md">Screenshot tour</a> &nbsp; · &nbsp;
  <a href="docs/workspace-guide.md">User guide</a> &nbsp; · &nbsp;
  <a href="ROADMAP.md">Roadmap</a> &nbsp; · &nbsp;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

I built Boetheos because starting one project meant opening four terminals: a frontend, a Laravel API, a queue worker and Reverb. Now I save those commands once, start them together and click any service to see what it’s doing.

[![Boetheos with the Harbor API shell docked below a read-only SQLite table, three open tables and a shipment inspector](docs/images/workbench.png)](docs/tour.md)

> [!NOTE]
> The screenshots show the **0.10.0 preview on `main`**. [Run it from source](docs/Development.md#first-run) for the integrated terminal, database browser and new layouts. The published installers below are earlier versions.

## Get Boetheos

| Platform | Published download | What you get |
| :-- | :-- | :-- |
| macOS · Apple Silicon | [0.9.0 · DMG](https://github.com/talismanjt/boetheos/releases/download/v0.9.0/Boetheos-0.9.0-arm64.dmg) | Service controls, logs, Git, Markdown and Laravel environment suggestions |
| Windows · x64 | [0.7.0 beta · EXE](https://github.com/talismanjt/boetheos/releases/download/v0.7.0/Boetheos-Setup-0.7.0-x64.exe) | Service controls, logs, Git stashes and an external terminal picker |

Install **PHP 8.5** with `pdo_sqlite` and your project’s own tools. Boetheos starts its local Laravel service and prepares a SQLite workspace catalog on first launch. No Boetheos account required.

[Installation and upgrades](docs/install.md) · [Release history](docs/releases.md) · [All downloads](https://github.com/talismanjt/boetheos/releases)

## A morning with Boetheos

**01 &nbsp; Pick a project.** In the 0.11.0 source preview, choose **Add workspace**, select a trusted folder and review commands and available ports. Save your selection, choose any local environment edits and select **Start & open live page**. You can also finish later from **Services → Resume setup**.

Keep the [live page](docs/workspace-guide.md#follow-a-branch-switch) open to follow a confirmed local branch switch in the same tab. For sites that restrict embedding, use **Open in browser** and refresh manually.

For trusted Laravel projects, open **Workspace settings → Laravel migrations** to [run pending migrations](docs/workspace-guide.md#run-laravel-migrations) before ordinary starts, branch-switch restarts, or both. Both options start off. Use a disposable development database: switching back leaves database changes in place.

The source preview [checks for duplicate Next.js development servers](docs/workspace-guide.md#recover-a-service) across workspaces. If a tool is missing, fix its installation and retry that service while the rest of the stack keeps running.

| [Home · Sidebar](docs/images/home.png) | [Home · Island](docs/images/island.png) |
| :--: | :--: |
| [![Dark Home with service status, ports and quick actions alongside the left sidebar](docs/images/home.png)](docs/images/home.png) | [![Light Home with the same project and a floating navigation strip](docs/images/island.png)](docs/images/island.png) |

Change **App settings → Appearance → Navigation** to put modules on the left or across the top. Pick light or dark independently.

**02 &nbsp; Trace a failed job.** Select a service to open its logs. Compare up to six streams, jump from a stack trace to your editor, or open a shell in the API folder. Press <kbd>⌘</kbd> + <kbd>K</kbd> or <kbd>Ctrl</kbd> + <kbd>K</kbd> outside the shell to find a command. Check the folder and arguments, insert it, then press Enter when you’re ready.

| [See what’s running](docs/images/overview.png) | [Find a command](docs/images/palette.png) |
| :--: | :--: |
| [![Overview showing four running services and two configured ports](docs/images/overview.png)](docs/images/overview.png) | [![Find action showing Artisan commands for Harbor API](docs/images/palette.png)](docs/images/palette.png) |

**03 &nbsp; Inspect the data.** Open **Databases**, review the target and test the connection. Filter `failed_jobs` by queue, inspect the JSON payload and follow a foreign key when available. Go Back to your filters, then return to the same shell.

**04 &nbsp; Wrap up.** Review changes in Git Workflow, update the README in split view and choose **Stop Setup**. Managed services stop. Your interactive shell stays open until you close it.

| [Follow a branch](docs/images/git.png) | [Edit project notes](docs/images/documents.png) |
| :--: | :--: |
| [![Git Workflow showing a feature branch merging into main](docs/images/git.png)](docs/images/git.png) | [![Markdown source and rendered README side by side](docs/images/documents.png)](docs/images/documents.png) |

## What’s growing

- **Terminal** — workspace tabs, search, resize, maximize and optional shared tmux sessions on macOS.
- **Databases** — read-only SQLite, PostgreSQL and MySQL browsing with pinned tables, filters, structure and relationships.
- **Developer tools** — pinned commands, editor links, GitHub CLI checks and optional DBeaver, Bruno, Mailpit and Compose actions.

The preview has been exercised on Apple Silicon. [See the checks and limitations](docs/evidence/workbench/README.md) or [help test the next release](ROADMAP.md).

> [!TIP]
> The database browser uses session-only credentials. Check local ports for tunnels before connecting. Shells, project scripts and external tools run with your permissions. Use trusted projects and a limited database account.

## Build with us

Found a confusing step? A documentation fix is a great first pull request. We’d also love small reproduction projects and keyboard or Windows testing.

[Report a bug](https://github.com/talismanjt/boetheos/issues/new?template=bug.yml) · [Suggest a workflow](https://github.com/talismanjt/boetheos/issues/new?template=feature.yml) · [Contributor guide](CONTRIBUTING.md)

**Inside the repo:** [React + Electron](boetho-frontend) · [Laravel](boetho-backend) · [Architecture](docs/architecture.md) · [Design](DESIGN.md) · [Development](docs/Development.md)

Released under the [MIT License](LICENSE).

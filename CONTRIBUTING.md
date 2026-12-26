# Contributing to Boetheos

Welcome! A clearer setup step, a keyboard fix or a tiny sample project can save the next person an afternoon.

## Pick a starting point

- **Using Boetheos?** [Report a bug](https://github.com/talismanjt/boetheos/issues/new?template=bug.yml) with the smallest example that shows it.
- **Missing a feature?** [Describe the workflow](https://github.com/talismanjt/boetheos/issues/new?template=feature.yml). What do you have to switch apps or repeat to do today?
- **Trying your first contribution?** Follow the [setup guide](docs/Development.md#first-run) on a clean checkout. Fix any step that made you stop and guess, or pick a [testing task](ROADMAP.md#help-us-check-the-preview).

Check [open issues](https://github.com/talismanjt/boetheos/issues) before starting. For a new dependency, data access, destructive action or large redesign, discuss the approach first. Small fixes can go directly to a pull request.

## From fork to pull request

1. Fork the repo, clone your fork and create a branch from `main`, for example `git switch -c fix/terminal-focus`.
2. [Start Boetheos](docs/Development.md#first-run). Use a disposable workspace and a dedicated local catalog. Never use a production database for development or tests.
3. Make one focused change. Add a regression test for a bug or update the relevant guide for a new behavior.
4. Run the checks below, then open a pull request against `talismanjt/boetheos:main`. Explain the user-visible change and the checks you ran. List any skipped checks and why.

| Working on | Start here | Check |
| --- | --- | --- |
| Navigation, settings or layouts | [`src/components`](boetho-frontend/src/components) · [Design](DESIGN.md) | Both themes and layouts, keyboard focus, 1200×820 and 640×540 with the dock open |
| Desktop features | [`electron`](boetho-frontend/electron) · [Bridge types](boetho-frontend/src/workbench-model.ts) | Successful actions, invalid paths, stale sessions and cleanup |
| Workspace catalog | [`boetho-backend`](boetho-backend) · [Architecture](docs/architecture.md) | Laravel tests and compatibility with existing workspaces |
| Documentation | [Tour](docs/tour.md) · [User guide](docs/workspace-guide.md) | Follow your steps, open links and check image descriptions |

From `boetho-frontend`:

```sh
npm run lint
npm run build
npm run test:desktop
npm run check:release
```

From `boetho-backend`:

```sh
php artisan test --compact
```

Server tests require opt-in disposable databases. Some browser and native tests depend on the host platform. See [verification](docs/Development.md#verification) for details. Documentation-only changes can list link and rendering checks instead.

## Keep examples safe

Use fictional records in screenshots. Review diffs for `.env` files, keys, terminal history, database rows and machine-specific paths. Avoid posting security-sensitive details in public issues; request a private contact from the maintainer first. Leave build outputs and local caches out of pull requests.

Be specific and kind in reviews. Describe what you observed, include a way to reproduce it and give people room to ask questions. Contributions are covered by the repository’s [MIT license](LICENSE).

# Where Boetheos is going

Boetheos started with a small problem: restarting the same four processes every morning. The next question was what happens **after** they start. Can you follow an error from a log to the right file, inspect the record that caused it and try a fix without losing the shell?

## Available today

| Stage | What changed | Try it |
| --- | --- | --- |
| **0.7.0** · published beta | Local workspace catalog, Git stash recovery and external terminal selection | [Release](https://github.com/talismanjt/boetheos/releases/tag/v0.7.0) |
| **0.8.1** · published on Mac | Overview puts the service, configured port and process state together | [Release](https://github.com/talismanjt/boetheos/releases/tag/v0.8.1) |
| **0.9.0** · published on Mac | Service actions, clearer dashboards and reviewable Laravel database settings | [Release](https://github.com/talismanjt/boetheos/releases/tag/v0.9.0) |
| **0.10.0** · source preview | Sidebar and Island, interactive shells, read-only database tables, command search and tool handoffs | [Tour](docs/tour.md) · [Build](docs/Development.md#first-run) |

## Help us check the preview

Pick one workflow, try it on a disposable project and [tell us what happened](https://github.com/talismanjt/boetheos/issues/new?template=bug.yml). Include your OS, architecture and commit. A short report of what worked is useful alongside any failure.

- **Windows x64:** build the installer on Windows, then try PowerShell or CMD, resizing, Ctrl+C, closing a running tab and the external launcher.
- **Keyboard and screen readers:** try Sidebar and Island with VoiceOver or NVDA. Can you identify the active module, move from the shell to its controls with F6 and return from the row inspector to the correct cell?
- **Real tool installations:** check an editor link with spaces in the path, a signed-out `gh` session or an unavailable tool. Use test accounts and collections. Keep tokens, database values and private paths out of reports.

The [verification record](docs/evidence/workbench/README.md) lists the checks already run. There’s no scheduled release date for the preview.

## Ideas to discuss

Remote connections, saved credentials, query editing and container controls would each change what Boetheos can access or modify. They’re outside the current preview. [Propose a workflow](https://github.com/talismanjt/boetheos/issues/new?template=feature.yml) with a concrete example and the permissions you’d expect before starting a large change.

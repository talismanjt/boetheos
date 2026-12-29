# Project context for agents

This repository includes a Graphify code graph shared by the agency agents at
`graphify-out/graph.json`. For architecture, relationships, or unfamiliar code,
start with a focused graph query from the repository root:

```sh
graphify query "<specific question or symbol>" --budget 1200
```

Use `graphify path "<symbol>" "<symbol>"` to trace connections, or
`graphify explain "<symbol>"` to inspect one node. Narrow queries before
raising the budget. Consult `graphify-out/GRAPH_REPORT.md` for an overview;
do not load the complete graph into context. Check the referenced source files
before relying on results, since the graph can be incomplete or stale.

After relevant code changes, refresh the graph from the repository root with
`graphify update .` (local code extraction, no LLM needed). Documentation is
not semantically indexed by this code-only update. If Graphify is unavailable,
install it with `uv tool install graphifyy` (or `pipx install graphifyy`) and
continue with targeted file searches in the meantime. Follow more specific
instructions in nested `AGENTS.md` files as well.

## Workbench

Keep privileged operations in `boetho-frontend/electron` and renderer contracts in `src/workbench-model.ts`. Use disposable profiles and databases for verification; see `docs/Development.md`. Keep managed services separate from PTYs and use generated read-only database operations. Preserve the existing Laravel catalog. Never log credentials, filter literals or terminal input.

Keep Sidebar and Island on the same navigation registry and route changes through the unsaved-document guard. Check both appearances with the dock open.

Use `nextDevelopment` for scan, edit, catalog writes and startup. Inspect bounded manifests without running scripts. Reserve recognized Next.js development servers by real project folder through shutdown. Keep parallel workers and custom commands independent. Preserve saved rows, commands and ports until reviewed. Never remove project locks or stop external listeners automatically.

Keep live pages local and read-only. Verify the managed listener and current run before announcing HTTP readiness. Preserve embedding restrictions and direct open. For setup, send approved key names through IPC and derive edits in Electron after checking revisions and Git ignore rules. Never include environment contents or live page URLs in diagnostics.

Run desktop checks with Chrome automation disabled by default. Only opt into the disposable browser tests with explicit approval. Never create or change a macOS Keychain for verification.

Keep project migrations opt-in per saved Laravel HTTP service. Validate the reviewed local target and launch in Electron, with separate start and verified-switch policies. Preserve the original requirement on retry. Coordinate generated queue and Reverb starts with the backend. Never forward Artisan output, pass `--force` to a project migration, migrate during checkout recovery or treat the migration PID as a server. Exercise writes only on disposable fixtures.

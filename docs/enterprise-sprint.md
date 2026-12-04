# Enterprise Feature Development

**Mode** NEXUS-Sprint · **Release** Boetheos 0.3.0 Beta · **Started** December 4, 2026 (Asia/Manila)

This feature sprint upgrades the local developer workspace. The scope covers branding, automatic Laravel startup, workspace process controls, environment editing, service discovery, navigation, documentation, architecture, logs, and Git. The release gates follow the [Agency Enterprise Feature Development runbook](https://github.com/msitarzewski/agency-agents/blob/main/strategy/runbooks/scenario-enterprise-feature.md).

## Phase gates

| Phase | Evidence or exit condition | State |
| --- | --- | --- |
| 1 · Requirements and architecture | The feature list maps to the process, workspace, navigation, and Git workstreams. The [architecture contract](architecture.md) identifies ownership and trust boundaries. | Local implementation scope agreed from the request. External stakeholder review is pending. |
| 2 · Foundation | Existing desktop tests and lint passed. The Laravel baseline passed 5 tests and 48 assertions before feature work. | Local baseline verified. |
| 3 · Build | Developer and tester handoffs cover launcher, saved ports, workspace UI, Markdown, and Git. | Integrated workflows passed on Apple Silicon. Git operations also passed against disposable local repositories. |
| 4 · Hardening | Test coverage over 80%, API P95 below 200 ms, WCAG 2.1 AA, zero critical vulnerabilities, specification acceptance, and load at 10× a measured baseline. | Local beta evidence collected. Formal release approval held. |
| 5 · Rollout | Named approvers, a distribution channel, signed platform artifacts, and an opt-in canary with monitoring, support, and rollback. | Pending. |

## Verification evidence

| Check | Observed result |
| --- | --- |
| Native macOS workspace | Isolated PostgreSQL workspace with six real service listeners. Batch operations isolated the selected services. Duplicate ports were rejected and Stop Setup released all six listeners. |
| Native macOS package | Fresh bundled Laravel configured through the app, account registration, dynamic private listener, workspace folder scope, sidebar collapse, Markdown save, Git history, and listener release on quit. |
| API and PostgreSQL | 6 tests and 64 assertions on SQLite and disposable PostgreSQL. Two competing HTTP writes for one port returned 201 and 422. |
| Coverage | Laravel 95.22% of measured statements. Six measured Electron core modules reached 88.04% line and 75.37% branch coverage before the last regression additions. Renderer and IPC coverage are open. |
| Local performance | Guarded workspace API p95 measured 39.8 ms sequentially and 150.1 ms in batches of ten. 90 of 90 requests succeeded in the local fixture. The enterprise traffic baseline is pending. |
| Dependency and accessibility checks | No npm or Composer advisories. Eight automated WCAG 2.1 A/AA scan scenarios passed. Manual accessibility and formal security/compliance sign-off remain open. |
| Screens | [Documents](evidence/documents-0.3.png) · [Architecture](evidence/architecture-0.3.png) · [Live logs](evidence/live-logs-0.3.png) · [Environment](evidence/env-editor-0.3.png) · [Git workflow](evidence/git-workflow-0.3.png) |

The internal beta is suitable for local evaluation. Enterprise distribution remains held for native Windows verification, release signing, manual accessibility review, production-baseline load evidence, named stakeholder approvals, and a monitored canary. Roll back by opening the previous installer with its compatible Laravel environment and PostgreSQL configuration.

## Team and alignment

The Orchestrator sequenced implementation and independent QA. Desktop lifecycle and Laravel, workspace UI, and Git had separate workstream owners. API, accessibility, performance, and release-readiness passes verified the handoffs. Planning covers the Project Shepherd, Senior Project Manager, and Sprint Prioritizer. Design covers UX Architecture, UX Research, and UI Design. Implementation covers frontend, backend, desktop integration, and DevOps. Verification covers Evidence Collection, API Testing, Reality Check, and Performance Benchmarking. Brand and test-analysis reviews apply where the work touches those areas. Formal compliance, budget, and stakeholder approvals require the relevant decision owners.

The owner of the workspace controls the installed sources, dependencies, environment files, Git credentials, and actions. For enterprise deployment, the release owner records installer checks, the security reviewer reviews the trust boundaries, and the product owner approves the pilot and feedback channel.

## Risk controls

- Electron scopes filesystem and Git work to selected workspace folders. The Markdown preview restricts active content and uses revision-based writes.
- The API binds to loopback, verifies that its listener still belongs to the app, and uses a run-specific key.
- PostgreSQL checks account ownership and serializes project port assignments. Electron also guards the live ports it owns.
- Git operations use reviewed repo state and explicit choices for actions that change it. Testing uses temporary repositories and local remotes.

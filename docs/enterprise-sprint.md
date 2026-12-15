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

## Boetheos Playbook

The next NEXUS-Sprint slice adds an in-app manual for local developers. On sign-in, **Boetheos Playbook** opens to first-launch setup. In a workspace, the book icon beside the theme switch and profile opens to the first-workspace walkthrough. The manual is bundled for offline use. **Documents** now opens the selected project's Markdown library. Previously edited product guide copies stay on disk in the versioned `guides` directory under Boetheos user data.

| Phase | Evidence and decision |
| --- | --- |
| 1 · Requirements and architecture | The requested entry point, standalone manual, and workspace Markdown workflow are the acceptance scope. The playbook uses bundled content. Workspace files remain behind the existing Electron ownership and revision checks. |
| 2 · Foundation | The existing Radix dialog toolkit and theme tokens support keyboard and responsive interaction. Baseline lint passed, along with 29 Electron tests and 14 Laravel tests with 109 assertions. |
| 3 · Build | Eight chapters cover first launch, workspace import, processes and logs, environment files, architecture, Markdown, Git, and troubleshooting. The production renderer built successfully. |
| 4 · Hardening | Independent renderer QA passed keyboard open and close, chapter navigation, focus restoration, and Markdown draft preservation in three scenarios. Automated axe scans reported zero WCAG 2.1 A/AA findings in those scenarios. The signed local Apple Silicon package passed native checks with disposable PostgreSQL, including account creation, workspace import, saving the exact Markdown draft to disk after opening the Playbook, and blocking a document request outside the authorized workspace. [Dark theme evidence](evidence/playbook-dark.png) · [Light theme at 640px](evidence/playbook-light.png) |
| 5 · Rollout | Local feature validation only. Native Windows verification and formal enterprise approvals remain open. |

The Orchestrator coordinated scope and independent renderer verification. UX Architecture checked entry points and keyboard behavior. Technical Writing checked instructions against the current UI. Local QA used synthetic workspace data.

## Workspace operations and branch switching

**Mode** NEXUS-Sprint · **Candidate** Boetheos 0.6.0 · **Verified** December 11, 2026 (Asia/Manila)

Overview has separate Summary, Services, Live logs, and Folder preview views. The Summary reports six live KPIs and charts service counts by process status and command type. Services are searchable and paginated, and each row can start or stop its service, open a native terminal in its folder, or go to its repository in Git Workflow. App settings saves the terminal choice on the device.

Git Workflow distinguishes the previewed branch from the checked-out branch and provides vertical and horizontal commit layouts. After confirmation, Electron validates the working tree and selected branch, stops active services in that repository, changes the checkout, and starts the same services again. If checkout fails, Electron attempts to restore the services it stopped. If startup fails, the app reports the affected service and the actual checkout. A branch switch does not overwrite ignored local files.

| Phase or gate | Evidence and decision |
| --- | --- |
| Requirements and architecture | Planning, UX, and backend review agreed on the acceptance scenarios and the existing Electron trust boundary. Terminal IPC accepts a saved service ID and supported profile, with no user-supplied shell command. Git validates the exact local ref and repository revision before stopping services. |
| Foundation | Production build, TypeScript, lint, and whitespace checks passed. Parallel Markdown saves now verify that one exact draft is written and the competing draft is rejected, regardless of which request reaches the write first. |
| Build and functional verification | On macOS, a disposable repository switched from `main` to `feature/overview`; the running service emitted the feature branch output, and the stopped service stayed stopped. Node integration tests also verified a new PID, isolation of other repositories, and recovery after checkout failure. macOS Terminal opened in the service folder, verified from its shell process's working directory. |
| Browser and accessibility | Four native Chromium views passed automated axe WCAG 2.1 A/AA scans. Independent Chromium checks with 60 fixture services covered keyboard navigation, heading focus, pagination, search, and light theme at 640px and 1200px. Full manual accessibility conformance remains open. |
| Regression and coverage | 34 of 34 desktop tests and 16 Laravel tests with 116 assertions passed. The changed Git, process, and terminal modules recorded 93.92%, 92.98%, and 91.67% line coverage. Renderer and main/preload coverage were not measured by Node's unit suite. |
| Security verification | Five native negative checks denied unknown service IDs, unowned terminal and Git folders, a non-allowlisted terminal profile, and an out-of-contract API route. Additional unit checks cover Git dirty and stale state, ignored files, and a service deletion raced with startup. Dependency audits reported zero critical findings, with ten moderate npm findings and six medium and one low Composer advisory. Formal security and compliance sign-off remains open. |
| Performance and load | The local SQLite and Electron API fixture completed 90 of 90 requests. P95 was 7.5 ms serially and 58.1 ms across batches of ten. The independent 60-commit layout computation stayed below 0.37 ms P95 in both orientations. The 10× measured enterprise traffic gate remains open. |
| Rollout | Enterprise release remains on hold pending native Windows evidence, formal security/compliance and stakeholder approvals, distribution signing, and a monitored canary with rollback ownership. |

## Git stashes and terminal picker

**Mode** NEXUS-Sprint · **Candidate** Boetheos 0.7.0 Beta

| Phase or gate | Evidence and decision |
| --- | --- |
| Requirements and architecture | Git operates on the selected repository. Restoring requires a clean working tree and an explicit stash selection. The terminal preference applies to the device. Only Electron main accepts the native picker result and opens a saved service folder. |
| Foundation | Verified the existing repository and terminal IPC entry points through Graphify and source. A native baseline exercised account-free startup, two workspace imports, live branch switching, and scoped deletion. |
| Browser and accessibility | Independent Playwright against Electron verified sidebar navigation and focus, the stash confirmation dialog, picker cancellation, preference storage across reload, and reset to the default. Automated axe WCAG A/AA found zero issues in the dark-theme Pop dialog and in terminal settings across dark and light themes. [Pop dialog](evidence/stash-pop-0.7.png) · [Terminal settings](evidence/terminal-picker-0.7.png) |
| Functional | Disposable Git repositories verified two named stashes and removal of the selected older entry while the newer entry remained. Staged and untracked changes were restored together. A macOS fixture app received the exact saved service folder through LaunchServices. The browser harness supplied the file picker result. Windows path, launch, and fallback logic were tested with fixtures. |
| Unit, integration, and coverage | 41 desktop tests passed. The Laravel suite passed 16 tests and 122 assertions, including a catalog migration that preserved existing workspace and service IDs. Git and terminal modules reached 94.04% and 91.40% line coverage respectively. Coverage is scoped to those modules. |
| Defensive security verification | Electron denied an unknown service ID and a Git folder outside the registered workspace. Unit tests rejected invalid terminal choices and rejected a stale stash selection before restoring. Git retained a conflicting stash. Dependency audits found zero critical advisories, with 10 moderate npm advisories and six medium and one low Composer advisory still open. |
| Performance | Local workspace-list requests had p95 ranges of 20.6–312.7 ms serially and 123.7–758.3 ms across batches of ten. Measurements were taken under varying host activity. The p95 target and 10× enterprise traffic capacity remain open. |
| Packaging | The macOS disk-image checksum and mounted app's strict ad-hoc signature passed. The signed 0.7.0 app passed a fresh-profile startup with the bundled API, local SQLite, and the terminal picker entry point. The Windows NSIS installer and its embedded x64 archive passed integrity checks. The Windows app archive reports version 0.7.0. [Installers and hashes](releases.md#070-beta) |
| Rollout | Local beta only. Native Windows verification, full manual WCAG conformance, formal sign-off, distribution signing, and monitored canary remain open. |

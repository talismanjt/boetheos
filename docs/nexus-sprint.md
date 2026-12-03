# Boetho Startup MVP Build

**Mode** NEXUS-Sprint  
**Activated** December 3, 2026, Asia/Manila  
**Current gate** v0.2 passed local Apple Silicon hardening. Windows x64 runtime validation is open. Phase 5 remains held pending release readiness for the pilot platform, an opt-in pilot, and a feedback channel.

This sprint tests whether developers with multiple local apps can set up a workspace once, start it again with **Run Setup**, and identify failed processes using their ports and logs. v0.1 established the Apple Silicon MVP. v0.2 adds control of Boetho’s own local Laravel API, Laravel discovery in project workspaces, a local environment-file editor, and a Windows x64 download. The local Laravel API keeps accounts and saved configurations in PostgreSQL.

The upstream runbook groups discovery and architecture in week 1, core build in weeks 2–3, hardening in week 4, and launch and optimization in weeks 5–6. Boetho entered this runbook with implementation already underway. The evidence below records the gates retrospectively where work already existed. [Agency startup MVP runbook](https://github.com/msitarzewski/agency-agents/blob/main/strategy/runbooks/scenario-startup-mvp.md)

## Team and handoffs

| Core team | Responsibility and handoff |
| --- | --- |
| Agents Orchestrator | Own this checklist and gate decisions. Record who checked what and hand validated builds to the next owner. |
| Senior Project Manager | Keep acceptance criteria aligned with the agreed MVP and review the architecture package. |
| Sprint Prioritizer | Maintain the ordered backlog. Move newly requested features to a later iteration unless required to pass an MVP gate. |
| UX Architect | Own the folder-to-running journey, accessible interaction states, and the visual system contract. |
| Frontend Developer | Deliver React and shadcn/ui flows with local fonts and the Boetho brand. Hand each flow and its test steps to Evidence Collector. |
| Backend Architect | Own Laravel module boundaries, auth and ownership checks, PostgreSQL migrations, and API verification. |
| DevOps Automator | Own dependency setup, reproducible builds, installer evidence, and distribution prep. |
| Evidence Collector | Run the acceptance checks and preserve commands, outcomes, and screenshots where the interface is relevant. |
| Reality Checker | Independently review the built package, the evidence, and unresolved findings before a release decision. |

The orchestration pass sequenced the core roles within the four-agent concurrency limit. Frontend, backend, and documentation specialists delivered the initial build. The UX Architect reviewed native captures. The Senior Project Manager and Sprint Prioritizer reviewed scope and pilot gates. The DevOps Automator verified the package and local services. The Evidence Collector and Reality Checker performed independent release checks and reported the concurrent-port defect before the final retest.

**Growth team, week 3 onward.** Growth Hacker owns pilot recruitment planning and acquisition experiments. Content Creator owns the quickstart and release materials. Social Media Strategist prepares channel-specific launch copy. Invitations, posting, and distribution follow release readiness and owner authorization.

**Support team, as needed.** Brand Guardian reviews identity and visual consistency. Analytics Reporter defines and summarizes pilot measures. Rapid Prototyper tests high-risk usability assumptions. AI Engineer stays on standby for future features involving AI. Performance Benchmarker measures discovery and process management at the expected workspace size. Infrastructure Maintainer reviews dependencies, health checks, and recovery.

## v0.2 scope and acceptance

| Deliverable | Acceptance criterion |
| --- | --- |
| Manage Boetho’s backend | From sign-in or Settings, select a prepared Laravel folder, start its API, and see health, status, port, and live logs. Stop a server started by Boetho. Recognize a healthy externally started Boetho API and keep its process running. Show a port conflict for an unrelated listener. |
| Discover workspace backends | Detect a Laravel project, show its suggested Artisan command, and let the developer confirm working folder, command, and port before including the app in **Run Setup**. |
| Edit project environments | Open a saved app’s or Boetho API’s `.env`. Show `.env.example` as a read-only reference and allow it to seed a new draft. Save changes explicitly to the selected project, reject a stale draft when the file changed elsewhere, and keep values local. |
| Install on Windows x64 | Produce an NSIS setup executable with a documented local PHP/PostgreSQL path. Verify the artifact and run an end-to-end Windows install, launch, backend start/stop, and environment edit before approving a Windows pilot. |

## v0.2 phase gates and evidence

| Phase | Status and evidence |
| --- | --- |
| 0–1. Discovery and architecture | **Passed for the engineering sprint.** Scope covers local backend control, environment editing, and a Windows download. Electron owns process and file operations. Laravel and PostgreSQL remain the local account and configuration service. The [architecture guide](architecture.md) and [installation guide](install.md) record the runtime boundaries and setup. |
| 2–3. Foundation and core build | **Passed for the implementation checks.** The Electron regression suite passed eight tests covering backend ownership, conflicts, environment writes and protection, and process behavior. A separate isolated Artisan run verified backend start, live logs, and stop. |
| 4. Polish and hardening | **Apple Silicon passed locally. Windows remains open.** The packaged macOS app passed native UI checks for Laravel discovery, `.env` editing with `.env.example`, stale-save rejection, and recognition of the external API. Disk image integrity and strict app signature verification passed for [Boetho 0.2.0 ARM64](../boetho-frontend/release/0.2.0/Boetho-0.2.0-arm64.dmg). Windows package checks belong in the release record. Native Windows runtime verification requires a Windows host. [Backend panel](evidence/backend-panel.png) · [Environment editor](evidence/environment-panel.png) |
| 5. Launch and growth | **Held.** The real-user pilot and feedback channel have yet to start. Platform-specific release evidence is required before enrolling participants on that platform. |

## v0.1 baseline backlog

The RICE scores are planning estimates for a proposed eight-person pilot. Reach is estimated users in that cohort, impact is scored 1–3, confidence is 0–1, and effort is estimated person-days. RICE is reach × impact × confidence ÷ effort. Implementation dependencies determine execution order when they differ from the ranking.

| Deliverable | Priority | RICE (inputs) | Acceptance criterion |
| --- | --- | --- | --- |
| Workspace picker and discovery | Must | 10.8 (8 × 3 × 0.9 ÷ 2) | Select a real folder, see a candidate, and save its reviewed settings. Handle cancellation and show an empty state. |
| Process status and logs | Must | 10.8 (8 × 3 × 0.9 ÷ 2) | A configured port controls readiness and opening. Output appears live, and a port conflict leaves the existing listener untouched. |
| Apple Silicon installer and setup guide | Must | 9.6 (8 × 2 × 0.9 ÷ 1.5) | Install the disk image, launch from Finder, connect to the documented local API, and complete the first workspace without running the renderer dev server. |
| Identity and PostgreSQL persistence | Must | 7.2 (8 × 2 × 0.9 ÷ 2) | Register, sign in, restore saved configuration, and reject cross-account access. |
| Individual controls and Run Setup | Must | 7.2 (8 × 3 × 0.9 ÷ 3) | Run two saved apps on distinct ports. Report a conflict when the same port is configured twice. Stop Boetho-owned processes, verify port release, and leave an unrelated listener running. |
| Workspace and app Git checks | Must | 4.2 (6 × 1 × 0.7 ÷ 1) | Report whether a tracked branch is current or behind, including apps in separate repositories, while preserving the working tree. |

Remote host control, dependency sequencing, shared workspaces, and managed updates belong in later iterations. Keep the desktop-runtime boundary and module APIs reusable for those additions. [Architecture and scalability](architecture.md)

## v0.1 phase gates and evidence

| Phase | Gate | Status and evidence |
| --- | --- | --- |
| 0. Discovery | Define the audience, core problem, workflow, and scope. | **Passed for the engineering sprint.** The target is a developer on Apple Silicon with several local apps. The user requested folder discovery, one-click launch, status, logs, and update checks. The startup flow and backlog capture that scope. External demand remains a pilot question. |
| 1. Architecture | Document ownership boundaries, core interaction flow, design system, and storage. | **Passed for the engineering sprint.** Electron owns local process access. React and shadcn/ui render the workflow. Laravel module boundaries and PostgreSQL ownership are documented. The [architecture guide](architecture.md) and [setup guide](../README.md) record those decisions. |
| 2. Foundation | Build the renderer and local API, migrate PostgreSQL, and reproduce packaging. | **Passed locally.** Frontend build and lint passed. Laravel reports enabled IdentityAccess and Workspaces modules, and the PostgreSQL migration and health checks passed. The Apple Silicon build command produced [the disk image](../boetho-frontend/release/Boetho-0.1.0-arm64.dmg). Managed release automation remains future work. |
| 3. Core build | Run the Dev–QA loop on the core behaviors before entering release QA. | **Core smoke checks passed.** Laravel tests passed with five tests and 48 assertions, including an isolated PostgreSQL run. A source Electron smoke test verified IPC, PostgreSQL-backed account and workspace, discovery, configured port, live logs, and stop. Separate fixtures verified port-conflict isolation and Git ahead/behind detection. |
| 4. Polish and hardening | Verify the packaged app, UI workflow, color modes, and recovery. | **Ready for local Apple Silicon testing.** Independent QA found a concurrent same-port defect. The fix reserves ports before startup and the regression test passed. The final mounted installer passed signature checks and a two-app native workflow. A separate run relaunched the packaged app, signed in, and recovered both saved apps. [QA evidence](../design-qa.md) |
| 5. Launch and growth | Release to a real pilot with a feedback channel and monitor first-run outcomes. | **Held.** No pilot installer has been distributed, and real-user results are pending. |

Use a task-specific pass or fail result in each Dev–QA handoff. A failure returns to the implementation owner with exact reproduction steps. After three unsuccessful attempts, the Orchestrator records the blocker and keeps the gate open.

## v0.1 release evidence

- macOS 27.2.1 on arm64. `hdiutil verify` and strict deep `codesign` verification passed for [Boetho 0.1.0](../boetho-frontend/release/Boetho-0.1.0-arm64.dmg). SHA-256 is `58ccbc15cd0cb765f5daee3e638986091114d61157acc6dd5ef9b56cada34ed5`.
- Native QA used fixture apps and the live local Postgres-backed API. It verified account creation, folder discovery, app configuration, two distinct listening ports, browser URL handoff, live logs, stop and port release, light and dark modes, and saved configuration after relaunch and sign-in. The test supplied the native picker selection and intercepted the browser handoff so it could assert the URL.
- Independent checks verified Git upstream changes and preservation of an unrelated listener. The packaged release uses an ad-hoc signature, and Laravel and PostgreSQL run separately.

## Pilot and feedback

Recruit an initial group of Apple Silicon developers who regularly run two or more local apps. Ask participants to follow the setup guide and complete their first **Run Setup** on their own projects. Record install completion, first workspace saved, first stack started, time from launch to a working stack, and any point that needed help. Collect feedback through one agreed channel and prioritize recurring blockers before expanding access.

The runbook targets a live product within six weeks, first users within 48 hours of launch, first-week uptime above 99%, and at least 50 feedback responses within two weeks. For this local pilot, track API availability during observed test sessions and report the actual cohort size alongside feedback counts. [Agency startup MVP runbook](https://github.com/msitarzewski/agency-agents/blob/main/strategy/runbooks/scenario-startup-mvp.md)

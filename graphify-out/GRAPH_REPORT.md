# Graph Report - Boetho  (2026-12-26)

## Corpus Check
- 141 files · ~84,171 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 27 file(s) not represented in the graph (top: .css 16, (none) 9, .xml 1)

## Summary
- 1271 nodes · 2593 edges · 92 communities (59 shown, 33 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 109 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `da50cecb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- env-files.cjs
- ManagedApplication
- git-workflow.cjs
- workspaces.cjs
- Illuminate\Database\Schema\Blueprint
- pty-dock.test.cjs
- main.cjs
- EnvironmentEditor
- boetho-backend/package.json
- ref_node_path
- Modal
- build
- WorkspaceScreen
- compilerOptions
- workspace-files.cjs
- errorText
- components.json
- compilerOptions
- terminal.cjs
- class-variance-authority
- devDependencies
- workspace.tsx
- RouteServiceProvider.php
- git-workflow.tsx
- eslint.config.js
- backend-service.cjs
- processes.cjs
- explorer.tsx
- database-adapter.test.cjs
- Workspaces/composer.json
- scripts
- backend-service.test.cjs
- boetho-backend/composer.json
- require-dev
- button.tsx
- config
- scripts
- index.cjs
- pty-sessions.test.cjs
- AppServiceProvider
- require
- WorkspaceImportTest
- psr-4
- extra
- Nwidart\Modules\Support\ModuleServiceProvider
- electron
- DatabaseSeeder
- ExampleTest
- workspace-lifecycle.test.cjs
- autoload-dev
- overrides
- tsconfig.json
- Controller.php
- database-manager.test.cjs
- boetho-frontend/package.json
- command-palette.tsx
- Workspace
- Illuminate\Http\Request
- backend-service.test.cjs
- ManagedApplicationController.php
- processes.test.cjs
- ApplicationPorts.php
- bootstrap/app.php
- api.php
- createDatabaseManager
- electron-builder@^26.18.0
- react
- workspaces.test.cjs
- @fontsource/raleway@^5.3.0
- remark-gfm
- ref_node_assert
- workspace-overview.tsx
- terminal-screen.ts
- clsx
- @fontsource/jetbrains-mono@^5.3.0
- @fontsource/roboto@^5.3.0
- tailwindcss@^4.3.5
- @tailwindcss/vite@^4.3.5
- typescript@~6.0.3
- vite@^8.4.0
- @vitejs/devtools-vite@^0.8.3

## God Nodes (most connected - your core abstractions)
1. `WorkspaceScreen()` - 60 edges
2. `Button()` - 58 edges
3. `errorText()` - 47 edges
4. `react` - 30 edges
5. `lucide-react` - 25 edges
6. `Modal()` - 23 edges
7. `EnvironmentEditor()` - 23 edges
8. `Workspace` - 19 edges
9. `compilerOptions` - 19 edges
10. `Desktop` - 18 edges

## Surprising Connections (you probably didn't know these)
- `WorkspaceScreen()` --indirect_call--> `savedLogLayout()`  [INFERRED]
  boetho-frontend/src/components/workspace.tsx → boetho-frontend/src/workspace-view.ts
- `save()` --indirect_call--> `content()`  [INFERRED]
  boetho-frontend/src/components/documents.tsx → boetho-frontend/src/components/databases/grid.tsx
- `run()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/command-palette.tsx → boetho-frontend/src/model.ts
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/environment-editor.tsx → boetho-frontend/src/model.ts
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/workspace-scan-dialog.tsx → boetho-frontend/src/model.ts

## Import Cycles
- None detected.

## Communities (92 total, 33 thin omitted)

### Community 0 - "env-files.cjs"
Cohesion: 0.15
Nodes (24): changed(), { constants }, { createHash, randomUUID }, detectProjectFramework(), ensureRegular(), fs, isEnvName(), listEnvVariants() (+16 more)

### Community 1 - "ManagedApplication"
Cohesion: 0.19
Nodes (3): ManagedApplication, ManagedApplicationFactory, WorkspaceFactory

### Community 2 - "git-workflow.cjs"
Cohesion: 0.10
Nodes (39): actionArgs(), actionError(), active, belongsToRepository(), configuredRemote(), conflicts, { createHash }, exactRef() (+31 more)

### Community 3 - "workspaces.cjs"
Cohesion: 0.23
Nodes (13): assignPorts(), { constants }, discover(), fs, nodeRole(), path, preferredManager(), projectName() (+5 more)

### Community 4 - "Illuminate\Database\Schema\Blueprint"
Cohesion: 0.10
Nodes (12): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#1}(), {closure#2}(), {closure#3}() (+4 more)

### Community 5 - "pty-dock.test.cjs"
Cohesion: 0.13
Nodes (10): assert, dockFixture, fs, http, navigationFixture, options, os, path (+2 more)

### Community 6 - "main.cjs"
Cohesion: 0.07
Nodes (36): findBackendFolder(), { app, BrowserWindow, dialog, ipcMain, shell }, applicationWrites, backendService, backendSettings(), backendStartup, bundledBackend(), bundledBackendRoot() (+28 more)

### Community 7 - "EnvironmentEditor"
Cohesion: 0.12
Nodes (23): assert, { test }, EnvironmentEditor(), addVariable(), applyDatabaseSuggestions(), applyExample(), edited(), submit() (+15 more)

### Community 8 - "boetho-backend/package.json"
Cohesion: 0.09
Nodes (23): devDependencies, concurrently@^10.0.3, laravel-vite-plugin@^3.1, tailwindcss@^4.0.0, @tailwindcss/vite@^4.0.0, vite@^8.0.0, tailwindcss, @tailwindcss/vite (+15 more)

### Community 9 - "ref_node_path"
Cohesion: 0.14
Nodes (9): destination, entries, install, source, assert, fs, os, path (+1 more)

### Community 10 - "Modal"
Cohesion: 0.21
Nodes (9): Modal(), LaunchControls(), Sessions, TerminalDock(), TerminalPane(), DockProps, TerminalTab, useTerminalSessions() (+1 more)

### Community 11 - "build"
Cohesion: 0.09
Nodes (23): build, appId, artifactName, asarUnpack, directories, extraResources, files, mac (+15 more)

### Community 12 - "WorkspaceScreen"
Cohesion: 0.08
Nodes (27): ApplicationTable(), labels, Playbook(), DatabaseBrowser, Documents, gitLabel(), GitWorkflow, WorkspaceScreen() (+19 more)

### Community 13 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 14 - "workspace-files.cjs"
Cohesion: 0.09
Nodes (30): assert, fs, os, path, test, assertDocument(), { constants }, { createHash, randomUUID } (+22 more)

### Community 15 - "errorText"
Cohesion: 0.20
Nodes (13): AppSettings(), changeTerminal(), ApplicationEditor(), submit(), BackendServicePanel(), choose(), refresh(), refresh() (+5 more)

### Community 16 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 17 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 18 - "terminal.cjs"
Cohesion: 0.15
Nodes (17): applicationCommand(), createTerminalSettings(), choose(), get(), isApplicationPath(), open(), read(), reset() (+9 more)

### Community 20 - "devDependencies"
Cohesion: 0.09
Nodes (22): devDependencies, lucide-react@^1.87.0, @radix-ui/react-dialog@^1.3.1, @radix-ui/react-slot@^1.5.0, react@^19.3.1, react-dom@^19.3.1, react-markdown@^10.1.0, tailwind-merge@^3.7.3 (+14 more)

### Community 21 - "workspace.tsx"
Cohesion: 0.08
Nodes (36): Navigation, layouts, LiveStatus(), LogOutput(), link(), read(), LogPanel(), sameEntries() (+28 more)

### Community 23 - "git-workflow.tsx"
Cohesion: 0.14
Nodes (21): actionCopy, ChangeList(), CommitHistory(), Dialog, formatDate, GitActionModal(), GitWorkflow(), History (+13 more)

### Community 24 - "eslint.config.js"
Cohesion: 0.15
Nodes (12): eslint@^10.15.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8, globals@^17.14.0, typescript-eslint@^8.73.0, eslint, @eslint/js (+4 more)

### Community 25 - "backend-service.cjs"
Cohesion: 0.45
Nodes (11): createBackendService(), boot(), cleanup(), endpoint(), environment(), migrate(), origin(), start() (+3 more)

### Community 26 - "processes.cjs"
Cohesion: 0.13
Nodes (20): assertDesktopPort(), activeStates, { createConnection }, { createInterface }, exec, { execFile, spawn }, findProcessOnPort(), freePort() (+12 more)

### Community 27 - "explorer.tsx"
Cohesion: 0.06
Nodes (64): ConnectionForm(), choose(), edit(), preview(), reset(), defaults(), Props, Explorer() (+56 more)

### Community 28 - "database-adapter.test.cjs"
Cohesion: 0.10
Nodes (35): BrowserError, invalidConnection(), { isAbsolute }, localOptions(), mysql(), openDriver(), postgres(), safeError() (+27 more)

### Community 29 - "Workspaces/composer.json"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\Workspaces\\, Modules\\Workspaces\\Database\\Factories\\ (+2 more)

### Community 30 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, check:release, desktop, desktop:dev, dev, dist:mac, dist:win (+5 more)

### Community 31 - "backend-service.test.cjs"
Cohesion: 0.18
Nodes (9): { createHmac, randomBytes, timingSafeEqual }, { createServer }, fs, hasFile(), inspectFolder(), path, proof(), { setTimeout: delay } (+1 more)

### Community 32 - "boetho-backend/composer.json"
Cohesion: 0.22
Nodes (8): description, keywords, license, minimum-stability, name, prefer-stable, $schema, type

### Community 33 - "require-dev"
Cohesion: 0.22
Nodes (9): require-dev, fakerphp/faker, laravel/boost, laravel/pail, laravel/pao, laravel/pint, mockery/mockery, nunomaduro/collision (+1 more)

### Community 34 - "button.tsx"
Cohesion: 0.12
Nodes (19): statusLabels, Mode, Addition, EnvironmentFile, View, buttonVariants, FileTree(), WorkspaceArchitecture() (+11 more)

### Community 35 - "config"
Cohesion: 0.25
Nodes (8): pestphp/pest-plugin, php-http/discovery, wikimedia/composer-merge-plugin, config, allow-plugins, optimize-autoloader, preferred-install, sort-packages

### Community 36 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, dev, post-autoload-dump, post-root-package-install, post-update-cmd, pre-package-uninstall, setup, test

### Community 37 - "index.cjs"
Cohesion: 0.10
Nodes (35): fixture(), commands(), { constants }, discover(), editors, executable(), firstFile(), fs (+27 more)

### Community 38 - "pty-sessions.test.cjs"
Cohesion: 0.10
Nodes (26): createPtySessions(), close(), closeAll(), create(), has(), input(), lookup(), matches() (+18 more)

### Community 40 - "require"
Cohesion: 0.40
Nodes (5): require, laravel/framework, laravel/tinker, nwidart/laravel-modules, php

### Community 41 - "WorkspaceImportTest"
Cohesion: 0.09
Nodes (6): BoethoApiTest, ExampleTest, VerifiesDesktopConnection, WorkspaceImportTest, WorkspaceSettingsTest, TestCase

### Community 42 - "psr-4"
Cohesion: 0.40
Nodes (5): autoload, psr-4, App\\, Database\\Factories\\, Database\\Seeders\\

### Community 43 - "extra"
Cohesion: 0.40
Nodes (5): extra, laravel, merge-plugin, dont-discover, include

### Community 46 - "electron"
Cohesion: 0.40
Nodes (3): { contextBridge, ipcRenderer }, electron@^45.6.0, electron

### Community 50 - "workspace-lifecycle.test.cjs"
Cohesion: 0.14
Nodes (11): makeWorkspaceLifecycle(), removeService(), start(), stopService(), assert, { createServer }, fs, path (+3 more)

### Community 52 - "autoload-dev"
Cohesion: 0.67
Nodes (3): autoload-dev, psr-4, Tests\\

### Community 53 - "overrides"
Cohesion: 0.67
Nodes (3): overrides, minimatch@>=7 <11.0.8, tar

### Community 56 - "database-manager.test.cjs"
Cohesion: 0.12
Nodes (18): { fork }, path, { randomUUID }, fs, network(), path, ports, preview() (+10 more)

### Community 57 - "boetho-frontend/package.json"
Cohesion: 0.14
Nodes (17): setupClient(), dependencies, mysql2@3.27.0, node-pty@1.1.0, pg@8.23.1, @xterm/addon-search@0.16.0, @xterm/xterm@6.0.0, description (+9 more)

### Community 58 - "command-palette.tsx"
Cohesion: 0.13
Nodes (25): Choice, CommandPalette(), pin(), pinned(), run(), CommandPaletteProps, HomeShortcuts(), HomeShortcutsProps (+17 more)

### Community 59 - "Workspace"
Cohesion: 0.24
Nodes (4): {closure#1}(), {closure#2}(), WorkspacesController, Workspace

### Community 61 - "backend-service.test.cjs"
Cohesion: 0.15
Nodes (8): desktop, assert, { createServer }, fs, path, { spawnSync }, { test }, { tmpdir }

### Community 62 - "ManagedApplicationController.php"
Cohesion: 0.32
Nodes (6): {closure#1}(), {closure#2}(), {closure#3}(), ManagedApplicationController, {closure#3}(), ApplicationPorts

### Community 63 - "processes.test.cjs"
Cohesion: 0.13
Nodes (19): developerPath(), fail(), makeRunner(), getLogs(), getStatus(), isPortReserved(), start(), startExecutable() (+11 more)

### Community 65 - "bootstrap/app.php"
Cohesion: 0.32
Nodes (3): {closure#1}(), {closure#2}(), {closure#3}()

### Community 74 - "createDatabaseManager"
Cohesion: 0.62
Nodes (7): createDatabaseManager(), active(), change(), connect(), disconnect(), read(), receive()

### Community 77 - "react"
Cohesion: 0.36
Nodes (3): version, App(), Brand()

### Community 78 - "workspaces.test.cjs"
Cohesion: 0.25
Nodes (6): assert, { createServer }, fs, path, { test }, { tmpdir }

### Community 81 - "ref_node_assert"
Cohesion: 0.17
Nodes (8): assert, { randomBytes }, test, assert, fs, os, path, test

### Community 82 - "workspace-overview.tsx"
Cohesion: 0.24
Nodes (9): ModuleHome(), ServiceHealth(), stateLabels, ServiceChart(), serviceType(), serviceTypes, stateLabels, WorkspaceOverview() (+1 more)

### Community 83 - "terminal-screen.ts"
Cohesion: 0.28
Nodes (6): @xterm/addon-fit@0.11.0, TerminalScreen, open(), select(), TerminalBridge, @xterm/addon-fit

## Knowledge Gaps
- **33 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `electron` to `boetho-frontend/package.json`, `backend-service.test.cjs`, `main.cjs`?**
  _High betweenness centrality (0.100) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `WorkspaceScreen()` (e.g. with `key()` and `refreshGit()`) actually correct?**
  _`WorkspaceScreen()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `env-files.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.1452991452991453 - nodes in this community are weakly interconnected._
- **Why does `react` connect `button.tsx` to `Modal`, `WorkspaceScreen`, `react`, `devDependencies`, `workspace.tsx`, `git-workflow.tsx`, `boetho-frontend/package.json`, `command-palette.tsx`, `explorer.tsx`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Should `git-workflow.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.10452961672473868 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `button.tsx` to `Modal`, `WorkspaceScreen`, `workspace-overview.tsx`, `devDependencies`, `workspace.tsx`, `git-workflow.tsx`, `boetho-frontend/package.json`, `command-palette.tsx`, `explorer.tsx`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `Illuminate\Database\Schema\Blueprint` be split into smaller, more focused modules?**
  _Cohesion score 0.10227272727272728 - nodes in this community are weakly interconnected._
# Graph Report - Boetho  (2026-12-21)

## Corpus Check
- 108 files · ~612,622 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: .css 12, (none) 9, .xml 1)

## Summary
- 927 nodes · 1723 edges · 83 communities (49 shown, 34 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 63 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `13943eab`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Illuminate\Http\Request
- ManagedApplication
- git-workflow.cjs
- makeRunner
- Illuminate\Database\Schema\Blueprint
- log-panel.tsx
- main.cjs
- EnvironmentEditor
- boetho-backend/package.json
- ref_node_path
- model.ts
- build
- WorkspaceScreen
- compilerOptions
- workspace-files.cjs
- Button
- components.json
- compilerOptions
- terminal.cjs
- boetho-frontend/package.json
- devDependencies
- workspace.tsx
- RouteServiceProvider.php
- git-workflow.tsx
- eslint.config.js
- backend-service.cjs
- processes.cjs
- errorText
- Workspace
- Workspaces/composer.json
- scripts
- backend-service.test.cjs
- boetho-backend/composer.json
- require-dev
- workspace.tsx
- config
- scripts
- @tailwindcss/vite@^4.3.5
- ManagedApplicationController.php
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
- clsx
- @fontsource/roboto@^5.3.0
- workspace-overview.tsx
- react-dom
- workspace-lifecycle.test.cjs
- @types/node@^26.6.6
- ApplicationPorts.php
- processes.test.cjs
- tailwindcss@^4.3.5
- bootstrap/app.php
- workspaces.test.cjs
- api.php
- makeWorkspaceLifecycle
- class-variance-authority
- clsx
- react-markdown
- tailwindcss@^4.3.5
- vite@^8.4.0
- @vitejs/devtools-vite@^0.8.3

## God Nodes (most connected - your core abstractions)
1. `WorkspaceScreen()` - 48 edges
2. `Button()` - 37 edges
3. `errorText()` - 36 edges
4. `EnvironmentEditor()` - 21 edges
5. `react` - 19 edges
6. `compilerOptions` - 19 edges
7. `lucide-react` - 18 edges
8. `Modal()` - 16 edges
9. `ManagedApplication` - 15 edges
10. `Workspace` - 15 edges

## Surprising Connections (you probably didn't know these)
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/environment-editor.tsx → boetho-frontend/src/model.ts
- `WorkspaceScreen()` --indirect_call--> `savedLogLayout()`  [INFERRED]
  boetho-frontend/src/components/workspace.tsx → boetho-frontend/src/workspace-view.ts
- `{closure#1}()` --references--> `ManagedApplication`  [EXTRACTED]
  boetho-backend/Modules/Workspaces/app/Http/Controllers/ManagedApplicationController.php → boetho-backend/Modules/Workspaces/app/Models/ManagedApplication.php
- `{closure#2}()` --references--> `ManagedApplication`  [EXTRACTED]
  boetho-backend/Modules/Workspaces/app/Http/Controllers/ManagedApplicationController.php → boetho-backend/Modules/Workspaces/app/Models/ManagedApplication.php
- `WorkspacesController` --references--> `ApplicationPorts`  [EXTRACTED]
  boetho-backend/Modules/Workspaces/app/Http/Controllers/WorkspacesController.php → boetho-backend/Modules/Workspaces/app/Services/ApplicationPorts.php

## Import Cycles
- None detected.

## Communities (83 total, 34 thin omitted)

### Community 1 - "ManagedApplication"
Cohesion: 0.19
Nodes (3): ManagedApplication, ManagedApplicationFactory, WorkspaceFactory

### Community 2 - "git-workflow.cjs"
Cohesion: 0.09
Nodes (40): desktop, actionArgs(), actionError(), active, belongsToRepository(), configuredRemote(), conflicts, { createHash } (+32 more)

### Community 3 - "makeRunner"
Cohesion: 0.19
Nodes (15): developerPath(), fail(), makeRunner(), isPortReserved(), start(), startExecutable(), startProcess(), stop() (+7 more)

### Community 4 - "Illuminate\Database\Schema\Blueprint"
Cohesion: 0.10
Nodes (12): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#1}(), {closure#2}(), {closure#3}() (+4 more)

### Community 5 - "log-panel.tsx"
Cohesion: 0.16
Nodes (16): layouts, LiveStatus(), LogOutput(), read(), LogPanel(), sameEntries(), timeFormat, timeLabel() (+8 more)

### Community 6 - "main.cjs"
Cohesion: 0.05
Nodes (59): findBackendFolder(), changed(), { constants }, { createHash, randomUUID }, ensureRegular(), fs, isEnvName(), listEnvVariants() (+51 more)

### Community 7 - "EnvironmentEditor"
Cohesion: 0.11
Nodes (23): assert, { test }, Addition, EnvironmentEditor(), addVariable(), applyExample(), edited(), submit() (+15 more)

### Community 8 - "boetho-backend/package.json"
Cohesion: 0.10
Nodes (20): devDependencies, concurrently@^10.0.3, laravel-vite-plugin@^3.1, tailwindcss@^4.0.0, @tailwindcss/vite@^4.0.0, vite@^8.0.0, tailwindcss, @tailwindcss/vite (+12 more)

### Community 9 - "ref_node_path"
Cohesion: 0.08
Nodes (19): destination, entries, install, source, assert, fs, path, { test } (+11 more)

### Community 10 - "model.ts"
Cohesion: 0.15
Nodes (16): statusLabels, Mode, GitActionRequest, FileTree(), WorkspaceArchitecture(), WorkspaceCatalog(), Documents, BackendStatus (+8 more)

### Community 11 - "build"
Cohesion: 0.10
Nodes (21): build, appId, artifactName, directories, extraResources, files, mac, productName (+13 more)

### Community 12 - "WorkspaceScreen"
Cohesion: 0.11
Nodes (16): ApplicationTable(), gitLabel(), WorkspaceScreen(), changeProcesses(), deleteWorkspace(), openPage(), openServiceGit(), pickWorkspace() (+8 more)

### Community 13 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 14 - "workspace-files.cjs"
Cohesion: 0.12
Nodes (22): assertDocument(), { constants }, { createHash, randomUUID }, decoder, excluded, fs, locate(), markdown() (+14 more)

### Community 15 - "Button"
Cohesion: 0.20
Nodes (15): Modal(), GitActionModal(), Playbook(), Button(), buttonVariants, ServicePreview(), WorkspaceScanDialog(), cn() (+7 more)

### Community 16 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 17 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 18 - "terminal.cjs"
Cohesion: 0.15
Nodes (17): applicationCommand(), createTerminalSettings(), choose(), get(), isApplicationPath(), open(), read(), reset() (+9 more)

### Community 19 - "boetho-frontend/package.json"
Cohesion: 0.14
Nodes (12): description, tailwind-merge@^3.7.3, @types/react@^19.3.0, @vitejs/devtools-rolldown@^0.8.3, main, name, private, type (+4 more)

### Community 20 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, electron-builder@^26.18.0, @fontsource/jetbrains-mono@^5.3.0, lucide-react@^1.87.0, @radix-ui/react-dialog@^1.3.1, @radix-ui/react-slot@^1.5.0, react@^19.3.1, @types/react-dom@^19.3.0 (+8 more)

### Community 21 - "workspace.tsx"
Cohesion: 0.18
Nodes (12): App(), Brand(), ModuleHome(), ModuleIllustration(), moduleCards, ModuleId, Editor, moduleSections (+4 more)

### Community 23 - "git-workflow.tsx"
Cohesion: 0.15
Nodes (17): actionCopy, ChangeList(), CommitHistory(), Dialog, formatDate, GitWorkflow(), History, GitAction (+9 more)

### Community 24 - "eslint.config.js"
Cohesion: 0.15
Nodes (12): eslint@^10.15.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8, globals@^17.14.0, typescript-eslint@^8.73.0, eslint, @eslint/js (+4 more)

### Community 25 - "backend-service.cjs"
Cohesion: 0.39
Nodes (12): createBackendService(), boot(), cleanup(), endpoint(), environment(), migrate(), origin(), start() (+4 more)

### Community 26 - "processes.cjs"
Cohesion: 0.15
Nodes (15): assertDesktopPort(), activeStates, { createConnection }, { createInterface }, exec, { execFile, spawn }, findProcessOnPort(), freePort() (+7 more)

### Community 27 - "errorText"
Cohesion: 0.21
Nodes (12): AppSettings(), changeTerminal(), ApplicationEditor(), submit(), BackendServicePanel(), choose(), refresh(), submit() (+4 more)

### Community 28 - "Workspace"
Cohesion: 0.24
Nodes (4): {closure#1}(), {closure#2}(), WorkspacesController, Workspace

### Community 29 - "Workspaces/composer.json"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\Workspaces\\, Modules\\Workspaces\\Database\\Factories\\ (+2 more)

### Community 30 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, desktop, desktop:dev, dev, dist:mac, dist:win, lint (+3 more)

### Community 31 - "backend-service.test.cjs"
Cohesion: 0.20
Nodes (7): assert, { createServer }, fs, path, { spawnSync }, { test }, { tmpdir }

### Community 32 - "boetho-backend/composer.json"
Cohesion: 0.22
Nodes (8): description, keywords, license, minimum-stability, name, prefer-stable, $schema, type

### Community 33 - "require-dev"
Cohesion: 0.22
Nodes (9): require-dev, fakerphp/faker, laravel/boost, laravel/pail, laravel/pao, laravel/pint, mockery/mockery, nunomaduro/collision (+1 more)

### Community 34 - "workspace.tsx"
Cohesion: 0.20
Nodes (8): { createHmac, randomBytes, timingSafeEqual }, { createServer }, fs, hasFile(), inspectFolder(), path, { setTimeout: delay }, { tmpdir }

### Community 35 - "config"
Cohesion: 0.25
Nodes (8): pestphp/pest-plugin, php-http/discovery, wikimedia/composer-merge-plugin, config, allow-plugins, optimize-autoloader, preferred-install, sort-packages

### Community 36 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, dev, post-autoload-dump, post-root-package-install, post-update-cmd, pre-package-uninstall, setup, test

### Community 38 - "ManagedApplicationController.php"
Cohesion: 0.32
Nodes (6): {closure#1}(), {closure#2}(), {closure#3}(), ManagedApplicationController, {closure#3}(), ApplicationPorts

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
Cohesion: 0.20
Nodes (8): probe(), assert, { createServer }, fs, path, { setImmediate: tick, setTimeout: delay }, { test }, { tmpdir }

### Community 52 - "autoload-dev"
Cohesion: 0.67
Nodes (3): autoload-dev, psr-4, Tests\\

### Community 53 - "overrides"
Cohesion: 0.67
Nodes (3): overrides, minimatch@>=7 <11.0.8, tar

### Community 58 - "workspace-overview.tsx"
Cohesion: 0.27
Nodes (8): labels, ServiceChart(), serviceType(), serviceTypes, stateLabels, WorkspaceOverview(), Application, ProcessStatus

### Community 63 - "processes.test.cjs"
Cohesion: 0.22
Nodes (8): getLogs(), getStatus(), assert, { createServer }, { mkdtemp, rm, writeFile }, path, { test }, { tmpdir }

### Community 65 - "bootstrap/app.php"
Cohesion: 0.32
Nodes (3): {closure#1}(), {closure#2}(), {closure#3}()

### Community 73 - "workspaces.test.cjs"
Cohesion: 0.25
Nodes (6): assert, { createServer }, fs, path, { test }, { tmpdir }

### Community 75 - "makeWorkspaceLifecycle"
Cohesion: 0.40
Nodes (4): makeWorkspaceLifecycle(), removeService(), start(), stopService()

## Knowledge Gaps
- **34 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `electron` to `git-workflow.cjs`, `boetho-frontend/package.json`, `main.cjs`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `WorkspaceScreen()` (e.g. with `pickWorkspace()` and `refreshGit()`) actually correct?**
  _`WorkspaceScreen()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `git-workflow.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.09494949494949495 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `workspace.tsx` to `log-panel.tsx`, `EnvironmentEditor`, `model.ts`, `Button`, `boetho-frontend/package.json`, `devDependencies`, `git-workflow.tsx`, `workspace-overview.tsx`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `Illuminate\Database\Schema\Blueprint` be split into smaller, more focused modules?**
  _Cohesion score 0.10227272727272728 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Button` to `log-panel.tsx`, `EnvironmentEditor`, `model.ts`, `boetho-frontend/package.json`, `devDependencies`, `workspace.tsx`, `git-workflow.tsx`, `workspace-overview.tsx`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Should `main.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.05268065268065268 - nodes in this community are weakly interconnected._
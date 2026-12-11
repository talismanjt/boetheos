# Graph Report - repo  (2026-12-11)

## Corpus Check
- 108 files · ~53,823 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: .css 12, (none) 9, .xml 1)

## Summary
- 914 nodes · 1690 edges · 72 communities (43 shown, 29 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 59 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c6df2c78`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- workspace-view.ts
- Illuminate\Http\Request
- git-workflow.cjs
- processes.cjs
- Illuminate\Database\Schema\Blueprint
- log-panel.tsx
- main.cjs
- EnvironmentEditor
- boetho-backend/package.json
- workspaces.test.cjs
- model.ts
- build
- WorkspaceScreen
- compilerOptions
- workspace-files.cjs
- Button
- components.json
- compilerOptions
- env-files.cjs
- boetho-frontend/package.json
- devDependencies
- errorText
- Workspaces/app/Providers/RouteServiceProvider.php
- git-workflow.tsx
- eslint.config.js
- backend-service.test.cjs
- workspaces.cjs
- workspace.tsx
- documents.tsx
- Workspaces/composer.json
- scripts
- react
- boetho-backend/composer.json
- require-dev
- class-variance-authority
- config
- scripts
- vite
- electron-builder@^26.18.0
- AppServiceProvider
- require
- BoethoApiTest
- psr-4
- extra
- Nwidart\Modules\Support\ModuleServiceProvider
- electron
- DatabaseSeeder
- ExampleTest
- @fontsource/raleway@^5.3.0
- autoload-dev
- overrides
- tsconfig.json
- Controller.php
- @radix-ui/react-slot
- @types/react-dom@^19.3.0
- vite@^8.4.0
- react-dom
- terminal.cjs
- @vitejs/devtools-vite@^0.8.3
- @types/react@^19.3.0
- @vitejs/devtools-rolldown@^0.8.3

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
- `save()` --indirect_call--> `revision()`  [INFERRED]
  boetho-frontend/src/components/documents.tsx → boetho-frontend/electron/workspace-files.cjs
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/application-editor.tsx → boetho-frontend/src/model.ts
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/environment-editor.tsx → boetho-frontend/src/model.ts
- `WorkspaceScreen()` --indirect_call--> `savedLogLayout()`  [INFERRED]
  boetho-frontend/src/components/workspace.tsx → boetho-frontend/src/workspace-view.ts
- `boot()` --calls--> `probe()`  [EXTRACTED]
  boetho-frontend/electron/backend-service.cjs → boetho-frontend/electron/processes.cjs

## Import Cycles
- None detected.

## Communities (72 total, 29 thin omitted)

### Community 0 - "workspace-view.ts"
Cohesion: 0.20
Nodes (11): ApplicationEditor(), submit(), ApplicationFields, Workspace, commandPort(), commandWithPort(), LogLayout, logLayouts (+3 more)

### Community 1 - "Illuminate\Http\Request"
Cohesion: 0.06
Nodes (20): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#3}(), ManagedApplicationController, {closure#1}() (+12 more)

### Community 2 - "git-workflow.cjs"
Cohesion: 0.10
Nodes (39): actionArgs(), actionError(), active, belongsToRepository(), configuredRemote(), conflicts, { createHash }, exactRef() (+31 more)

### Community 3 - "processes.cjs"
Cohesion: 0.06
Nodes (45): activeStates, { createConnection }, { createInterface }, developerPath(), exec, { execFile, spawn }, fail(), makeRunner() (+37 more)

### Community 4 - "Illuminate\Database\Schema\Blueprint"
Cohesion: 0.10
Nodes (12): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#1}(), {closure#2}(), {closure#3}() (+4 more)

### Community 5 - "log-panel.tsx"
Cohesion: 0.33
Nodes (8): layouts, LiveStatus(), LogOutput(), read(), LogPanel(), sameEntries(), timeFormat, timeLabel()

### Community 6 - "main.cjs"
Cohesion: 0.08
Nodes (29): findBackendFolder(), { app, BrowserWindow, dialog, ipcMain, shell }, applicationWrites, assertDesktopPort(), backendService, backendSettings(), backendStartup, bundledBackend() (+21 more)

### Community 7 - "EnvironmentEditor"
Cohesion: 0.12
Nodes (20): assert, { test }, EnvironmentEditor(), addVariable(), applyExample(), edited(), submit(), updateVariable() (+12 more)

### Community 8 - "boetho-backend/package.json"
Cohesion: 0.12
Nodes (20): devDependencies, concurrently@^10.0.3, laravel-vite-plugin@^3.1, tailwindcss@^4.0.0, @tailwindcss/vite@^4.0.0, vite@^8.0.0, tailwindcss, @tailwindcss/vite (+12 more)

### Community 9 - "workspaces.test.cjs"
Cohesion: 0.11
Nodes (15): destination, entries, install, source, assert, fs, os, path (+7 more)

### Community 10 - "model.ts"
Cohesion: 0.20
Nodes (10): TerminalSettings, statusLabels, Addition, EnvironmentFile, View, BackendStatus, Desktop, EnvironmentFiles (+2 more)

### Community 11 - "build"
Cohesion: 0.10
Nodes (21): build, appId, artifactName, directories, extraResources, files, mac, productName (+13 more)

### Community 12 - "WorkspaceScreen"
Cohesion: 0.11
Nodes (17): ApplicationTable(), gitLabel(), GitWorkflow, WorkspaceScreen(), changeProcesses(), deleteWorkspace(), openPage(), openServiceGit() (+9 more)

### Community 13 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 14 - "workspace-files.cjs"
Cohesion: 0.13
Nodes (22): assert, fs, os, path, test, assertDocument(), { constants }, { createHash, randomUUID } (+14 more)

### Community 15 - "Button"
Cohesion: 0.22
Nodes (12): Modal(), Playbook(), Button(), buttonVariants, ServicePreview(), WorkspaceScanDialog(), cn(), PlaybookChapter (+4 more)

### Community 16 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 17 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 18 - "env-files.cjs"
Cohesion: 0.14
Nodes (23): changed(), { constants }, { createHash, randomUUID }, ensureRegular(), fs, isEnvName(), listEnvVariants(), path (+15 more)

### Community 19 - "boetho-frontend/package.json"
Cohesion: 0.12
Nodes (15): description, @fontsource/roboto@^5.3.0, tailwindcss@^4.3.5, @tailwindcss/vite@^4.3.5, typescript@~6.0.3, @vitejs/devtools@^0.8.3, tailwindcss, @tailwindcss/vite (+7 more)

### Community 20 - "devDependencies"
Cohesion: 0.12
Nodes (16): devDependencies, clsx@^2.1.1, @fontsource/jetbrains-mono@^5.3.0, lucide-react@^1.87.0, @radix-ui/react-dialog@^1.3.1, react@^19.3.1, react-markdown@^10.1.0, remark-gfm@^4.0.1 (+8 more)

### Community 21 - "errorText"
Cohesion: 0.23
Nodes (12): AppSettings(), save(), BackendServicePanel(), choose(), refresh(), refresh(), run(), submit() (+4 more)

### Community 23 - "git-workflow.tsx"
Cohesion: 0.15
Nodes (16): actionCopy, ChangeList(), CommitHistory(), Dialog, formatDate, GitActionModal(), GitWorkflow(), History (+8 more)

### Community 24 - "eslint.config.js"
Cohesion: 0.15
Nodes (12): eslint@^10.15.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8, globals@^17.14.0, typescript-eslint@^8.73.0, eslint, @eslint/js (+4 more)

### Community 25 - "backend-service.test.cjs"
Cohesion: 0.10
Nodes (27): createBackendService(), boot(), cleanup(), endpoint(), environment(), migrate(), origin(), start() (+19 more)

### Community 26 - "workspaces.cjs"
Cohesion: 0.22
Nodes (14): assignPorts(), { constants }, discover(), fs, inside(), nodeRole(), path, preferredManager() (+6 more)

### Community 27 - "workspace.tsx"
Cohesion: 0.13
Nodes (20): labels, ModuleHome(), ModuleIllustration(), moduleCards, ModuleId, Editor, moduleSections, ServiceChart() (+12 more)

### Community 28 - "documents.tsx"
Cohesion: 0.20
Nodes (11): Documents(), choose(), followLink(), save(), Mode, title(), FileTree(), WorkspaceArchitecture() (+3 more)

### Community 29 - "Workspaces/composer.json"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\Workspaces\\, Modules\\Workspaces\\Database\\Factories\\ (+2 more)

### Community 30 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, desktop, desktop:dev, dev, dist:mac, dist:win, lint (+3 more)

### Community 31 - "react"
Cohesion: 0.33
Nodes (4): version, App(), Brand(), react

### Community 32 - "boetho-backend/composer.json"
Cohesion: 0.22
Nodes (8): description, keywords, license, minimum-stability, name, prefer-stable, $schema, type

### Community 33 - "require-dev"
Cohesion: 0.22
Nodes (9): require-dev, fakerphp/faker, laravel/boost, laravel/pail, laravel/pao, laravel/pint, mockery/mockery, nunomaduro/collision (+1 more)

### Community 35 - "config"
Cohesion: 0.25
Nodes (8): pestphp/pest-plugin, php-http/discovery, wikimedia/composer-merge-plugin, config, allow-plugins, optimize-autoloader, preferred-install, sort-packages

### Community 36 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, dev, post-autoload-dump, post-root-package-install, post-update-cmd, pre-package-uninstall, setup, test

### Community 40 - "require"
Cohesion: 0.40
Nodes (5): require, laravel/framework, laravel/tinker, nwidart/laravel-modules, php

### Community 41 - "BoethoApiTest"
Cohesion: 0.09
Nodes (7): BoethoApiTest, ExampleTest, VerifiesDesktopConnection, WorkspaceCatalogMigrationTest, WorkspaceImportTest, WorkspaceSettingsTest, TestCase

### Community 42 - "psr-4"
Cohesion: 0.40
Nodes (5): autoload, psr-4, App\\, Database\\Factories\\, Database\\Seeders\\

### Community 43 - "extra"
Cohesion: 0.40
Nodes (5): extra, laravel, merge-plugin, dont-discover, include

### Community 46 - "electron"
Cohesion: 0.25
Nodes (4): desktop, { contextBridge, ipcRenderer }, electron@^45.6.0, electron

### Community 52 - "autoload-dev"
Cohesion: 0.67
Nodes (3): autoload-dev, psr-4, Tests\\

### Community 53 - "overrides"
Cohesion: 0.67
Nodes (3): overrides, minimatch@>=7 <11.0.8, tar

### Community 60 - "terminal.cjs"
Cohesion: 0.16
Nodes (10): createTerminalSettings(), get(), open(), { execFile }, execute, fs, path, { promisify } (+2 more)

## Knowledge Gaps
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `electron` to `boetho-frontend/package.json`, `main.cjs`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `WorkspaceScreen()` (e.g. with `pickWorkspace()` and `refreshGit()`) actually correct?**
  _`WorkspaceScreen()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `Illuminate\Http\Request` be split into smaller, more focused modules?**
  _Cohesion score 0.05719298245614035 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `workspace.tsx` to `log-panel.tsx`, `model.ts`, `Button`, `boetho-frontend/package.json`, `devDependencies`, `git-workflow.tsx`, `documents.tsx`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `git-workflow.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.10336817653890824 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `workspace-view.ts`, `log-panel.tsx`, `model.ts`, `Button`, `boetho-frontend/package.json`, `devDependencies`, `git-workflow.tsx`, `workspace.tsx`, `documents.tsx`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `processes.cjs` be split into smaller, more focused modules?**
  _Cohesion score 0.05519480519480519 - nodes in this community are weakly interconnected._
# Graph Report - Boetho  (2026-12-04)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 842 nodes · 1483 edges · 73 communities (45 shown, 28 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 40 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3bdbf237`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 45
- Community 46
- Community 47
- Community 49
- Community 50
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65

## God Nodes (most connected - your core abstractions)
1. `WorkspaceScreen()` - 38 edges
2. `errorText()` - 29 edges
3. `Button()` - 27 edges
4. `EnvironmentEditor()` - 19 edges
5. `compilerOptions` - 19 edges
6. `react` - 15 edges
7. `compilerOptions` - 15 edges
8. `User` - 13 edges
9. `Modal()` - 12 edges
10. `getGitSnapshot()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `WorkspaceScreen()` --indirect_call--> `savedLogLayout()`  [INFERRED]
  boetho-frontend/src/components/workspace.tsx → boetho-frontend/src/workspace-view.ts
- `signOut()` --calls--> `working()`  [EXTRACTED]
  boetho-frontend/src/components/workspace.tsx → boetho-frontend/src/workspace-view.ts
- `save()` --indirect_call--> `revision()`  [INFERRED]
  boetho-frontend/src/components/documents.tsx → boetho-frontend/electron/workspace-files.cjs
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/application-editor.tsx → boetho-frontend/src/model.ts
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/environment-editor.tsx → boetho-frontend/src/model.ts

## Import Cycles
- None detected.

## Communities (73 total, 28 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (16): {closure#1}(), {closure#2}(), {closure#3}(), {closure#4}(), {closure#1}(), IdentityAccessController, {closure#1}(), {closure#2}() (+8 more)

### Community 1 - "Community 1"
Cohesion: 0.08
Nodes (6): User, UserFactory, ManagedApplication, Workspace, ManagedApplicationFactory, WorkspaceFactory

### Community 2 - "Community 2"
Cohesion: 0.10
Nodes (36): desktop, actionArgs(), active, configuredRemote(), conflicts, { createHash }, exactRef(), exec (+28 more)

### Community 3 - "Community 3"
Cohesion: 0.09
Nodes (34): activeStates, { createConnection }, { createInterface }, developerPath(), exec, { execFile, spawn }, fail(), makeRunner() (+26 more)

### Community 4 - "Community 4"
Cohesion: 0.10
Nodes (11): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#1}(), {closure#2}(), {closure#3}() (+3 more)

### Community 5 - "Community 5"
Cohesion: 0.13
Nodes (26): ApplicationTable(), labels, layouts, LiveStatus(), LogOutput(), read(), LogPanel(), sameEntries() (+18 more)

### Community 6 - "Community 6"
Cohesion: 0.09
Nodes (22): { app, BrowserWindow, dialog, ipcMain, shell }, applicationWrites, backendService, backendStartup, { constants }, dataOverride, documentRoot(), endpoints (+14 more)

### Community 7 - "Community 7"
Cohesion: 0.13
Nodes (19): assert, { test }, EnvironmentEditor(), addVariable(), edited(), submit(), updateVariable(), closingQuote() (+11 more)

### Community 8 - "Community 8"
Cohesion: 0.11
Nodes (21): devDependencies, concurrently@^10.0.3, laravel-vite-plugin@^3.1, tailwindcss@^4.0.0, @tailwindcss/vite@^4.0.0, vite@^8.0.0, tailwindcss, @tailwindcss/vite (+13 more)

### Community 9 - "Community 9"
Cohesion: 0.11
Nodes (14): destination, entries, install, source, assert, fs, path, { test } (+6 more)

### Community 10 - "Community 10"
Cohesion: 0.13
Nodes (16): statusLabels, Addition, EnvironmentFile, View, GitActionRequest, GitBranch, GitCommit, GitSnapshot (+8 more)

### Community 11 - "Community 11"
Cohesion: 0.10
Nodes (21): build, appId, artifactName, directories, extraResources, files, mac, productName (+13 more)

### Community 12 - "Community 12"
Cohesion: 0.12
Nodes (10): gitLabel(), WorkspaceScreen(), changeProcesses(), pickWorkspace(), processAction(), refreshApplicationGit(), runAction(), selectWorkspace() (+2 more)

### Community 13 - "Community 13"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 14 - "Community 14"
Cohesion: 0.17
Nodes (17): assertDocument(), { constants }, { createHash, randomUUID }, decoder, excluded, fs, locate(), markdown() (+9 more)

### Community 15 - "Community 15"
Cohesion: 0.22
Nodes (12): ApplicationEditor(), submit(), Modal(), GitActionModal(), Button(), buttonVariants, FileTree(), WorkspaceArchitecture() (+4 more)

### Community 16 - "Community 16"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 17 - "Community 17"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 18 - "Community 18"
Cohesion: 0.22
Nodes (15): changed(), { constants }, { createHash, randomUUID }, ensureRegular(), fs, path, pendingWrites, projectDirectory() (+7 more)

### Community 19 - "Community 19"
Cohesion: 0.14
Nodes (12): description, electron-builder@^26.18.0, @fontsource/jetbrains-mono@^5.3.0, @vitejs/devtools-vite@^0.8.3, main, name, private, type (+4 more)

### Community 20 - "Community 20"
Cohesion: 0.13
Nodes (15): devDependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^1.87.0, @radix-ui/react-dialog@^1.3.1, react@^19.3.1, react-markdown@^10.1.0, tailwind-merge@^3.7.3 (+7 more)

### Community 21 - "Community 21"
Cohesion: 0.28
Nodes (9): App(), AuthScreen(), submit(), BackendServicePanel(), choose(), refresh(), Brand(), errorText() (+1 more)

### Community 23 - "Community 23"
Cohesion: 0.20
Nodes (13): actionCopy, ChangeList(), CommitHistory(), Dialog, formatDate, GitWorkflow(), History, GitAction (+5 more)

### Community 24 - "Community 24"
Cohesion: 0.15
Nodes (12): eslint@^10.15.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8, globals@^17.14.0, typescript-eslint@^8.73.0, eslint, @eslint/js (+4 more)

### Community 25 - "Community 25"
Cohesion: 0.36
Nodes (12): createBackendService(), boot(), cleanup(), endpoint(), origin(), start(), status(), stop() (+4 more)

### Community 26 - "Community 26"
Cohesion: 0.29
Nodes (11): discover(), fs, nodeRole(), nonDuplicatePorts(), path, preferredManager(), projectName(), readManifest() (+3 more)

### Community 27 - "Community 27"
Cohesion: 0.20
Nodes (10): Documents(), choose(), followLink(), save(), Mode, Selected, title(), Documents (+2 more)

### Community 28 - "Community 28"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\IdentityAccess\\, Modules\\IdentityAccess\\Database\\Factories\\ (+2 more)

### Community 29 - "Community 29"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\Workspaces\\, Modules\\Workspaces\\Database\\Factories\\ (+2 more)

### Community 30 - "Community 30"
Cohesion: 0.18
Nodes (11): scripts, build, desktop, desktop:dev, dev, dist:mac, dist:win, lint (+3 more)

### Community 31 - "Community 31"
Cohesion: 0.20
Nodes (7): assert, { createServer }, fs, path, { spawnSync }, { test }, { tmpdir }

### Community 32 - "Community 32"
Cohesion: 0.22
Nodes (8): description, keywords, license, minimum-stability, name, prefer-stable, $schema, type

### Community 33 - "Community 33"
Cohesion: 0.22
Nodes (9): require-dev, fakerphp/faker, laravel/boost, laravel/pail, laravel/pao, laravel/pint, mockery/mockery, nunomaduro/collision (+1 more)

### Community 34 - "Community 34"
Cohesion: 0.22
Nodes (6): { createHmac, randomBytes, timingSafeEqual }, { createServer }, fs, path, { setTimeout: delay }, { tmpdir }

### Community 35 - "Community 35"
Cohesion: 0.25
Nodes (8): pestphp/pest-plugin, php-http/discovery, wikimedia/composer-merge-plugin, config, allow-plugins, optimize-autoloader, preferred-install, sort-packages

### Community 36 - "Community 36"
Cohesion: 0.25
Nodes (8): scripts, dev, post-autoload-dump, post-root-package-install, post-update-cmd, pre-package-uninstall, setup, test

### Community 37 - "Community 37"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@^4.3.5, vite@^8.4.0, @vitejs/plugin-react@^6.3.0, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 38 - "Community 38"
Cohesion: 0.29
Nodes (5): assert, fs, os, path, test

### Community 40 - "Community 40"
Cohesion: 0.33
Nodes (6): require, laravel/framework, laravel/sanctum, laravel/tinker, nwidart/laravel-modules, php

### Community 42 - "Community 42"
Cohesion: 0.40
Nodes (5): autoload, psr-4, App\\, Database\\Factories\\, Database\\Seeders\\

### Community 43 - "Community 43"
Cohesion: 0.40
Nodes (5): extra, laravel, merge-plugin, dont-discover, include

### Community 46 - "Community 46"
Cohesion: 0.40
Nodes (3): { contextBridge, ipcRenderer }, electron@^45.6.0, electron

### Community 50 - "Community 50"
Cohesion: 0.67
Nodes (4): findBackendFolder(), backendSettings(), bundledBackend(), initializeBackend()

### Community 52 - "Community 52"
Cohesion: 0.67
Nodes (3): autoload-dev, psr-4, Tests\\

### Community 53 - "Community 53"
Cohesion: 0.67
Nodes (3): overrides, minimatch@>=7 <11.0.8, tar

## Knowledge Gaps
- **28 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `Community 46` to `Community 2`, `Community 19`, `Community 6`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `WorkspaceScreen()` (e.g. with `onKey()` and `onPointer()`) actually correct?**
  _`WorkspaceScreen()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.06247086247086247 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Community 15` to `Community 5`, `Community 10`, `Community 19`, `Community 20`, `Community 21`, `Community 23`, `Community 27`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.08130081300813008 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Community 5` to `Community 10`, `Community 15`, `Community 19`, `Community 20`, `Community 21`, `Community 23`, `Community 27`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.10384615384615385 - nodes in this community are weakly interconnected._
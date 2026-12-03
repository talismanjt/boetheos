# Graph Report - Boetho  (2026-12-03)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 650 nodes · 1029 edges · 59 communities (30 shown, 29 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 28 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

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
- Community 31
- Community 32
- Community 34
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51

## God Nodes (most connected - your core abstractions)
1. `WorkspaceScreen()` - 26 edges
2. `errorText()` - 20 edges
3. `compilerOptions` - 19 edges
4. `Button()` - 15 edges
5. `compilerOptions` - 15 edges
6. `User` - 14 edges
7. `Workspace` - 12 edges
8. `EnvironmentEditor()` - 12 edges
9. `react` - 12 edges
10. `createBackendService()` - 11 edges

## Surprising Connections (you probably didn't know these)
- `setup()` --calls--> `createBackendService()`  [EXTRACTED]
  boetho-frontend/electron/tests/backend-service.test.cjs → boetho-frontend/electron/backend-service.cjs
- `tailwindcss@^4.3.5` --declares--> `tailwindcss`  [EXTRACTED]
  boetho-frontend/package.json → boetho-backend/package.json
- `@tailwindcss/vite@^4.3.5` --declares--> `@tailwindcss/vite`  [EXTRACTED]
  boetho-frontend/package.json → boetho-backend/package.json
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/application-editor.tsx → boetho-frontend/src/model.ts
- `submit()` --calls--> `errorText()`  [EXTRACTED]
  boetho-frontend/src/components/auth.tsx → boetho-frontend/src/model.ts

## Import Cycles
- None detected.

## Communities (59 total, 29 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.06
Nodes (57): version, App(), ApplicationEditor(), submit(), AuthScreen(), submit(), Action, BackendServicePanel() (+49 more)

### Community 1 - "Community 1"
Cohesion: 0.06
Nodes (9): User, UserFactory, ManagedApplication, Workspace, ManagedApplicationFactory, WorkspaceFactory, BoethoApiTest, ExampleTest (+1 more)

### Community 2 - "Community 2"
Cohesion: 0.05
Nodes (38): desktop, changed(), { constants }, { createHash, randomUUID }, ensureRegular(), fs, path, pendingWrites (+30 more)

### Community 3 - "Community 3"
Cohesion: 0.09
Nodes (11): {closure#1}(), {closure#2}(), {closure#3}(), {closure#4}(), {closure#1}(), IdentityAccessController, {closure#1}(), ManagedApplicationController (+3 more)

### Community 4 - "Community 4"
Cohesion: 0.10
Nodes (11): {closure#1}(), {closure#2}(), {closure#3}(), {closure#1}(), {closure#2}(), {closure#1}(), {closure#2}(), {closure#3}() (+3 more)

### Community 5 - "Community 5"
Cohesion: 0.11
Nodes (22): devDependencies, concurrently@^10.0.3, laravel-vite-plugin@^3.1, tailwindcss@^4.0.0, @tailwindcss/vite@^4.0.0, vite@^8.0.0, tailwindcss, @tailwindcss/vite (+14 more)

### Community 6 - "Community 6"
Cohesion: 0.14
Nodes (19): activeStates, { createConnection }, { createInterface }, developerPath(), exec, { execFile, spawn }, fail(), start() (+11 more)

### Community 7 - "Community 7"
Cohesion: 0.10
Nodes (20): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+12 more)

### Community 8 - "Community 8"
Cohesion: 0.10
Nodes (20): build, appId, artifactName, directories, files, mac, productName, toolsets (+12 more)

### Community 9 - "Community 9"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 10 - "Community 10"
Cohesion: 0.13
Nodes (11): assert, fs, path, setup(), { test }, { tmpdir }, assert, fs (+3 more)

### Community 11 - "Community 11"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 13 - "Community 13"
Cohesion: 0.19
Nodes (11): makeRunner(), getLogs(), getStatus(), stop(), stopAll(), assert, { createServer }, { mkdtemp, rm, writeFile } (+3 more)

### Community 14 - "Community 14"
Cohesion: 0.15
Nodes (12): eslint@^10.15.0, @eslint/js@^10.0.1, eslint-plugin-react-hooks@^7.1.1, eslint-plugin-react-refresh@^0.5.8, globals@^17.14.0, typescript-eslint@^8.73.0, eslint, @eslint/js (+4 more)

### Community 15 - "Community 15"
Cohesion: 0.17
Nodes (11): description, @fontsource/jetbrains-mono@^5.3.0, typescript@~6.0.3, vite@^8.4.0, vite, main, name, private (+3 more)

### Community 16 - "Community 16"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\IdentityAccess\\, Modules\\IdentityAccess\\Database\\Factories\\ (+2 more)

### Community 17 - "Community 17"
Cohesion: 0.18
Nodes (10): autoload, autoload-dev, psr-4, psr-4, description, name, Modules\\Workspaces\\, Modules\\Workspaces\\Database\\Factories\\ (+2 more)

### Community 18 - "Community 18"
Cohesion: 0.18
Nodes (11): devDependencies, clsx@^2.1.1, @fontsource/roboto@^5.3.0, lucide-react@^1.87.0, @radix-ui/react-dialog@^1.3.1, react@^19.3.1, @vitejs/devtools-rolldown@^0.8.3, clsx (+3 more)

### Community 19 - "Community 19"
Cohesion: 0.36
Nodes (9): createBackendService(), check(), checkReachability(), runSerially(), start(), status(), stop(), isBoethoAuthResponse() (+1 more)

### Community 20 - "Community 20"
Cohesion: 0.20
Nodes (10): scripts, build, desktop, desktop:dev, dev, dist:mac, dist:win, lint (+2 more)

### Community 21 - "Community 21"
Cohesion: 0.22
Nodes (8): description, keywords, license, minimum-stability, name, prefer-stable, $schema, type

### Community 22 - "Community 22"
Cohesion: 0.22
Nodes (9): require-dev, fakerphp/faker, laravel/boost, laravel/pail, laravel/pao, laravel/pint, mockery/mockery, nunomaduro/collision (+1 more)

### Community 23 - "Community 23"
Cohesion: 0.25
Nodes (8): pestphp/pest-plugin, php-http/discovery, wikimedia/composer-merge-plugin, config, allow-plugins, optimize-autoloader, preferred-install, sort-packages

### Community 24 - "Community 24"
Cohesion: 0.25
Nodes (8): scripts, dev, post-autoload-dump, post-root-package-install, post-update-cmd, pre-package-uninstall, setup, test

### Community 25 - "Community 25"
Cohesion: 0.29
Nodes (5): active, fs, hasFile(), inspectFolder(), path

### Community 27 - "Community 27"
Cohesion: 0.33
Nodes (6): require, laravel/framework, laravel/sanctum, laravel/tinker, nwidart/laravel-modules, php

### Community 28 - "Community 28"
Cohesion: 0.40
Nodes (5): autoload, psr-4, App\\, Database\\Factories\\, Database\\Seeders\\

### Community 29 - "Community 29"
Cohesion: 0.40
Nodes (5): extra, laravel, merge-plugin, dont-discover, include

### Community 36 - "Community 36"
Cohesion: 0.67
Nodes (3): autoload-dev, psr-4, Tests\\

### Community 37 - "Community 37"
Cohesion: 0.67
Nodes (3): overrides, minimatch@>=7 <11.0.8, tar

## Knowledge Gaps
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `Community 2` to `Community 15`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `WorkspaceScreen()` (e.g. with `pickWorkspace()` and `refreshGit()`) actually correct?**
  _`WorkspaceScreen()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05910364145658263 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Community 0` to `Community 18`, `Community 15`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.05909090909090909 - nodes in this community are weakly interconnected._
- **Why does `build` connect `Community 8` to `Community 15`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.052597402597402594 - nodes in this community are weakly interconnected._
# Boetheos UI refresh

## 0.10.0 workbench

Home now shows service health and quick actions. All modules are available through Sidebar or Island, selected in Appearance. Both layouts keep the header and dock available as you scroll. See the [design guide](../DESIGN.md) and [packaged screenshots](evidence/workbench/README.md).

## 0.9.0 history

## Goal

Make Boetheos easier to scan and more polished without changing service, Git, or environment behavior as a side effect of visual work. Start with Overview and Services, then roll the validated system through the remaining modules.

## Design contract

- Keep service name, process state, and configured port close together wherever services are summarized.
- Label configured ports as configuration, not proof that a server is reachable. Keep runtime state separately visible.
- Use the existing Lucide icon set consistently: small, familiar icons with text labels; color must not be the only state cue.
- Reduce competing dashboard elements. Make key health counts primary and charts secondary.
- Use short transitions only when they explain a change. Do not animate the whole dashboard on the frequent process-status refresh.
- Respect `prefers-reduced-motion`; preserve keyboard focus, semantic headings, and accessible names.
- At narrow widths, retain service name, state, and port before secondary controls.
- Keep interaction and data behavior unchanged unless a separate feature explicitly calls for behavior changes.

## Rollout

### Pilot: Home, Overview, and Services

- Home foregrounds the active workspace, service state, and common actions before secondary tools.
- Overview shows a concise health signal and accurately counts configured ports; service identity, process state, and port stay together.
- Service rows keep frequent actions visible and disclose lower-frequency actions in an inline expandable row so horizontal table scrolling cannot clip a floating menu.
- The navigation and picker retain workspace identity, expose the path, and use a deliberately scrollable section strip at narrow widths.

### Phase 3: Incremental rollout

The remaining UI areas have been updated in focused slices:

- Workspace navigation and picker: visible path, narrow horizontal navigation, and a branded unsaved-document confirmation instead of a native confirm.
- Git Workflow: branch switching uses a real disabled state when the working tree or repository state prevents switching.
- Documents: clearer library selection and a branded discard confirmation when switching documents, reloading, or leaving with unsaved Markdown.
- Architecture: clearer service relationships, port badges, and compact folder-tree treatment.
- Settings and dialogs: app and workspace settings remain separate; shared dialog interactions use explicit cancel/continue labels.

Evidence screenshots for Home, Overview, Services, Git, Documents, Architecture, settings, database suggestions, and destructive/unsaved-change dialogs are in [`evidence/release-0.9.0`](evidence/release-0.9.0/README.md). They were captured from the actual frontend in a local Vite review harness with representative mock data at 1440×1000 and 390×844; they are not screenshots of a packaged Electron app.

Accessibility checks included a Chromium accessibility-tree review of page headings, landmarks, controls, names, and disclosure state; keyboard activation of the skip link and service-action disclosure; and narrow-width overflow checks. These checks do not establish WCAG conformance. Screen-reader testing and a full cross-state manual/automated audit remain open.

### Phase 4: Real database templates

Laravel projects are identified only when a regular `artisan` file and a valid `composer.json` requiring `laravel/framework` are present. The editor offers reviewed SQLite, PostgreSQL, and MySQL environment-variable suggestions. A user previews them, explicitly resolves existing-key conflicts, and applies the result to an unsaved editor draft. Only the existing **Save** action writes the environment file.

The presets do not collect passwords, overwrite conflicting values silently, install drivers, create a database or SQLite file, run migrations, validate credentials, or test a connection. `.env.example` suggestions can be previewed but not applied. Other frameworks are not yet supported.

## Finish gate

- Configured, absent, and conflicting ports are distinguishable and accurate.
- Desktop and narrow layouts preserve service name, state, and port readability.
- Loading, empty, running, stopped, failed, and conflict states remain understandable.
- Keyboard navigation and visible focus remain intact; status is not communicated by color alone.
- Reduced-motion preferences suppress nonessential transitions.
- Process polling causes no repeated animation or visible flicker.
- Build, lint, and desktop tests pass. Visual screenshots use a local preview fixture; native Electron, screen-reader, and full manual app smoke testing are still unverified.

## Scope corrections

- Environment-file variants such as `.env` and `.env.local` are file editing, not persisted environment profiles or profile switching.
- A database label selector alone does not configure or test SQLite, PostgreSQL, or MySQL. Do not describe database templates as supported until templates produce reviewable project settings and their behavior is tested.

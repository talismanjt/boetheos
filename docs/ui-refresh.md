# Boetheos UI refresh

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

### Pilot: Overview and Services

- Show each configured service port on Overview, including the service name and process state.
- Keep the aggregate configured-port count accurate for null or malformed values.
- Tune metric density, icon alignment, spacing, and responsive wrapping without changing navigation or process actions.
- Use restrained entrance motion for newly shown port rows; suppress it for reduced-motion preferences.

### Remaining modules

Apply the same tokens and interaction rules to workspace navigation, Git, Documents, Architecture, settings, and dialogs in small reviewable slices. Avoid a single all-at-once rewrite.

## Finish gate

- Configured, absent, and conflicting ports are distinguishable and accurate.
- Desktop and narrow layouts preserve service name, state, and port readability.
- Loading, empty, running, stopped, failed, and conflict states remain understandable.
- Keyboard navigation and visible focus remain intact; status is not communicated by color alone.
- Reduced-motion preferences suppress nonessential transitions.
- Process polling causes no repeated animation or visible flicker.
- Build, lint, desktop tests, and a manual app smoke test are recorded honestly.

## Scope corrections

- Environment-file variants such as `.env` and `.env.local` are file editing, not persisted environment profiles or profile switching.
- A database label selector alone does not configure or test SQLite, PostgreSQL, or MySQL. Do not describe database templates as supported until templates produce reviewable project settings and their behavior is tested.

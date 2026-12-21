# Boetheos 0.9.0 UI evidence

Captured from the current frontend in a local Vite review harness using representative mock workspace, service, Git, and document data. These are UI screenshots, not captures of the packaged Electron application or a live project.

Desktop viewport: **1440 × 1000**. Narrow screenshot viewport: **390 × 1000**. Responsive overflow was also checked at **390 × 844**.

| Slice / state | Desktop | Narrow |
| --- | --- | --- |
| Home | [Home](home-desktop.png) | [Home](home-narrow.png) |
| Overview | [Overview](overview-desktop.png) | [Overview](overview-narrow.png) |
| Services | [Service list](services-desktop.png) · [Actions expanded](services-actions-desktop.png) | [Service list](services-narrow.png) · [Actions expanded](services-actions-narrow.png) |
| Git Workflow | [Git](git-desktop.png) | [Git](git-narrow.png) |
| Documents | [Documents](documents-desktop.png) | [Documents](documents-narrow.png) |
| Architecture | [Architecture](architecture-desktop.png) | [Architecture](architecture-narrow.png) |
| App settings | [Settings](app-settings-desktop.png) | [Settings](app-settings-narrow.png) |
| Workspace settings | [Settings](workspace-settings-desktop.png) · [Delete confirmation](workspace-delete-desktop.png) | [Settings](workspace-settings-narrow.png) · [Delete confirmation](workspace-delete-narrow.png) |
| Laravel DB suggestions | [Preview](database-suggestions-desktop.png) | [Preview](database-suggestions-narrow.png) |
| Unsaved Markdown navigation | [Confirmation](unsaved-navigation-desktop.png) | [Confirmation](unsaved-navigation-narrow.png) |

## Accessibility checks recorded

- Chromium accessibility snapshots exposed the Home and module headings, workspace-controls group, named module navigation, labeled controls, service table region, and expanded state and action names for the service disclosure.
- Keyboard smoke check: the skip link received focus and Enter moved focus to main content; Enter on a focused **More actions** control expanded the row and exposed the five named actions.
- At 390 px, all captured pages had no document-level horizontal overflow after the service-toolbar wrapping fix. The service table remains intentionally horizontally scrollable within its labeled table region.
- Build, lint, and the desktop test suite pass. These checks do **not** establish WCAG conformance; screen-reader testing and a complete manual/automated audit remain outstanding.

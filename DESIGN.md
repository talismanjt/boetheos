# Boetheos desktop design

The existing React components and `boetho-frontend/src/index.css` define the visual language. Use the local shadcn Button, Radix dialogs, compact Lucide icons and 8px action spacing.

- **Navigation:** Sidebar uses a 218px left column and collapses to an icon rail at 900px. Island floats above the page in its own row. Use the same labeled buttons and selected state for both. Keep the workspace picker, Find action, Terminal and utility controls in one header.
- **Home:** show the workspace path, setup controls, service health and shortcuts. Keep ports beside the relevant services. Service names open logs. Secondary navigation belongs directly below each module heading.
- **Service recovery:** pair short status labels with wrapping guidance beneath the affected row. Keep the selection tint across the row and its details. Name the affected service in accessible action labels. **View logs** on a duplicate opens the active service. Reserve **Free port** for an external listener and default its confirmation to Cancel.
- **Port review:** distinguish a suggested port from a declared one, preview the command and put keyboard focus on the expected port when reviewing a saved service. Keep transient runtime ports separate from configured port counts.
- **Workspace setup:** keep the folder and command visible beside each port choice. Label unavailable ports with the reason. Save the catalog before showing environment proposals. Group files by project, hide existing values, and keep per-file results visible through review. Give starting services and finishing without starting separate actions.
- **Branch changes:** show the checkout, active services and linked pages before confirmation. Keep the browser address stable, clear stale frames and announce progress in the header. Leave direct open accessible when embedding fails. Keep service recovery and log actions beside the affected name.

- **Hierarchy:** Raleway for headings, Roboto for controls and copy, JetBrains Mono for paths, data and commands. Keep the active workspace and action target visible.
- **Color:** dark background `#09090b`, card `#18181b`, light background `#fafafa`, light card `#fff`, primary `#7c3aed`. Use semantic tokens for state and focus. The terminal stays dark `#0c0c0e` in both themes.
- **Workbench:** reserve the full content area for Databases. Give the grid, object tree and inspector separate scroll areas. Use sticky headers, textual read-only status, keyboard resizing and visible focus. Service output uses the term “stream.”
- **Responsive checks:** 1200×820 desktop, 640×540 minimum and a 390px stress case. At narrow widths collapse the tree, stack the inspector and keep terminal maximize available. Respect reduced motion. Verify F6, arrows, Enter, Escape, palette focus and screen-reader announcements before claiming accessibility.

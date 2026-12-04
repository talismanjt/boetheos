# Boetheos Desktop

Electron runs workspace commands and local file actions. React, TypeScript, and shadcn/ui render the dashboard.

## Develop locally

Prepare Laravel and PostgreSQL using the [installation guide](../docs/install.md). Then run these commands from this folder.

```sh
npm ci
npm run desktop:dev
```

| Command | Purpose |
| --- | --- |
| `npm run desktop` | Build and open the production renderer |
| `npm run lint` | Check the desktop and renderer source |
| `npm run test:desktop` | Check service lifecycle, discovery, environment, Markdown, and Git |
| `npm run dist:mac` | Build the Apple Silicon disk image |
| `npm run dist:win` | Build the Windows x64 installer |

The version in [package.json](package.json) appears beside the **Beta** label and names the generated release folder. See [release notes](../docs/releases.md) for downloads and version history, and [architecture](../docs/architecture.md) for the renderer and desktop boundaries.

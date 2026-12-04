# Boetheos workspace guide

Use one workspace to start your frontend, API, and workers, follow their logs, and work with the repository. Select a folder on your computer to begin.

| I want to… | Open |
| --- | --- |
| Start or stop the whole workspace | **Overview → Start Setup / Stop Setup** |
| Start or stop only some services | **Applications → select rows → Start selected or Stop selected** |
| Edit a service’s environment | **Applications → row actions → Edit .env** |
| Watch several services at the same time | **Logs → Terminal layout → 4 terminals or 6 terminals** |
| Inspect folders and services | **Architecture** |
| Read or update a README | **Documents → Workspace Markdown** |
| Manage branches and inspect history | **Git Workflow** |

## Start your workspace

Choose **Select Folder** and point it at your project root. Boetheos recognizes common frontend scripts and Laravel projects, including typical `frontend` and `backend` subfolders. Laravel Reverb and a queue worker appear as additional suggestions when detected. Review each suggested name, command, directory, and port before adding it. Install each project's own dependencies before its first run.

Use **Start Setup** to start the configured services. While a service is starting or running, the workspace button changes to **Stop Setup**. Start a missing service from its row or use a batch selection. A queue worker can leave the port field blank. Each configured network service needs its own port, and the startup command must use that same port. If another application already owns the port, choose a different one or stop that listener through its own app.

## Edit environment files

Open **Edit .env** on a row. **Form** is the default view. Use the **Environment file** picker to review and edit files such as `.env.example`, `.env.local`, and `.env.development.local` in the selected project folder. Values are hidden in **Form** until you choose **Show values**. Use **Text editor** for multiline values or custom formatting. Use **Save** to write changes to the selected file only. If the file changed elsewhere, reload it before saving. Restart any service that reads its configuration only at startup.

## Inspect the running system

**Overview** includes a compact folder preview and logs. **Architecture** displays configured services beside the expanded folder tree. In **Logs**, choose from one, two, four, or six terminals, page through the configured services, and scroll up to pause following the latest output.

## Edit Markdown

The **Documents** library includes product guides and visible `.md` and `.markdown` files from the workspace scan. **Read**, **Edit**, and **Split** modes share the same document. Workspace saves update the existing Markdown file on disk. Product guide edits are stored in a local copy for this version of Boetheos. Markdown HTML, remote images, and external navigation are inactive in the desktop preview.

## Work with Git

Choose a repository in **Git Workflow**. The graph shows commit ancestry, dates, authors, and refs. The feature name and slug come from the current branch. Review the worktree status and branch before performing an action. Use Fetch in Git Workflow to refresh remote refs. Compare upstream in the Overview and Applications table uses the last fetched refs. Pull only advances the branch when it can fast-forward. Rebase is explicit and shows recovery actions if conflicts arise. Opt in to include untracked files in a new stash. Apply a stash to retain its entry until you have verified the result.

Continue with the [installation guide](install.md), [architecture notes](architecture.md), or the [enterprise sprint record](enterprise-sprint.md).

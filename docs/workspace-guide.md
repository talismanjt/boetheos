# Boetheos workspace guide

Use one workspace to start your frontend, API, and workers, follow their logs, and work with the repository. Select a folder on your computer to begin. Open the book icon in the toolbar for the **Boetheos Playbook**, including first-launch setup and troubleshooting.

| I want to… | Open |
| --- | --- |
| Start or stop the whole workspace | **Overview → Start Setup / Stop Setup** |
| Start or stop only some services | **Services → select rows → Start selected or Stop selected** |
| Edit a service’s environment | **Services → row actions → Edit .env** |
| Watch several services at the same time | **Logs → Stream layout → 4 streams or 6 streams** |
| Run a filtered test | **Find action → Run in → php artisan test → Arguments** |
| Browse local project tables | **Databases → Review project settings** or **Add local connection** |
| Inspect folders and services | **Architecture** |
| Read or update a README | **Documents** |
| Manage workspace branches and inspect history | **Git Workflow → Workspace folder** |
| Switch the branch for a service | **Services → Switch branch** on the service row |
| Save or restore uncommitted Git changes | **Git Workflow → Stashes** |
| Choose a terminal app | **App settings → Choose terminal app** |
| Rename or delete a workspace | **Workspace settings** beside the selector |

## Choose how to navigate

Open **App settings → Appearance → Navigation**. **Sidebar** is the default. It keeps modules on the left and collapses to icons in narrow windows. **Island** places a floating strip above the current page, giving tables and editors the full width. Hover over a compact icon for its label. Use Tab and Enter to navigate with the keyboard.

Changing the layout takes effect immediately. The app remembers it on this device independently of the theme. **Back** in App settings returns to the previous module. Select a service on Home to jump to its logs. The folder-plus button next to the workspace picker adds another project.

## Start your workspace

Choose **Add workspace** and point it at your project root. Boetheos recognizes common frontend scripts and Laravel projects, including typical `frontend` and `backend` subfolders. Laravel Reverb and a queue worker appear as additional suggestions when detected. Review each suggested name, command, directory, and port before adding it. Install each project's own dependencies before its first run.

1. In **Services & ports**, choose **Review ports** to check nearby ports or type a candidate. Saved services reserve their ports even while stopped. Refresh if a listener changes. For a fixed port, edit the project script and rescan or skip that service. Generated Vite commands use strict binding.
2. **Add workspace & continue** saves the selection. Cancelling before this step leaves the catalog unchanged. Choose the site, then review Environment by folder. For ignored, untracked development files, select local URL and port changes and save each file individually. Creating `.env` copies example keys with unchecked values blank. Verify keys, database settings and any overriding files separately. Saved files stay on disk if you finish later.
3. **Review setup** lists the commands, ports and file results. Select only HTTP dependencies the site needs. Choose **Start & open live page** or **Finish without starting**. **Services → Resume setup** reviews the saved workspace again.

Use **Start Setup** to start the configured services. While a service is starting or running, the workspace button changes to **Stop Setup**. Start a missing service from its row or use a batch selection. A queue worker can leave the port field blank. Each configured network service needs its own port, and the startup command must use that same port. If another application already owns the port, choose a different one or stop that listener through its own app.

For a simple Next.js development script, the scan keeps a declared port or suggests `3000`. Check the command before adding it. For example, a script containing `next dev --turbopack` can run as `pnpm run dev --port 3000` or `npm run dev -- --port 3000`. If the script already declares a port, keep the expected port in sync with the script. A busy suggestion stays at the original port so you can review local login and API addresses before changing it.

**Services → Scan folder** shows saved Next.js servers, including ones in overlapping workspaces. For an older entry with no port, stop it and choose **Review saved service** in its workspace. Check the proposed command, choose **Use port**, then **Save application**. To choose a different port, edit the expected port and check the resulting command. If the port comes from `package.json`, change it there first. Cancelling keeps the existing entry.

If several older entries for one project have no port, use **More actions → Edit service** on the one you want to configure. The other entries stay saved. A rescan shows the configured service and its port. **Start Setup** tries that service first when the entries share a folder.

## Run Laravel migrations

Open **Workspace settings → Laravel migrations**. Find the saved Laravel HTTP server by name and folder. Choose either or both switches, then confirm the database. Both switches default to off. Saving a choice leaves the database alone.

- **Before service starts** runs `php artisan migrate --no-interaction` when you start the server individually, in a selection or through setup.
- **After a Git branch switch** runs it before Boetheos restarts a previously active server on a verified checkout. Check the backend names in the switch dialog. Pull, a failed switch and a switch with the server stopped leave migrations alone.

Use only trusted projects and branches with disposable data. The project must have the generated `php artisan serve` command, an untracked Git-ignored `.env`, an explicit `APP_ENV=local` or `development`, and uncached, literal database settings. Specify an existing SQLite file inside the project or confirm a MySQL or PostgreSQL development database at `127.0.0.1` or `::1`. Check for tunnels first. A local address can forward to a remote database, and project PHP can use other connections.

Start the server, queue and Reverb together to share a single migration. Stop independently running workers and Reverb first. Starting a worker alone never triggers a migration. If the database or configuration changes, review the target again in Workspace settings.

**If a migration fails or you stop it**, inspect the database for partial changes before retrying the backend, then start any paused workers. Boetheos waits up to two minutes and hides raw Artisan output. It keeps the checked-out branch. Switching back does not reverse database changes.

## Recover a service

Start with the affected row on **Home** or **Services**. You can start that service again from its row while its siblings keep running.

| Status | What to do |
| --- | --- |
| **Tool missing** | Check that the named tool is installed and available to your shell. Choose **Retry** on Home. On macOS, a retry can pick up a corrected shell PATH without reopening Boetheos. |
| **Duplicate** | Choose **View logs** to see the active Next.js server, even in a different workspace. Stop it before starting another entry for that folder. Existing rows stay saved. |
| **Reserved** | Another Boetheos service or the desktop app needs this port. Review the owner or choose a different port. |
| **Port in use** | Check the listener and preferably stop it in its own app. **Free port** in Services asks before stopping an identified process. Cancel if you don’t recognize it. |
| **Check port** | Stop and edit the service so the command and expected port agree. |
| **Still starting** | After 30 seconds the app shows which port it is waiting for. Check the logs. Monitoring continues, so a slow server can recover on its own. |
| **Exited early** | The process ended before its port opened. Review its logs, correct the startup problem and try again. |

For a network service, **Running** means a local TCP listener was detected. Check the actual page or API endpoint separately. For a worker without a port it means the process stayed alive. Older recognized Next.js entries use the declared port or `3000` for that run without changing the catalog.

Boetheos guards simple `next dev` commands and recognized package scripts by their real project folder. Complex wrappers, separately started terminals, `next start` previews and parallel workers remain independent. Check those manually if a project reports a lock. Boetheos leaves project lock files alone.

## Edit environment files

Open **Edit .env** on a row. **Form** is the default view. Use the **Environment file** picker to review and edit files such as `.env.example`, `.env.local`, and `.env.development.local` in the selected project folder. Values are hidden in **Form** until you choose **Show values**. Use **Text editor** for multiline values or custom formatting. Use **Save** to write changes to the selected file only. If the file changed elsewhere, reload it before saving. Restart any service that reads its configuration only at startup.

## Inspect the running system

**Overview** summarizes service health and configured ports. **Architecture** displays configured services beside the expanded folder tree. In **Logs**, choose one, two, four or six read-only streams. Scroll up to pause following output. Pick a CLI editor in **App settings**, then click a linked file and line to open it.

## Open a service in a terminal

**Open terminal** on a service row starts an interactive shell in that folder. Use **Ctrl + `** to hide or reopen the dock and **F6** to move to its controls. Resize with the divider or its arrow keys. Stop Setup leaves shells running. Shells have your OS permissions and may write command history. Review multiline pastes carefully.

On macOS **Attach tmux** creates or joins a named session. The displayed `tmux attach` command opens the same session from another terminal. Existing sessions keep their own working directory. Detach leaves the session available. To launch a separate app instead, select **External terminal** in a service’s additional actions. Set the app under **App settings → Choose terminal app**.

## Inspect a failed job

1. Open **Databases**. Choose a local connection or review a service’s saved environment file. Check the endpoint before **Test connection**. A local port can forward to production. Use a limited account. SQLite requires an existing unlinked file within the selected folder.
2. Pick `failed_jobs`, choose **Filter**, select `queue`, enter a value and apply. Use the arrow keys and Enter to inspect a field. Escape returns to the selected cell. **Structure** lists columns and indexes; **Relationships** lists foreign keys. When available, follow a linked record and use **Back** to restore filters.
3. Pages contain up to 100 records. Long values can be shortened. Masking uses column names and cannot detect every secret in text or JSON. Avoid sharing screenshots of real data.
4. **Stop** cancels and disconnects. Switching workspaces releases the connection. Hiding the dock or moving between modules keeps your shell available.

## Review commands and tools

Press **⌘K** or **Ctrl+K** outside the shell. Check the selected folder and add arguments such as `--filter=OrderTest`. **Insert in new shell** leaves execution to you. Pins retain command names; pinned arguments and recent choices stay in memory. Discovery reads manifests without running scripts.

**Git Workflow** uses your `gh` login on request. Find action also offers a saved DBeaver connection ID, Mailpit on a local HTTP port, Compose status and a reviewed Bruno collection in the chosen directory. Install the corresponding CLI on PATH. Bruno can make real requests. External apps manage their own permissions.

## Edit Markdown

Open **Documents** to browse visible `.md` and `.markdown` files in the selected workspace. **Read**, **Edit**, and **Split** modes share the same draft. **Save** writes to the existing Markdown file on disk. You can open the Playbook while editing and return to the same draft. The Markdown preview displays formatted text and links to scanned project documents.

## Follow a branch switch

On a running service, choose **More actions → Open live page**. Supply a local entry path such as `/login` and, if needed, a health path such as `/up` for each dependency. Use safe GET paths that return HTTP success without credentials. Keep the tab open and its address private.

Save any work in the browser before confirming **Switch branch**. The live tab clears the old page and returns to the entry path once the replacement services respond. Only confirmed local switches in Boetheos trigger this workflow. A switch in a separate repository affects the tab only if you linked that service. Startup can pause for changed launch settings. Check the current branch and use **View logs** or **Retry** for the affected service.

The tab supports local HTTP sites. Redirects to another origin, sign-in policies, cached responses and embedding restrictions can affect results. Use **Open directly** or **Open in browser** and refresh manually when needed. Reopening a live page for the same site replaces its previous session.

## Work with Git

Choose a repository in **Git Workflow**. To change a running service’s branch, use **Switch branch** on its row, select a local branch, and confirm. Boetheos restarts the previously active services that share that Git checkout. Services in separate repositories keep running. The graph shows commit ancestry, dates, authors, and refs. The feature name and slug come from the current branch. Review the worktree status and branch before performing an action. Use Fetch in Git Workflow to refresh remote refs. Compare upstream in the Overview and Services table uses the last fetched refs. Pull only advances the branch when it can fast-forward. Rebase is explicit and shows recovery actions if conflicts arise.

In **Stashes**, choose **Stash changes** to set aside uncommitted work. Add a message and select **Include untracked files** if needed. To restore an entry, start with a clean working tree and choose **Apply stash** or **Pop stash**, then select the saved entry. Apply restores its changes and keeps the entry. Pop restores its changes and removes the entry after Git succeeds. If Git reports a conflict, the stash stays in the list. Resolve the affected files in your editor and review **Working tree** before continuing.

Continue with the [installation guide](install.md), [architecture notes](architecture.md), or the [enterprise sprint record](enterprise-sprint.md).

# A tour of Boetheos

[Get the preview](Development.md#first-run) · [User guide](workspace-guide.md) · [Roadmap](../ROADMAP.md)

Meet **Harbor**, a sample shipping dashboard. It has a Laravel API, a Vite client, a queue worker and a scheduler. These screenshots come from the packaged 0.10.0 preview on Apple Silicon, using a disposable project and invented shipment data. Open any image for a closer look.

## 1. Start the stack

Home shows which services are running. Select a name to see its output. **Manage services** opens the controls for individual processes.

[![Home with all four Harbor services running](images/home.png)](images/home.png)

**Overview** groups services by state and command type. A port is a configured value. Check the process state and the logs if a server isn’t answering.

[![Overview showing two configured ports and four running processes](images/overview.png)](images/overview.png)

From **Services**, open a shell in the API folder with the terminal button. **More actions** includes environment editing, database access and the external terminal.

[![Harbor services with their commands, ports, states and actions](images/services.png)](images/services.png)

## 2. Follow a shipment

Imagine a parcel is still marked *In transit*. Open **Databases**, review the local target, test the connection and select `shipments`. Pin the table if you’ll return to it. Select a cell and press Enter to inspect the record. Escape returns you to the same cell.

[![Shipment 2401 selected in SQLite above the active API shell](images/workbench.png)](images/workbench.png)

Hide the dock for more rows. The shell keeps running. Inspect `route_id` to follow its foreign key, then use **Back** to recover your previous filters.

[![Expanded shipment table with the pinned table and a link to the routes record](images/tables.png)](images/tables.png)

## 3. Run a focused check

Open **Find action** outside the shell. Choose **Harbor API** under **Run in** and search for `artisan`. Pick `php artisan test`, add a filter for a test in your project and insert the command in a fresh shell. Review it before pressing Enter.

[![Find action scoped to Harbor API with four Artisan commands](images/palette.png)](images/palette.png)

## 4. Leave a trail for the next developer

**Git Workflow** shows how the tracking branch reached `main`. Preview another branch to inspect its history without checking it out.

[![Commit graph of the tracking feature merging into main](images/git.png)](images/git.png)

Open **Documents → Split** to write down the fix and check the rendered Markdown together. Save explicitly. If you leave a changed document, Boetheos asks what to do with the draft.

[![README in a split Markdown editor and preview](images/documents.png)](images/documents.png)

## 5. Choose your layout

**Sidebar** gives each module a place on the left. **Island** gives the page the full width. Switch in **App settings → Appearance**. Your theme is a separate choice.

[![Appearance settings with layout previews and Island selected](images/appearance.png)](images/appearance.png)

[![Harbor Home in light mode with Island navigation](images/island.png)](images/island.png)

Want to see how it fits on a small display? See the [minimum window, error states and test results](evidence/workbench/README.md).

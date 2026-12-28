type PlaybookSection = {
  title: string
  body?: string[]
  steps?: string[]
  tip?: string
}

type PlaybookChapter = {
  id: string
  title: string
  summary: string
  sections: PlaybookSection[]
}

export const playbookChapters: PlaybookChapter[] = [
  {
    id: 'quick-start',
    title: 'Start your first workspace',
    summary: 'Go from a project folder to a running frontend, API, and workers.',
    sections: [
      {
        title: 'Open your project',
        steps: [
          'Open the Boetheos desktop app and choose Add workspace. Select the folder that contains your project. For a repository with separate frontend and backend folders, select their common root.',
          'Choose services and review available ports. Add workspace & continue saves your selection. Check each project’s local environment, save approved edits, then review setup. Install the project’s dependencies before starting.',
          'Choose Start & open live page, or finish without starting. Services → Resume setup reopens the environment review. Open in browser still opens the site directly.',
          'Choose Stop Setup when you finish.',
        ],
        tip: 'Imported services wait for you to start them. Use the workspace picker above the modules to switch between saved project folders.',
      },
    ],
  },
  {
    id: 'first-launch',
    title: 'First launch',
    summary: 'Start the desktop app and set up its local workspace catalog.',
    sections: [
      {
        title: 'Set up the desktop app',
        body: [
          'The installed app starts its Laravel API on an available local port and stops it when you quit. On a fresh install, Boetheos sets up a local SQLite catalog.',
        ],
        steps: [
          'Install PHP 8.5 with the pdo_sqlite extension for the default catalog. Make sure Boetheos can find the php command.',
          'Open Boetheos. If Home shows a connection error, open API diagnostics in the header and review the local API status and backend logs.',
        ],
        tip: 'If you use a custom backend source or PostgreSQL database, check its settings with Edit .env in API diagnostics.',
      },
    ],
  },
  {
    id: 'workspaces',
    title: 'Import and manage workspaces',
    summary: 'Review detected services and configure projects the scanner misses.',
    sections: [
      {
        title: 'Review detected services',
        body: [
          'Boetheos looks for supported JavaScript startup scripts and Laravel projects. When detected, Laravel Reverb and queue workers appear as separate suggestions.',
          'For a simple Next.js development script, check the declared port or the suggested 3000. A rescan keeps the saved service. Use Review saved service to configure an older entry without a port.',
        ],
        steps: [
          'Choose Add workspace for a new folder, or choose Scan folder in Services to look for new services in the active workspace.',
          'Check commands before importing. Choose a free port for a generated command or skip the service. For a fixed port, update the project script and scan again. Saved rows keep their settings.',
          'Confirm the selection. If you leave every service unchecked, you can still save or open the workspace.',
        ],
      },
      {
        title: 'Add a service manually',
        steps: [
          'Open Services and choose Add service. Pick a discovered service when available to fill the form from its suggestion.',
          'Enter the application name, the project folder, and the command you normally run from that folder.',
          'Set Expected port to the port the command actually listens on. Pick a different port if another configured service uses it. Leave the field blank for a queue worker or other process without a listener.',
          'Choose Save application. Use the row’s Start button to check the command by itself.',
        ],
        tip: 'If you change a web service’s port, update its startup command or project settings too. The Expected port field describes what the command should listen on.',
      },
    ],
  },
  {
    id: 'services-and-logs',
    title: 'Run services and read logs',
    summary: 'Control the whole setup, a group of services, or a single process.',
    sections: [
      {
        title: 'Choose what runs',
        body: [
          'Use Start Setup and Stop Setup on Overview or Services for the current workspace. The button reads Stop Setup while any service is starting or running.',
          'For a subset, select service rows in the table and choose Start selected or Stop selected. The play or stop button on a row controls that service alone.',
          'To change a running service’s command or port, stop it, choose More actions → Edit service on its row, then start it again.',
          'A web service stays in Starting until its expected port opens. For a worker without a port, Running means the process is alive. If a Next.js server is already active, choose View logs to inspect it.',
          'If Home shows Tool missing, check the named tool’s installation, then choose Retry on that row. The other services keep running.',
        ],
      },
      {
        title: 'Open a service folder in your terminal',
        steps: [
          'In App settings, choose Choose terminal app. Browse to the terminal’s .app bundle on macOS or its .exe on Windows.',
          'Use Open terminal on a service row for a new interactive shell inside Boetheos. For a separate window, use the row’s More menu and choose External terminal.',
          'Choose Use default terminal in App settings to restore the built-in choice.',
        ],
      },
      {
        title: 'Watch output',
        steps: [
          'Select a service name in Home or Services, or open Logs.',
          'In Live logs, use 1 stream and the application picker to focus on one process. Choose 2, 4, or 6 streams to compare services. Scroll up to pause following output.',
          'Choose an editor in App settings. Click a linked file and line in the output to open it. The editor command must be available on your PATH.',
        ],
        tip: 'For a Failed or Port in use status, read the message in the service row and check its latest output before trying again.',
      },
    ],
  },
  {
    id: 'workbench',
    title: 'Use the workbench',
    summary: 'Keep a shell open while you inspect tables, follow jobs and run tests.',
    sections: [
      {
        title: 'Choose your layout',
        body: [
          'Go to App settings → Appearance → Navigation. Sidebar puts modules on the left. Island floats them above the current page. Your choice applies immediately and stays on this device.',
          'Both layouts keep the workspace picker, Find action and Terminal in the header. At narrow widths, hover over an icon to see its name.',
        ],
      },
      {
        title: 'Work in a shell',
        steps: [
          'Choose Terminal or press Ctrl + `, select a folder and choose New shell. Use F6 to reach the controls. Drag the divider or use its arrow keys to resize.',
          'Hide keeps shells running. Stop Setup affects managed services only. Close ends an ordinary shell. Your shell can change files and data, and may record history.',
          'On macOS, Attach tmux creates or joins a named session. Use the displayed command in an external terminal to share it. Existing sessions keep their original folder. Detach leaves the session running.',
        ],
      },
      {
        title: 'Inspect project data',
        steps: [
          'Open Databases. Add a local connection or review a saved service environment file. Verify the database and endpoint, then choose Test connection. Local ports can forward to production. Prefer a limited read-only account.',
          'Choose a table and filter the rows. Use arrows and Enter to inspect a cell. Escape returns to the grid. Follow a related row and use Back to restore your filters.',
          'Stop cancels the read and disconnects. Changing workspaces also disconnects. Project settings remain unchanged. Masking covers common column names; other values and JSON can still be sensitive.',
        ],
      },
      {
        title: 'Find actions and tools',
        body: [
          'Use ⌘K or Ctrl+K outside the terminal. Check Run in, choose a command, add optional arguments and insert it in a new shell. Press Enter there to run. Pins save command names only.',
          'Git Workflow can request PR and CI status through gh. Find action also offers DBeaver by saved ID, Mailpit on loopback, Compose status and Bruno. Review a collection before running it: requests can change data.',
        ],
      },
    ],
  },
  {
    id: 'environment',
    title: 'Edit environment variables',
    summary: 'Inspect an example, edit a service’s configuration, and save to disk.',
    sections: [
      {
        title: 'Edit the right file',
        steps: [
          'In Services, use the Edit environment icon on the service row. For the workspace root, open Workspace settings beside the workspace picker and choose Edit .env. Check the path at the top of the editor.',
          'Use the Environment file picker to select .env or another available file, such as .env.example. If .env is missing and an example exists, choose Use example to start a draft for .env.',
          'Form opens by default. Use Add variable for a new key, or Show values to inspect masked values privately. Use Text editor for multiline entries or exact formatting.',
          'Choose Save followed by the filename to write your changes. If the file changed on disk, reload the current version and reapply your edit. Restart services that read their environment at startup.',
        ],
        tip: 'Keep real credentials in your local environment file. Use placeholders in .env.example and check staged files before committing.',
      },
    ],
  },
  {
    id: 'workspace-documents',
    title: 'Browse files and edit project docs',
    summary: 'Find the code behind a service and keep your project’s Markdown current.',
    sections: [
      {
        title: 'Explore the workspace structure',
        body: [
          'Start with Folder preview on Overview. Choose Open Architecture for a larger folder tree beside Configured services, where you can check each service’s command and port.',
          'Expand folder rows to see their listed children. Use Refresh after changing files on disk.',
        ],
      },
      {
        title: 'Update existing Markdown',
        steps: [
          'Open Documents and select an existing Markdown file from the active workspace.',
          'Use Read to browse, Edit to work with the source, or Split to see your draft beside its preview.',
          'Choose Save to write the changes to the project file. If someone edited the file on disk, copy any draft changes you need, use Reload document, then reapply your changes.',
        ],
        tip: 'Use Documents for files such as your README or team runbook. Open the book icon in the header for the Boetheos Playbook.',
      },
    ],
  },
  {
    id: 'git-workflow',
    title: 'Work with Git',
    summary: 'Read the branch graph, commit files, and sync with an upstream.',
    sections: [
      {
        title: 'Find your place in the repository',
        steps: [
          'Open Git Workflow. If Repository folder is visible, select the folder that contains the Git repository you want.',
          'To follow branch switches, open Services → More actions → Open live page on a running web service. Select required HTTP dependencies and their health paths.',
          'Preview a local branch, then choose Switch branch. Confirm the checkout, services and live pages. The managed tab reloads the entry path after the replacement services respond. If embedding is blocked, open the site directly and refresh it manually.',
          'Use Fetch in Repository actions to refresh remote refs. Compare upstream in Overview and Services uses the last fetched information.',
        ],
      },
      {
        title: 'Commit and sync',
        steps: [
          'In Working tree, select the files you intend to commit and choose Stage. Use Unstage to move selected files out of the next commit. Choose Commit and describe the change.',
          'Use Push for a tracked branch or Publish to set an upstream for a new branch. Review the destination before confirming.',
          'Use Pull with a clean working tree when the branch can fast-forward. Use Stash changes to set changes aside first if needed.',
        ],
        tip: 'Local Git needs access to your credentials before a remote action. Set up Git authentication in your terminal or credential manager if Fetch or Push reports an authentication error.',
      },
      {
        title: 'Stash and restore changes',
        steps: [
          'In Stashes, choose Stash changes. Add an optional message and select Include untracked files if you need to save new files.',
          'Select the saved stash you want to restore. Apply restores its changes and keeps the entry. Pop removes the entry after a successful restore.',
          'If Git reports a conflict, your stash stays in the list. Resolve the affected files in your editor, then review Working tree.',
        ],
      },
      {
        title: 'Recover from a rebase conflict',
        body: [
          'Start Rebase with a clean working tree and check the target branch. If a conflict pauses the rebase, resolve the affected files in your editor and stage them in Working tree. Choose Continue rebase, or use Abort rebase to return to the state before the rebase.',
        ],
      },
    ],
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshoot common issues',
    summary: 'Find out whether a problem comes from the desktop API, a project command, or Git.',
    sections: [
      {
        title: 'Workspace loading fails',
        body: [
          'Open API diagnostics in the header and check Backend logs and the Laravel folder. Verify PHP and the database extension for your setup. For a custom PostgreSQL database, confirm PostgreSQL is running and the database credentials work.',
          'After saving API settings, quit and reopen Boetheos. Use Retry connection after the local API is running.',
        ],
      },
      {
        title: 'A workspace service fails to start',
        body: [
          'Open the service’s logs first. Check that its runtime and dependencies are installed and try the startup command from its application folder in a terminal.',
          'For Port in use, stop the listener through the app that owns it or give the service an available port. Update both the project command or configuration and Expected port.',
        ],
      },
      {
        title: 'Git is missing or the remote is unavailable',
        body: [
          'Make sure Git is on the desktop app’s PATH and choose a workspace that contains the repository root. For remote failures, verify the remote, credentials, and network connection in your terminal, then return to Git Workflow and try Fetch.',
        ],
      },
    ],
  },
]

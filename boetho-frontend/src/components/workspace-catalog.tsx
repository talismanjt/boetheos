import { useEffect, useState } from 'react'
import { ChevronRight, File, Folder, FolderTree, GitBranch, Layers, RefreshCw, Server } from 'lucide-react'
import type { Desktop, FileEntry, Workspace } from '../model'
import { errorText } from '../model'
import { Button } from './ui/button'
import './workspace-catalog.css'

function FileTree({ entries }: { entries: FileEntry[] }) {
  return (
    <ul className="catalog-tree">
      {entries.map((entry) => (
        <li key={entry.path}>
          {entry.kind === 'directory' && !entry.limited
            ? <details>
                <summary><ChevronRight /><Folder /><span>{entry.name}</span></summary>
                {entry.children?.length ? <FileTree entries={entry.children} /> : <p>No listed files</p>}
              </details>
            : <div className="catalog-file">{entry.kind === 'directory' ? <Folder /> : <File />}<span>{entry.name}</span>{entry.limited && <small>Depth limit</small>}</div>}
        </li>
      ))}
    </ul>
  )
}

export function WorkspaceCatalog({ desktop, workspace, compact = false, onExplore }: {
  desktop: Desktop
  workspace?: Workspace
  compact?: boolean
  onExplore?: () => void
}) {
  const [check, setCheck] = useState(0)
  const [result, setResult] = useState<{ entries: FileEntry[]; truncated: boolean }>()
  const [failure, setFailure] = useState('')
  const root = workspace?.path

  useEffect(() => {
    if (!root) return
    let active = true
    void desktop.getWorkspaceTree(root, compact).then((value) => {
      if (active) { setResult(value); setFailure('') }
    }).catch((error: unknown) => { if (active) setFailure(errorText(error)) })
    return () => { active = false }
  }, [desktop, root, compact, check])

  return (
    <section className={'panel catalog-panel' + (compact ? ' catalog-compact' : '')} aria-labelledby={compact ? 'folder-preview' : 'folder-structure'}>
      <div className="panel-heading catalog-heading">
        <div><h2 id={compact ? 'folder-preview' : 'folder-structure'}><FolderTree /> {compact ? 'Folder preview' : 'Folder structure'}</h2>
          {workspace && <p className="mono">{workspace.path}</p>}</div>
        {workspace && (compact
          ? <Button size="sm" variant="ghost" onClick={onExplore}>Open Architecture <ChevronRight /></Button>
          : <Button size="sm" variant="outline" onClick={() => setCheck((count) => count + 1)}><RefreshCw /> Refresh</Button>)}
      </div>
      {!workspace ? <p className="catalog-empty">Select a workspace to see its folders.</p> : null}
      {root && failure ? <p className="catalog-empty" role="alert">{failure}</p> : null}
      {root && !failure && !result ? <p className="catalog-empty" role="status">Reading folders…</p> : null}
      {root && !failure && result && (
        <>
          <div className="catalog-tree-root">
            {result.entries.length ? <FileTree entries={compact ? result.entries.slice(0, 10) : result.entries} /> : <p className="catalog-empty">No files to show.</p>}
          </div>
          {!compact && result.truncated && <p className="catalog-footnote">Only the first 350 visible entries and six directory levels are shown.</p>}
        </>
      )}
    </section>
  )
}

export function WorkspaceArchitecture({ desktop, workspace }: { desktop: Desktop; workspace?: Workspace }) {
  return (
    <div className="catalog-layout">
      {workspace && (
        <section className="panel architecture-map" aria-labelledby="workspace-services">
          <div className="panel-heading catalog-heading"><h2 id="workspace-services"><Layers /> Configured services</h2></div>
          <div className="architecture-body">
            <div className="architecture-root"><Folder /><div><strong>{workspace.name}</strong><span>Workspace root</span></div></div>
            {workspace.applications.length > 0 ? (
              <ul aria-label="Services in the workspace">
                {workspace.applications.map((application) => (
                  <li key={application.id}>
                    <Server />
                    <div><strong>{application.name}</strong><code title={application.path}>{application.command}</code></div>
                    <span className="architecture-port mono">{application.port ? ':' + application.port : 'No port'}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="catalog-footnote">Add applications to see them grouped under this workspace.</p>}
            <div className="catalog-footnote"><GitBranch size={14} /> Services are grouped by workspace. The file tree shows their on-disk layout.</div>
          </div>
        </section>
      )}
      <WorkspaceCatalog key={workspace?.id} desktop={desktop} workspace={workspace} />
    </div>
  )
}

import {
  ArrowDownToLine, ArrowUpFromLine, Archive, ArchiveRestore, Check, ChevronRight, CircleAlert, CloudDownload, FolderGit2,
  GitBranch as BranchIcon, GitCommitHorizontal, GitCommitVertical, GitPullRequestArrow, Layers3, RefreshCw, Workflow,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { errorText } from '../model'
import type { Desktop, ProcessStatus, Workspace } from '../model'
import type { SwitchPreview } from '../workbench-model'
import { serviceDetail } from '../workspace-view'
import { Modal } from './dialog'
import { ServiceRecoveryButton } from './service-recovery-button'
import { GithubChecks } from './tools/tool-result'
import { layoutHistory } from './git-workflow-model'
import type { GitAction, GitBranch, GitOrientation, GitSnapshot } from './git-workflow-model'
import { Button } from './ui/button'
import './git-workflow.css'

type History = Pick<GitSnapshot, 'branches' | 'commits' | 'head' | 'historyTruncated'>

const formatDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function CommitHistory({ branches, commits, head, historyTruncated, selectedHash, onSelect }: History & {
  selectedHash: string | null
  onSelect: (hash: string) => void
}) {
  const [orientation, setOrientation] = useState<GitOrientation>('vertical')
  const scroll = useRef<HTMLDivElement>(null)
  const selectedButton = useRef<HTMLButtonElement>(null)
  const { links, nodes, width, height, step, overflow } = layoutHistory(commits, orientation)
  const horizontal = orientation === 'horizontal'
  const selected = commits.find(({ hash }) => hash === selectedHash)
  const decorations = new Map<string, string[]>()
  for (const branch of branches) {
    const matching = decorations.get(branch.hash) ?? []
    if (matching.length < 3) decorations.set(branch.hash, [...matching, branch.name])
  }

  useEffect(() => {
    if (!scroll.current || !selectedButton.current) return
    const viewport = scroll.current.getBoundingClientRect()
    const button = selectedButton.current.getBoundingClientRect()
    if (horizontal) {
      if (button.left < viewport.left) scroll.current.scrollLeft += button.left - viewport.left
      else if (button.right > viewport.right) scroll.current.scrollLeft += button.right - viewport.right
    } else if (button.top < viewport.top) scroll.current.scrollTop += button.top - viewport.top
    else if (button.bottom > viewport.bottom) scroll.current.scrollTop += button.bottom - viewport.bottom
  }, [selectedHash, horizontal])

  return (
    <section className="git-card git-history" aria-labelledby="git-history-title">
      <div className="git-section-heading">
        <GitCommitHorizontal aria-hidden="true" />
        <div><h2 id="git-history-title">Commit graph</h2><p>{commits.length} {commits.length === 1 ? 'commit' : 'commits'} · Local and remote-tracking branches</p></div>
        {commits.length > 0 && <div className="git-orientation" role="group" aria-label="Commit graph layout">
          <Button size="sm" variant="outline" aria-pressed={!horizontal} onClick={() => setOrientation('vertical')}>
            <GitCommitVertical aria-hidden="true" /> Vertical
          </Button>
          <Button size="sm" variant="outline" aria-pressed={horizontal} onClick={() => setOrientation('horizontal')}>
            <GitCommitHorizontal aria-hidden="true" /> Horizontal
          </Button>
        </div>}
      </div>
      {commits.length === 0 ? <p className="git-empty">Your first commit will appear here.</p> : (
        <div ref={scroll} className="git-graph-scroll" tabIndex={0} aria-label="Scrollable commit graph" role="region">
          <div className={`git-graph${horizontal ? ' git-graph-horizontal' : ''}`}
            style={horizontal ? { width } : { gridTemplateColumns: `${width}px minmax(12rem, 1fr)` }}>
            <svg className="git-graph-lines" width={width} height={height} aria-hidden="true">
              {links.map(({ key, d, lane }) => (
                <path key={key} d={d} className={`git-lane git-lane-${lane % 5}`} />
              ))}
              {nodes.map(({ hash, x, y, lane, merge }) => (
                <circle key={hash} cx={x} cy={y} r={hash === head ? 5.25 : merge ? 4.5 : 3.4}
                  className={`git-node git-lane-${lane % 5}${hash === head ? ' git-head-node' : ''}${hash === selectedHash ? ' git-selected-node' : ''}`} />
              ))}
            </svg>
            <ol className="git-commit-list" aria-label="Recent commits" style={horizontal ? { gridAutoColumns: step } : undefined}>
              {commits.map(({ hash, shortHash, parents, author, date, subject }) => (
                <li key={hash} className="git-commit">
                  <button ref={hash === selectedHash ? selectedButton : undefined} type="button" className="git-commit-button"
                    aria-pressed={hash === selectedHash} onClick={() => onSelect(hash)}>
                    <span className="git-commit-subject" title={subject || undefined}>{subject || '(No subject)'}</span>
                    <span className="git-commit-meta">
                      <code title={hash}>{shortHash}</code>
                      {head === hash && <span className="git-ref git-ref-current">HEAD</span>}
                      {parents.length > 1 && <span>Merge</span>}
                      {decorations.get(hash)?.map((name, index) => <span key={`${index}:${name}`} className="git-ref" title={name}>{name}</span>)}
                      {!horizontal && <span title={author}>{author || 'Unknown author'}</span>}
                      {!horizontal && <time dateTime={date}>{Number.isNaN(Date.parse(date)) ? 'Unknown date' : formatDate.format(new Date(date))}</time>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {selected && <div className="git-commit-detail" aria-label="Selected commit">
        <strong>{selected.subject || '(No subject)'}</strong>
        <span><code title={selected.hash}>{selected.shortHash}</code> · {selected.author || 'Unknown author'} · {Number.isNaN(Date.parse(selected.date)) ? 'Unknown date' : formatDate.format(new Date(selected.date))}</span>
        <span>{selected.parents.length ? `Parent${selected.parents.length === 1 ? '' : 's'} ${selected.parents.map((parent) => parent.slice(0, 7)).join(', ')}` : 'Root commit'}</span>
      </div>}
      {selectedHash && !selected && commits.length > 0 && <p className="git-panel-note">The selected branch tip is outside the visible commit history.</p>}
      {(historyTruncated || overflow) && (
        <p className="git-panel-note">
          {historyTruncated && 'Showing the latest 60 commits. '}
          {overflow && 'The graph draws the first 24 branch lanes; commit details remain in the list.'}
        </p>
      )}
    </section>
  )
}

type Dialog = 'create-branch' | 'switch' | 'rebase' | 'push' | 'pull' | 'publish' | 'fetch' | 'stash' | 'stash-apply' | 'stash-pop' | 'commit' | 'rebase-abort'

const actionCopy: Record<Dialog, { title: string; description: string; label: string }> = {
  'create-branch': { title: 'Start a feature branch', description: 'Create a local branch from the current commit. Publish it when you’re ready to share.', label: 'Create branch' },
  switch: { title: 'Switch branch', description: 'Boetheos stops active services in this repository, checks out the selected branch, then starts those services again.', label: 'Switch branch' },
  rebase: { title: 'Rebase current branch', description: 'Replay commits onto the selected base. Rebase rewrites commit IDs. Coordinate first if others use this branch.', label: 'Rebase branch' },
  push: { title: 'Push to upstream', description: 'Send the current branch to its configured upstream. Git will reject a non-fast-forward push.', label: 'Push commits' },
  pull: { title: 'Pull from upstream', description: 'Fetch updates and move this branch forward when its history can fast-forward. Diverged branches require a separate reconciliation.', label: 'Pull commits' },
  publish: { title: 'Publish branch', description: 'Push the current branch to the selected remote using the same branch name, then record it as the upstream.', label: 'Publish branch' },
  fetch: { title: 'Fetch remote updates', description: 'Refresh remote-tracking references while preserving local files and commits.', label: 'Fetch updates' },
  stash: { title: 'Stash working changes', description: 'Save staged and unstaged changes locally for later. You can include new, untracked files.', label: 'Stash changes' },
  'stash-apply': { title: 'Apply a stash', description: 'Restore work from this stash to the current branch. The saved stash stays available after applying.', label: 'Apply stash' },
  'stash-pop': { title: 'Pop a stash', description: 'Restore work to the current branch and remove the saved stash after a successful restore. Git keeps it if conflicts occur.', label: 'Pop stash' },
  commit: { title: 'Commit staged changes', description: 'Record the staged snapshot in the current branch.', label: 'Create commit' },
  'rebase-abort': { title: 'Abort rebase', description: 'Return to the original branch state. Conflict resolutions made during this rebase will be discarded.', label: 'Abort rebase' },
}

function GitActionModal({ action, snapshot, switchTarget, desktop, workspacePath, projectPath, onClose, onRun }: {
  desktop: Desktop
  workspacePath: string
  projectPath: string
  action: Dialog
  snapshot: GitSnapshot
  switchTarget?: GitBranch
  onClose: () => void
  onRun: (action: GitAction, impact?: SwitchPreview) => void
}) {
  const copy = actionCopy[action]
  const branchOptions = snapshot.branches.filter((branch) => branch.ref !== `refs/heads/${snapshot.branch}`)
  const defaultBase = ['origin/main', 'origin/master', 'main', 'master', 'origin/develop', 'develop']
    .map((preferred) => branchOptions.find(({ name }) => name === preferred)).find(Boolean)
  const [ref, setRef] = useState(action === 'rebase' && defaultBase ? defaultBase.ref : branchOptions[0]?.ref ?? '')
  const [remote, setRemote] = useState(snapshot.remotes.includes('origin') ? 'origin' : snapshot.remotes[0] ?? '')
  const [value, setValue] = useState('')
  const [includeUntracked, setIncludeUntracked] = useState(false)
  const [stash, setStash] = useState(snapshot.stashes[0]?.ref ?? '')
  const chosenBranch = branchOptions.find((branch) => branch.ref === ref)
  const restoringStash = action === 'stash-apply' || action === 'stash-pop'
  const chosenStash = snapshot.stashes.find(({ ref }) => ref === stash)
  const [impact, setImpact] = useState<Awaited<ReturnType<Desktop['previewSwitch']>>>()
  const [issue, setIssue] = useState('')
  useEffect(() => {
    if (action !== 'switch') return
    let active = true
    void desktop.previewSwitch(workspacePath, projectPath).then(
      value => { if (active) setImpact(value) },
      error => { if (active) setIssue(errorText(error)) },
    )
    return () => { active = false }
  }, [desktop, workspacePath, projectPath, action])

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    switch (action) {
      case 'commit':
        onRun({ action, message: value })
        break
      case 'stash':
        onRun({ action, message: value.trim(), includeUntracked })
        break
      case 'create-branch':
        onRun({ action, ref: value.trim() })
        break
      case 'rebase':
        if (chosenBranch) onRun({ action, ref, target: chosenBranch.hash })
        break
      case 'switch':
        if (switchTarget && impact) onRun({ action, ref: switchTarget.ref, target: switchTarget.hash,
          expectedIds: impact.services.map(service => service.id), pages: impact.pages,
          migrationRevision: impact.migrationRevision }, impact)
        break
      case 'push':
      case 'pull':
        if (snapshot.remote && snapshot.remoteRef) onRun({ action, remote: snapshot.remote, ref: snapshot.remoteRef })
        break
      case 'fetch':
      case 'publish':
        if (remote) onRun({ action, remote })
        break
      case 'stash-apply':
      case 'stash-pop':
        if (chosenStash) onRun({ action, ref: chosenStash.ref, target: chosenStash.hash })
        break
      case 'rebase-abort':
        onRun({ action })
        break
    }
  }

  return (
    <Modal title={copy.title} description={copy.description} onClose={onClose}>
      <form className="git-action-form" onSubmit={confirm}>
        {action === 'create-branch' && (
          <label>Branch name<input value={value} placeholder="feat/workspace-tools" maxLength={198} required onChange={(event) => setValue(event.target.value)} /></label>
        )}
        {action === 'rebase' && (
          <label>Base branch
            <select value={ref} required onChange={(event) => setRef(event.target.value)}>
              {branchOptions.map((branch) => <option value={branch.ref} key={branch.ref}>{branch.name} · {branch.hash.slice(0, 7)}</option>)}
            </select>
          </label>
        )}
        {action === 'switch' && switchTarget && (
          <dl className="git-action-target">
            <div><dt>Current branch</dt><dd><code>{snapshot.branch ?? 'Detached HEAD'}</code></dd></div>
            <div><dt>Switch to</dt><dd><code>{switchTarget.name} · {switchTarget.hash.slice(0, 7)}</code></dd></div>
            <div><dt>Checkout</dt><dd><code>{snapshot.root}</code></dd></div>
            <div><dt>Restart</dt><dd role="status">{impact ? impact.services.map(service => service.name).join(', ') || 'No active services' : issue || 'Checking active services…'}</dd></div>
            <div>
              <dt id="git-migration-label">Laravel migrations before restart</dt>
              <dd><div id="git-migration-impact" role="status" aria-atomic="true">
                {impact?.migrations?.length ? <>
                  <strong>{impact.migrations.map(service => service.name).join(', ')}</strong>
                  <p className="git-migration-warning">Switch only if you trust the new branch. Its PHP can permanently change or delete data, including through forwarded ports. Stopping may leave partial changes. Switching back won’t undo them.</p>
                </> : impact ? 'None scheduled' : issue ? 'Unavailable' : 'Checking…'}
              </div></dd>
            </div>
            {impact && <div><dt>Live pages</dt><dd>{impact.pages.join(', ') || 'None linked. Choose Open live page in Services to follow switches.'}</dd></div>}
          </dl>
        )}
        {(action === 'push' || action === 'pull') && (
          <dl className="git-action-target">
            <div><dt>Local branch</dt><dd><code>{snapshot.branch}</code></dd></div>
            <div><dt>Upstream</dt><dd><code>{snapshot.upstream}</code></dd></div>
          </dl>
        )}
        {(action === 'fetch' || action === 'publish') && (
          <label>Remote<select value={remote} required onChange={(event) => setRemote(event.target.value)}>
            {snapshot.remotes.map((name) => <option key={name}>{name}</option>)}
          </select></label>
        )}
        {(action === 'commit' || action === 'stash') && (
          <label>{action === 'commit' ? 'Commit message' : 'Stash message (optional)'}
            <textarea rows={3} value={value} placeholder={action === 'commit' ? 'feat: describe the change' : 'Work in progress'}
              maxLength={action === 'commit' ? 1000 : 300} required={action === 'commit'} onChange={(event) => setValue(event.target.value)} />
          </label>
        )}
        {action === 'stash' && (
          <label className="git-checkbox"><input type="checkbox" checked={includeUntracked}
            onChange={(event) => setIncludeUntracked(event.target.checked)} /> Include untracked files</label>
        )}
        {restoringStash && <>
          <label>Saved stash<select value={stash} required onChange={(event) => setStash(event.target.value)}>
            {snapshot.stashes.map(({ ref, subject }) => <option key={ref} value={ref}>{ref} · {subject}</option>)}
          </select></label>
          <dl className="git-action-target">
            <div><dt>Restore to</dt><dd><code>{snapshot.branch ?? 'Detached HEAD'}</code></dd></div>
          </dl>
        </>}
        <div className="git-modal-actions">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" aria-describedby={impact?.migrations?.length ? 'git-migration-label git-migration-impact' : undefined}
            disabled={(action === 'stash' && !includeUntracked && snapshot.changes.every(({ code }) => code === '??')) ||
            (action === 'switch' && (!switchTarget || !impact)) || (restoringStash && !chosenStash)}>{copy.label}</Button>
        </div>
      </form>
    </Modal>
  )
}

function ChangeList({ snapshot, blocked, onAction, onDialog }: {
  snapshot: GitSnapshot
  blocked: boolean
  onAction: (action: GitAction) => void
  onDialog: (action: Dialog) => void
}) {
  const [selection, setSelection] = useState<string[]>([])
  const files = snapshot.changes.filter(({ path }) => selection.includes(path))
  const staged = snapshot.changes.some(({ code }) => code[0] !== ' ' && code !== '??')
  const conflicted = snapshot.changes.some(({ conflict }) => conflict)
  const canStage = !blocked && files.length > 0 && files.length <= 200
  const canUnstage = canStage && !snapshot.operation && !conflicted && files.some(({ code }) => code[0] !== ' ' && code !== '??')
  const canCommit = !blocked && staged && !snapshot.operation && !conflicted && !!snapshot.branch

  return (
    <section className="git-card" aria-labelledby="git-changes-title">
      <div className="git-section-heading">
        <Layers3 aria-hidden="true" />
        <div><h2 id="git-changes-title">Working tree</h2><p>{snapshot.changesTotal ? 'Select changes to stage or unstage' : 'All changes are committed'}</p></div>
        <span className="git-count">{snapshot.changesTotal}</span>
      </div>
      {snapshot.changes.length > 0 && (
        <ul className="git-change-list">
          {snapshot.changes.map((change) => (
            <li key={change.path}>
              <label className="git-change">
                <input type="checkbox" checked={selection.includes(change.path)} disabled={blocked}
                  onChange={(event) => {
                    const checked = event.target.checked
                    setSelection((previous) => checked ? [...previous, change.path] : previous.filter((path) => path !== change.path))
                  }} />
                <code className={`git-change-code${change.conflict ? ' conflict' : ''}`} title={change.conflict ? 'Conflict' : 'Git index and working file status'}>{change.code}</code>
                <span title={change.path}>{change.original ? `${change.original} → ${change.path}` : change.path}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {snapshot.changesTotal > snapshot.changes.length && <p className="git-panel-note">Showing the first 1,000 changed files.</p>}
      {files.length > 200 && <p className="git-panel-note" role="status">Select up to 200 files at a time.</p>}
      <div className="git-card-actions">
        <Button variant="outline" size="sm" disabled={!canStage} onClick={() => onAction({ action: 'stage', files: files.map(({ path }) => path) })}>Stage</Button>
        <Button variant="outline" size="sm" disabled={!canUnstage}
          onClick={() => onAction({ action: 'unstage', files: files.filter(({ code }) => code[0] !== ' ' && code !== '??').map(({ path }) => path) })}>Unstage</Button>
        <Button size="sm" disabled={!canCommit} onClick={() => onDialog('commit')}>Commit</Button>
      </div>
    </section>
  )
}

type SwitchFeedback = {
  status: Record<string, ProcessStatus>
  pending: Record<string, boolean>
  onLogs: (id: number) => void
  onRetry: (id: number) => void
  onStopMigration: (id: number) => void
  onCheckout: () => void
}

function RepositoryWorkflow({ desktop, workspacePath, projectPath, onCheckout, status, pending, onLogs, onRetry, onStopMigration }:
  SwitchFeedback & { desktop: Desktop; workspacePath: string; projectPath: string }) {
  const [affected, setAffected] = useState<SwitchPreview['services']>([])
  const [snapshot, setSnapshot] = useState<GitSnapshot>()
  const [busy, setBusy] = useState<GitAction['action']>()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ error: boolean; text: string }>()
  const [dialog, setDialog] = useState<Dialog>()
  const [previewRef, setPreviewRef] = useState<string>()
  const [commitHash, setCommitHash] = useState<string>()

  useEffect(() => {
    let current = true
    desktop.getGitSnapshot(workspacePath, projectPath).then(
      (value) => { if (current) setSnapshot(value) },
      (error) => { if (current) setMessage({ error: true, text: errorText(error) }) },
    )
    return () => { current = false }
  }, [desktop, workspacePath, projectPath])

  async function refresh(clear = true) {
    setLoading(true)
    if (clear) setMessage(undefined)
    try {
      setSnapshot(await desktop.getGitSnapshot(workspacePath, projectPath))
    } catch (error) {
      setSnapshot(undefined)
      const detail = `Could not read the current repository state. ${errorText(error)}`
      setMessage((previous) => ({ error: true, text: previous ? `${previous.text}\n${detail}` : detail }))
    } finally {
      setLoading(false)
    }
  }

  async function run(action: GitAction, impact?: SwitchPreview) {
    if (!snapshot || busy || loading) return
    setBusy(action.action)
    setAffected(impact ? [...impact.services, ...impact.linked] : [])
    setDialog(undefined)
    setMessage(undefined)
    try {
      const result = await desktop.runGitAction(workspacePath, projectPath, { ...action, revision: snapshot.revision })
      setMessage({ error: false, text: result.output || 'Git action completed.' })
      if (action.action === 'switch' || action.action === 'create-branch') {
        setPreviewRef(undefined)
        setCommitHash(undefined)
      }
    } catch (error) {
      setMessage({ error: true, text: errorText(error) })
    } finally {
      if (action.action === 'switch') {
        onCheckout()
        setPreviewRef(undefined)
        setCommitHash(undefined)
      }
      await refresh(false)
      setBusy(undefined)
    }
  }

  const blocked = !!busy || loading
  const dirty = (snapshot?.changesTotal ?? 0) > 0
  const hasConflict = snapshot?.changes.some(({ conflict }) => conflict)
  const inOperation = !!snapshot?.operation || hasConflict
  const canSync = !!snapshot?.head && !!snapshot.branch && !!snapshot.remote && !!snapshot.remoteRef &&
    snapshot.remotes.includes(snapshot.remote) && !blocked && !inOperation
  const canPublish = !!snapshot?.branch && !!snapshot.head && !snapshot.upstream && !!snapshot.remotes.length && !blocked && !inOperation
  const currentRef = snapshot?.branch && `refs/heads/${snapshot.branch}`
  const localBranches = snapshot?.branches.filter(({ ref }) => ref.startsWith('refs/heads/')) ?? []
  const remoteBranches = snapshot?.branches.filter(({ ref }) => ref.startsWith('refs/remotes/')) ?? []
  const previewBranch = snapshot?.branches.find(({ ref }) => ref === previewRef)
  const selectValue = previewBranch?.ref ?? localBranches.find(({ ref }) => ref === currentRef)?.ref ?? ''
  const switchTarget = localBranches.find(({ ref }) => ref === selectValue && ref !== currentRef)
  const canSwitch = Boolean(switchTarget) && !blocked && !dirty && !inOperation
  const canRestoreStash = !!snapshot?.stashes.length && !blocked && !dirty && !inOperation
  const previewedCommit = commitHash ?? previewBranch?.hash ?? snapshot?.head ?? null

  return (
    <div className="git-workflow">
      <section className="git-card git-repository" aria-label="Repository and branch selection">
        <div className="git-repository-title">
          <div><FolderGit2 aria-hidden="true" /><code title={snapshot?.root ?? projectPath}>{snapshot?.root ?? projectPath}</code></div>
          <Button size="sm" variant="outline" disabled={blocked} onClick={() => { void refresh() }}>
            <RefreshCw className={blocked ? 'git-spinner' : undefined} />Refresh
          </Button>
        </div>
        {snapshot && <div className="git-branch-toolbar">
          <div className="git-branch-current">
            <span>Checked out</span>
            <strong title={snapshot.branch ?? undefined}><BranchIcon aria-hidden="true" />{snapshot.branch ?? 'Detached HEAD'}</strong>
          </div>
          <label>Preview branch<select value={selectValue} disabled={blocked || !snapshot.branches.length} onChange={(event) => {
            setPreviewRef(event.target.value || undefined)
            setCommitHash(undefined)
          }}>
            {!localBranches.some(({ ref }) => ref === currentRef) && <option value="">{snapshot.branches.length ? 'Choose a branch' : 'No branches available'}</option>}
            {localBranches.length > 0 && <optgroup label="Local branches">
              {localBranches.map(({ ref, name }) => <option key={ref} value={ref}>{name}{ref === currentRef ? ' (current)' : ''}</option>)}
            </optgroup>}
            {remoteBranches.length > 0 && <optgroup label="Remote-tracking branches">
              {remoteBranches.map(({ ref, name }) => <option key={ref} value={ref}>{name}</option>)}
            </optgroup>}
          </select></label>
          <Button size="sm" disabled={!canSwitch || blocked} onClick={() => setDialog('switch')}>
            <BranchIcon aria-hidden="true" /> Switch branch
          </Button>
        </div>}
        {snapshot && (busy === 'switch' || dirty || inOperation || previewBranch?.ref.startsWith('refs/remotes/') || snapshot.branchesTruncated) &&
          <p className="git-panel-note git-branch-note" role={busy === 'switch' ? 'status' : undefined}>
            {busy === 'switch' ? 'Switching branches and restarting affected services…'
              : inOperation ? 'Finish the current Git operation before switching branches.'
              : dirty ? 'Commit or stash your working changes before switching branches.'
              : previewBranch?.ref.startsWith('refs/remotes/') ? 'Choose a local branch to switch.'
              : 'Showing up to 250 branch references of each type.'}
          </p>}
      </section>
      {message && (
        <div className={`git-message${message.error ? ' git-error' : ''}`} role={message.error ? 'alert' : 'status'}>
          {message.error ? <CircleAlert aria-hidden="true" /> : <Check aria-hidden="true" />}
          <pre>{message.text}</pre>
        </div>
      )}
      {affected.length > 0 && <section aria-label="Service restart results" className="git-card" aria-live="polite">
        {affected.map(({ id, name }) => {
          const run = status[id]
          const migrating = run?.reason === 'migrating'
          const retry = run?.status === 'failed' || run?.status === 'conflict' || (run?.status === 'running' && run.live)
          const text = migrating || run?.reason === 'migration' ? serviceDetail(run) : busy ? 'Switch in progress…'
            : run?.message || run?.live || (run?.waitingForPage ? 'Waiting for the local page…'
            : run?.status === 'starting' ? 'Starting…' : run?.status === 'running' ? 'Running' : 'Stopped · Review before starting')
          return <div key={id} className="git-restart-row">
            <span><strong>{name}</strong> · {text}</span>
            {(migrating || (!busy && retry)) && <ServiceRecoveryButton name={name} state={run} focusId={`git-logs-${id}`}
              disabled={pending['stop-' + id] || (!migrating && pending['process-' + id])}
              onClick={() => migrating ? onStopMigration(id) : onRetry(id)} />}
            <Button size="sm" variant="ghost" id={`git-logs-${id}`} aria-label={`View logs for ${name}`} onClick={() => onLogs(id)}>View logs</Button>
          </div>
        })}
      </section>}
      {!snapshot && !message && <p className="git-empty" role="status">Reading repository…</p>}
      {snapshot && (
        <>
          {inOperation && (
            <div className="git-message git-error" role="status">
              <CircleAlert aria-hidden="true" />
              <div>
                <strong>{snapshot.operation ? `${snapshot.operation[0].toUpperCase()}${snapshot.operation.slice(1)} in progress` : 'Git conflicts need attention'}</strong>
                <p>{snapshot.operation === 'rebase'
                  ? 'Resolve the affected files in your editor, then stage them in Working tree and continue the rebase.'
                  : 'Resolve and stage the affected files, and use Git to finish the operation.'}</p>
                {snapshot.operation === 'rebase' && (
                  <div className="git-inline-actions">
                    <Button size="sm" disabled={blocked || hasConflict} onClick={() => { void run({ action: 'rebase-continue' }) }}>Continue rebase</Button>
                    <Button size="sm" variant="outline" disabled={blocked} onClick={() => setDialog('rebase-abort')}>Abort rebase</Button>
                  </div>
                )}
              </div>
            </div>
          )}
          <CommitHistory {...snapshot} selectedHash={previewedCommit} onSelect={setCommitHash} />
          <section className="git-card git-flow" aria-labelledby="git-flow-title">
            <div className="git-section-heading">
              <Workflow aria-hidden="true" />
              <div><h2 id="git-flow-title">Branch workflow</h2><p>Working tree, local commits, and upstream</p></div>
            </div>
            <div className="git-flow-grid">
              <div className="git-flow-step"><Layers3 /> <span>Working tree</span><strong>{dirty ? `${snapshot.changesTotal} changed` : 'Clean'}</strong></div>
              <ChevronRight className="git-flow-arrow" aria-hidden="true" />
              <div className="git-flow-step git-flow-active"><BranchIcon /> <span>Local branch</span><strong title={snapshot.branch ?? undefined}>{snapshot.branch ?? 'Detached HEAD'}</strong></div>
              <ChevronRight className="git-flow-arrow" aria-hidden="true" />
              <div className="git-flow-step"><GitPullRequestArrow /> <span>Upstream</span><strong title={snapshot.upstream ?? undefined}>{snapshot.upstream ?? 'Untracked'}</strong></div>
            </div>
            <dl className="git-summary">
              <div><dt>Feature</dt><dd title={snapshot.featureName ?? undefined}>{snapshot.featureName ?? '—'}</dd></div>
              <div><dt>Branch slug</dt><dd><code title={snapshot.branchSlug ?? undefined}>{snapshot.branchSlug ?? '—'}</code></dd></div>
              <div><dt>Author</dt><dd title={snapshot.author ?? undefined}>{snapshot.author ?? 'Git identity unset'}</dd></div>
              <div><dt>Relative to upstream</dt><dd>{snapshot.ahead === null ? '—' : `${snapshot.ahead} ahead · ${snapshot.behind} behind`}</dd></div>
            </dl>
          </section>
          <div className="git-workflow-grid">
            <ChangeList key={snapshot.revision} snapshot={snapshot} blocked={blocked} onAction={(action) => { void run(action) }} onDialog={setDialog} />
            <aside className="git-tools" aria-label="Repository tools">
              <section className="git-card" aria-labelledby="git-tools-title">
                <div className="git-section-heading"><BranchIcon aria-hidden="true" /><div><h2 id="git-tools-title">Repository actions</h2><p>{snapshot.branches.length} branch references</p></div></div>
                <div className="git-action-buttons">
                  <Button size="sm" variant="outline" disabled={blocked || !snapshot.remotes.length} onClick={() => setDialog('fetch')}><CloudDownload /> Fetch</Button>
                  <Button size="sm" variant="outline" disabled={!canSync || dirty} onClick={() => setDialog('pull')}><ArrowDownToLine /> Pull</Button>
                  {snapshot.upstream
                    ? <Button size="sm" variant="outline" disabled={!canSync} onClick={() => setDialog('push')}><ArrowUpFromLine /> Push</Button>
                    : <Button size="sm" variant="outline" disabled={!canPublish} onClick={() => setDialog('publish')}><ArrowUpFromLine /> Publish</Button>}
                  <Button size="sm" variant="outline" disabled={blocked || inOperation || !snapshot.head} onClick={() => setDialog('create-branch')}>New branch</Button>
                  <Button size="sm" variant="outline" disabled={blocked || inOperation || dirty || !snapshot.branch || !snapshot.branches.some(({ ref }) => ref !== `refs/heads/${snapshot.branch}`)} onClick={() => setDialog('rebase')}>Rebase</Button>
                </div>
                {dirty && <p className="git-panel-note">Commit or stash your changes to pull or rebase.</p>}
                {snapshot.branches.length > 0 && (
                  <details className="git-branches">
                    <summary>Branch references</summary>
                    <ul>{snapshot.branches.map(({ ref, name, hash }) => (
                      <li key={ref} title={ref}><span>{name}</span><code>{hash.slice(0, 7)}</code></li>
                    ))}</ul>
                    {snapshot.branchesTruncated && <p className="git-panel-note">Showing up to 250 references of each type.</p>}
                  </details>
                )}
              </section>
              <section className="git-card" aria-labelledby="git-stashes-title">
                <div className="git-section-heading">
                  <Archive aria-hidden="true" />
                  <div><h2 id="git-stashes-title">Stashes</h2><p>{snapshot.stashes.length
                    ? `${snapshot.stashes.length}${snapshot.stashesTruncated ? '+' : ''} saved`
                    : 'No saved stashes'}</p></div>
                </div>
                <div className="git-action-buttons">
                  <Button size="sm" variant="outline" disabled={blocked || inOperation || !dirty || !snapshot.head} onClick={() => setDialog('stash')}>Stash changes</Button>
                  <Button size="sm" variant="outline" disabled={!canRestoreStash} onClick={() => setDialog('stash-apply')}>Apply stash</Button>
                  <Button size="sm" variant="outline" disabled={!canRestoreStash} onClick={() => setDialog('stash-pop')}><ArchiveRestore aria-hidden="true" /> Pop stash</Button>
                </div>
                {snapshot.stashes.length > 0 && dirty && <p className="git-panel-note">Commit or stash your changes before restoring a stash.</p>}
              </section>
            </aside>
          </div>
        </>
      )}
      {dialog && snapshot && <GitActionModal action={dialog} snapshot={snapshot} switchTarget={switchTarget}
        desktop={desktop} workspacePath={workspacePath} projectPath={projectPath}
        onClose={() => setDialog(undefined)} onRun={(action, impact) => { void run(action, impact) }} />}
    </div>
  )
}

export function GitWorkflow({ desktop, workspace, initialProject, ...feedback }: SwitchFeedback & { desktop: Desktop; workspace: Workspace | undefined; initialProject?: string }) {
  const [selected, setSelected] = useState(initialProject)
  if (!workspace) return <p className="git-empty">Open a workspace to inspect its Git repositories.</p>
  const projects = new Map([[workspace.path, 'Workspace folder']])
  for (const application of workspace.applications) {
    if (!projects.has(application.path)) projects.set(application.path, application.name)
  }
  const projectPath = selected && projects.has(selected) ? selected : workspace.path
  return (
    <div className="git-page">
      <GithubChecks desktop={desktop} root={workspace.path} key={projectPath}
        serviceId={workspace.applications.find(app => app.path === projectPath)?.id} />
      {projects.size > 1 && <div className="git-page-header">
        <label>Repository folder<select value={projectPath} onChange={(event) => setSelected(event.target.value)}>
          {Array.from(projects, ([path, name]) => <option key={path} value={path}>{name}</option>)}
        </select></label>
      </div>}
      <RepositoryWorkflow key={`${workspace.path}\0${projectPath}`} desktop={desktop} workspacePath={workspace.path} projectPath={projectPath} {...feedback} />
    </div>
  )
}

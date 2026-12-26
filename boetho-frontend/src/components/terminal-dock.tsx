import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink, Maximize2, Minimize2, Pencil, Plus, Search, X } from 'lucide-react'
import type { Desktop, Workspace } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'
import { useTerminalSessions, type DockProps, type TerminalTab } from './terminal-sessions'
import './terminal-dock.css'

type Sessions = ReturnType<typeof useTerminalSessions>

function LaunchControls({ workspace, desktop, open, report }: {
  workspace: Workspace
  desktop: Desktop
} & Pick<Sessions, 'open' | 'report'>) {
  const [target, setTarget] = useState('')
  const [shell, setShell] = useState<'cmd' | 'powershell'>('powershell')
  const [sharing, setSharing] = useState(false)
  const service = workspace.applications.find(app => String(app.id) === target)
  const folder = service?.path ?? workspace.path
  const windows = desktop.ptyPlatform === 'win32'
  return (
    <>
      <select className="compact-select" aria-label="New terminal folder" title={folder} value={target}
        onChange={event => setTarget(event.target.value)}>
        <option value="">{workspace.name} · root</option>
        {workspace.applications.map(app => <option key={app.id} value={app.id}>{app.name} · {app.path}</option>)}
      </select>
      {windows && <select className="compact-select" aria-label="Shell" value={shell}
        onChange={event => setShell(event.target.value === 'cmd' ? 'cmd' : 'powershell')}>
        <option value="powershell">PowerShell</option><option value="cmd">CMD</option>
      </select>}
      <Button size="sm" title={`New shell in ${folder}`} disabled={!!target && !service}
        onClick={() => void open({ serviceId: service?.id, shell: windows ? shell : undefined })}>
        <Plus /><span>New shell</span>
      </Button>
      {desktop.ptyPlatform === 'darwin' && <Button variant="outline" size="sm" disabled={!!target && !service}
        onClick={() => setSharing(true)}>Attach tmux</Button>}
      <Button variant="outline" size="sm" disabled={!service} aria-label="Open external terminal"
        title={service ? `Open external terminal in ${folder}` : 'Select a service folder to open an external terminal'}
        onClick={() => service && void desktop.openTerminal(workspace.path, service.id).catch(report)}>
        <ExternalLink /><span className="terminal-wide">Open external terminal</span>
      </Button>
      {sharing && <Modal title="Attach tmux" onClose={() => setSharing(false)}
        description={`Join a named session, or create it in ${folder}. Existing sessions keep their own working directory. All clients share input; closing this tab only detaches.`}>
        <form className="form-grid" onSubmit={event => {
          event.preventDefault()
          const tmux = String(new FormData(event.currentTarget).get('session'))
          setSharing(false)
          void open({ tmux, serviceId: service?.id })
        }}>
          <label>Session name
            <input name="session" required maxLength={64} autoComplete="off" pattern="[a-zA-Z0-9_][a-zA-Z0-9_\-]{0,63}"
              title="Letters, digits, underscores and hyphens. Do not start with a hyphen." />
          </label>
          <div className="modal-actions">
            <Button variant="outline" type="button" onClick={() => setSharing(false)}>Cancel</Button>
            <Button disabled={!!target && !service}>Create or attach</Button>
          </div>
        </form>
      </Modal>}
    </>
  )
}

function TerminalPane({ desktop, tab, active, report, rename, close, controls, onHide }: {
  desktop: Desktop
  tab: TerminalTab
  active: boolean
  controls: () => void
  onHide: () => void
} & Pick<Sessions, 'report' | 'rename' | 'close'>) {
  const host = useRef<HTMLDivElement>(null)
  const [searching, setSearching] = useState(false)
  const [missing, setMissing] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [paste, setPaste] = useState('')
  const query = useRef<HTMLInputElement>(null)
  const { id, screen, root, exit, name, tmux, folder } = tab
  const running = exit === undefined
  const target = tmux ? `tmux · ${tmux}` : `${name} · ${folder}`

  useLayoutEffect(() => {
    if (active && host.current) return screen.show(host.current, desktop, root, id, running, report)
  }, [active, desktop, id, report, root, running, screen])
  useEffect(() => {
    if (active && running) screen.terminal.focus()
  }, [active, running, screen])

  function find(previous: boolean) {
    const text = query.current?.value
    if (text) setMissing(!(previous ? screen.search.findPrevious(text) : screen.search.findNext(text)))
  }

  function endSearch() {
    setSearching(false)
    setMissing(false)
    screen.search.clearDecorations()
    screen.terminal.focus()
  }

  return (
    <div className="terminal-pane" hidden={!active}>
      <div className="terminal-status">
        <span className={`terminal-path mono${tmux ? ' terminal-shared' : ''}`} tabIndex={0} title={target}>{tmux
          ? <>Shared · <strong>{tmux}</strong> · Join externally: <code>tmux attach -t ={tmux}</code></>
          : <><span className="terminal-wide">Shell · {folder} · Full user permissions</span>
            <span className="terminal-compact">{name} · {folder.split(/[\\/]/).at(-1)} · Full access</span></>}</span>
        {!running && <strong role="status">Exit {exit}</strong>}
        <span className="terminal-wide">F6 · Controls</span>
        <Button size="icon" variant="ghost" aria-label="Search terminal" title="Search terminal"
          onClick={() => { setSearching(true); query.current?.focus() }}><Search /></Button>
        <Button size="icon" variant="ghost" aria-label="Rename tab" title="Rename tab"
          onClick={() => setRenaming(true)}><Pencil /></Button>
        <Button size="sm" variant="ghost" onClick={() => void close(tab)}>{tmux && running ? 'Detach' : 'Close'}</Button>
      </div>
      {searching && <form className="terminal-search" onSubmit={event => { event.preventDefault(); find(false) }}
        onKeyDown={event => {
          if (event.key === 'Escape') endSearch()
          if (event.shiftKey && event.key === 'Enter') { event.preventDefault(); find(true) }
        }}>
        <input ref={query} aria-label="Search terminal output" autoFocus maxLength={256} autoComplete="off"
          placeholder="Find in terminal" onChange={() => setMissing(false)} />
        {missing && <span role="status">No match</span>}
        <Button size="icon" variant="ghost" type="button" aria-label="Previous match" onClick={() => find(true)}><ChevronUp /></Button>
        <Button size="icon" variant="ghost" aria-label="Next match"><ChevronDown /></Button>
        <Button size="icon" variant="ghost" type="button" aria-label="Close search" onClick={endSearch}><X /></Button>
      </form>}
      <div ref={host} className="terminal-host" onDropCapture={event => event.preventDefault()}
        onKeyDownCapture={event => {
          if (event.ctrlKey && event.code === 'Backquote') {
            event.preventDefault()
            event.stopPropagation()
            return onHide()
          }
          const search = (event.metaKey || (event.ctrlKey && event.shiftKey)) && event.key.toLowerCase() === 'f'
          if (!search && event.key !== 'F6') return
          event.preventDefault()
          event.stopPropagation()
          if (search) { setSearching(true); query.current?.focus() }
          else controls()
        }}
        onPasteCapture={event => {
          event.preventDefault()
          event.stopPropagation()
          if (!running || !active) return
          const text = event.clipboardData.getData('text/plain')
          if (text.length > 64000 || /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(text.replace(/[\n\r\t]/g, ''))) {
            return report('Paste up to 64,000 characters without embedded control sequences.')
          }
          if (/[\r\n\t]/.test(text)) setPaste(text)
          else if (text) screen.terminal.paste(text)
        }} />
      {active && renaming && <Modal title="Rename tab" description={target} onClose={() => setRenaming(false)}>
        <form className="form-grid" onSubmit={event => {
          event.preventDefault()
          rename(id, String(new FormData(event.currentTarget).get('name')))
          setRenaming(false)
        }}>
          <label>Tab name<input name="name" defaultValue={name} maxLength={60} required autoComplete="off" /></label>
          <div className="modal-actions"><Button>Rename</Button></div>
        </form>
      </Modal>}
      {active && running && paste && <Modal title="Review paste" description={`Newlines or tabs may run commands immediately in ${target}.`}
        onClose={() => setPaste('')}>
        <pre className="terminal-review mono">{paste}⟵ End</pre>
        <div className="modal-actions">
          <Button variant="outline" onClick={() => setPaste('')}>Cancel</Button>
          <Button onClick={() => { screen.terminal.paste(paste); setPaste('') }}>Paste into terminal</Button>
        </div>
      </Modal>}
    </div>
  )
}

export function TerminalDock(props: DockProps) {
  const { visible, desktop, workspace, onHide } = props
  const { tabs, active, local, open, close, rename, select, report, failure, dismiss } = useTerminalSessions(props)
  const [height, setHeight] = useState<number>()
  const [expanded, setExpanded] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const hide = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const current = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (visible) {
      const element = document.activeElement
      if (element instanceof HTMLElement && !panel.current?.contains(element)) opener.current = element
      if (!panel.current?.contains(element)) hide.current?.focus()
    } else if (opener.current?.isConnected) {
      opener.current.focus()
      opener.current = null
    }
  }, [visible])
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [visible, active?.id])

  const size = (pixels: number) => {
    setHeight(Math.max(150, Math.min(window.innerHeight - 90, pixels)))
    setExpanded(false)
  }
  return (
    <section className={`terminal-dock${expanded ? ' terminal-max' : ''}`} hidden={!visible}
      ref={panel} style={{ height: expanded ? '100dvh' : height ?? 'clamp(155px, 30dvh, 260px)' }} aria-label="Terminal">
      <div className="terminal-split" role="separator" tabIndex={0} aria-orientation="horizontal"
        aria-label="Terminal height" title="Resize terminal · Up and Down arrows"
        aria-valuenow={expanded ? 100 : height ? Math.min(100, Math.round(height * 100 / window.innerHeight)) : 30}
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) size(window.innerHeight - event.clientY)
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowUp') size((panel.current?.clientHeight ?? 240) + 30)
          else if (event.key === 'ArrowDown') size((panel.current?.clientHeight ?? 240) - 30)
          else if (event.key === 'Home') setHeight(undefined)
          else if (event.key === 'End') setExpanded(true)
          else return
          event.preventDefault()
        }} />
      <div className="terminal-header">
        <strong className="terminal-wide">Terminal</strong>
        <div className="terminal-launch">
          {visible && workspace && <LaunchControls key={workspace.path} workspace={workspace} desktop={desktop}
            open={open} report={report} />}
        </div>
        <Button variant="ghost" size="icon" aria-label={expanded ? 'Restore terminal' : 'Maximize terminal'}
          title={expanded ? 'Restore terminal' : 'Maximize terminal'} onClick={() => setExpanded(value => !value)}>
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <Button ref={hide} variant="ghost" size="sm" onClick={onHide}>Hide</Button>
      </div>
      {failure && <div className="terminal-error" role="alert">{failure}
        <Button variant="ghost" size="icon" aria-label="Dismiss terminal error" onClick={dismiss}><X /></Button>
      </div>}
      {active ? <div className="terminal-tabs" role="group" aria-label="Terminal sessions">
        {local.map(tab => <button key={tab.id} ref={tab === active ? current : undefined}
          aria-pressed={tab === active} title={tab.tmux ? `Shared · ${tab.tmux}` : tab.folder}
          onClick={() => tab === active ? tab.screen.terminal.focus() : select(tab)}>
          {tab.name}{tab.exit === undefined ? '' : ` · Exit ${tab.exit}`}
        </button>)}
      </div> : <p className="terminal-empty">{workspace
        ? 'Choose a folder and open a shell. Hiding this panel keeps your sessions running.'
        : 'Select a workspace to open a terminal.'}</p>}
      {tabs.map(tab => <TerminalPane key={tab.id} tab={tab} desktop={desktop} active={visible && tab === active}
        controls={() => current.current?.focus()} onHide={onHide} close={close} rename={rename} report={report} />)}
    </section>
  )
}

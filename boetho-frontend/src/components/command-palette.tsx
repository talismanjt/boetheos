import { useEffect, useRef, useState } from 'react'
import { Database, Pin, Search, SquareTerminal } from 'lucide-react'
import type { Desktop, Workspace } from '../model'
import { errorText } from '../model'
import type { ShellRequest, TableRef, ToolAction, ToolResult } from '../workbench-model'
import { Modal } from './dialog'
import { moduleCards } from './module-registry'
import type { ModuleId } from './module-registry'
import { Button } from './ui/button'
import { loadFavorites, pinnedArguments, recentCommands, rememberCommand, saveFavorites, savePinnedArguments } from './tools/favorites'
import type { Favorite } from './tools/favorites'
import { ToolResultView } from './tools/tool-result'

interface HomeShortcutsProps {
  readonly workspace: Workspace
  readonly favorites: Favorite[]
  readonly onChoose: (favorite?: Favorite) => void
  readonly onShell: () => void
  readonly onDatabase: () => void
}
export function HomeShortcuts({ workspace, favorites, onChoose, onShell, onDatabase }: HomeShortcutsProps) {
  return <nav className="home-shortcuts" aria-label="Workspace shortcuts">
    <Button variant="outline" size="sm" onClick={onShell}><SquareTerminal /> New shell</Button>
    <Button variant="outline" size="sm" onClick={onDatabase}><Database /> Browse tables</Button>
    <Button variant="ghost" size="sm" onClick={() => onChoose()}><Search /> Commands & tools</Button>
    {recentCommands(workspace.path).map(item => {
      const app = workspace.applications.find(app => app.id === item.serviceId)
      if ((item.serviceId !== undefined && !app) || favorites.some(f => f.command === item.command && f.serviceId === item.serviceId)) return null
      return <Button variant="ghost" size="sm" key={`${item.serviceId}:${item.command}`} onClick={() => onChoose(item)}>
        <span>Recent · {app?.name ?? workspace.name} · {item.command}</span>
      </Button>
    })}
    {favorites.map(item => {
      const app = workspace.applications.find(app => app.id === item.serviceId)
      if (item.serviceId !== undefined && !app) return null
      return <Button variant="ghost" size="sm" key={`${item.serviceId}:${item.command}`} onClick={() => onChoose(item)}>
        <Pin /> <span>{app?.name ?? workspace.name} · {item.command}</span>
      </Button>
    })}
  </nav>
}

interface CommandPaletteProps {
  readonly workspace: Workspace
  readonly desktop: Desktop
  readonly tables: TableRef[]
  readonly initial: { serviceId?: number; favorite?: Favorite }
  readonly onClose: () => void
  readonly onShell: (request: ShellRequest) => void
  readonly onPage: (page: ModuleId) => void
  readonly onDatabase: (table: TableRef) => void
}

const tools = {
  github: ['GitHub · PR and CI', 'Fetch branch status using your GitHub CLI login.', 'gh'],
  compose: ['Docker Compose · Status', 'List containers and ports for this project.', 'docker'],
  bruno: ['Bruno · Run collection', 'Run bru run here. Only run trusted collections: scripts and requests may change data.', 'bru'],
  dbeaver: ['DBeaver · Open connection', 'Open an existing connection by ID. DBeaver has its own permissions.', 'dbeaver'],
  mailpit: ['Mailpit · Open inbox', 'Open the local Mailpit web interface in your browser.', ''],
} as const
type Choice = { label: string; group: string; choose: () => void; script?: string }

export function CommandPalette({ workspace, desktop, tables, initial, onClose, onShell, onPage, onDatabase }: CommandPaletteProps) {
  const root = workspace.path
  const [target, setTarget] = useState(initial.serviceId)
  const service = workspace.applications.find(app => app.id === target)
  const id = service?.id
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [discovery, setDiscovery] = useState<ToolResult>()
  const [favorites, setFavorites] = useState(() => loadFavorites(root))
  const [script, setScript] = useState(initial.favorite?.command)
  const [args, setArgs] = useState(initial.favorite ? pinnedArguments(root, initial.serviceId, initial.favorite.command) : '')
  const [tool, setTool] = useState<keyof typeof tools>()
  const [parameter, setParameter] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<ToolResult>()
  const [busy, setBusy] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (tool) back.current?.focus()
    else if (!script) search.current?.focus()
  }, [tool, script])
  useEffect(() => {
    let active = true
    void desktop.runTool(root, id, { kind: 'discover' }).then(
      value => { if (active) setDiscovery(value) },
      e => { if (active) setError(errorText(e)) })
    return () => { active = false }
  }, [root, desktop, id])

  function leave(action: () => void) {
    onClose()
    requestAnimationFrame(action)
  }
  function reset() {
    setTool(undefined)
    setScript(undefined)
    setArgs('')
    setQuery('')
    setIndex(0)
    setResult(undefined)
    setError('')
    requestAnimationFrame(() => search.current?.focus())
  }
  function pinned(command: string) {
    return favorites.some(item => item.command === command && item.serviceId === id)
  }
  function pin(command: string) {
    savePinnedArguments(root, id, command, pinned(command) ? '' : args)
    const next = pinned(command)
      ? favorites.filter(item => item.command !== command || item.serviceId !== id)
      : [{ command, serviceId: id }, ...favorites].slice(0, 12)
    saveFavorites(root, next)
    setFavorites(next)
  }
  const scripts = discovery?.scripts ?? []
  const choices: Choice[] = [
    { label: 'New shell', group: 'Terminal', choose: () => leave(() => onShell({ serviceId: id })) },
    ...scripts.map(command => ({ label: command, group: pinned(command) ? 'Pinned' : 'Command', script: command, choose: () => {
      setArgs(pinnedArguments(root, id, command))
      setScript(command)
    } })),
    ...moduleCards.map(card => ({ label: card.label, group: 'Open', choose: () => leave(() => onPage(card.id)) })),
    ...Object.entries(tools).map(([key, [label]]) => ({ label, group: 'Tool', choose: () => {
      setParameter(key === 'mailpit' ? '8025' : '')
      setTool(key as keyof typeof tools)
    } })),
    ...workspace.applications.map(app => ({ label: app.name, group: 'New shell', choose: () => leave(() => onShell({ serviceId: app.id })) })),
    ...tables.map(table => ({ label: `${table.schema}.${table.name}`, group: 'Table', choose: () => leave(() => onDatabase(table)) })),
  ].filter(item => `${item.group} ${item.label}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 80)
  const current = Math.min(index, choices.length - 1)
  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: 'nearest' })
  }, [current, query])

  async function run() {
    if (!tool || busy) return
    const action: ToolAction = tool === 'mailpit' ? { kind: tool, port: Number(parameter) } :
      tool === 'dbeaver' ? { kind: tool, connection: parameter } : { kind: tool }
    setBusy(true)
    setResult(undefined)
    setError('')
    try { setResult(await desktop.runTool(root, id, action)) }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  const command = [script, args.trim()].filter(Boolean).join(' ')
  return <Modal title={script ? 'Review command' : tool ? tools[tool][0] : 'Find action'}
    description={`${workspace.name} · ${service?.path ?? root}`} onClose={onClose}>
    <div className="palette-body">
      {error && <p role="alert" className="form-error">{error}</p>}
      {!script && !tool && <>
        <input autoFocus ref={search} type="search" placeholder="Search commands, services, tables and tools"
          aria-label="Search actions" role="combobox" aria-expanded aria-controls="palette-results"
          aria-activedescendant={current >= 0 ? `action-${current}` : undefined} value={query}
          onChange={event => { setQuery(event.target.value); setIndex(0) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || current < 0) return
            if (event.key === 'Enter') choices[current].choose()
            else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') setIndex((current + (event.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length)
            else return
            event.preventDefault()
          }} />
        <label>Run in<select value={id ?? ''} onChange={event => {
          setTarget(Number(event.target.value) || undefined)
          setDiscovery(undefined)
          reset()
        }}>
          <option value="">Workspace root</option>
          {workspace.applications.map(app => <option key={app.id} value={app.id}>{app.name}</option>)}
        </select></label>
        <div className="palette-list" ref={list} role="listbox" id="palette-results" aria-label="Actions">
          {choices.map((choice, i) => <button key={i} type="button" role="option" tabIndex={-1}
            aria-selected={i === current} id={`action-${i}`} onClick={choice.choose}>
            <span>{choice.label}</span><small>{choice.group}</small>
          </button>)}
        </div>
        {!choices.length && <p role="status">No matching actions in this folder.</p>}
      </>}
      {script && <>
        <label>Arguments (optional)<input autoFocus value={args} onChange={e => setArgs(e.target.value)} placeholder="e.g. --filter=OrderTest" /></label>
        <code>{command}</code>
        <p>Review in a new shell, then press Enter there. Pinned names are saved. Pinned arguments last until you close Boetheos.</p>
        {discovery && !scripts.includes(script) && <p role="alert">This command is no longer available in this folder.</p>}
        <div className="palette-buttons">
          <Button variant="outline" onClick={reset}>Back</Button>
          <Button variant="ghost" disabled={!pinned(script) && !scripts.includes(script)} onClick={() => pin(script)}><Pin />{pinned(script) ? 'Unpin' : 'Pin'}</Button>
          <Button disabled={!scripts.includes(script) || /[\p{Cc}]/u.test(command)} onClick={() => {
            rememberCommand(root, { serviceId: id, command: script })
            leave(() => onShell({ serviceId: id, command }))
          }}>Insert in new shell</Button>
        </div>
      </>}
      {tool && <>
        <p>{tools[tool][1]}</p>
        {tools[tool][2] && discovery?.available && !discovery.available.includes(tools[tool][2]) &&
          <p role="status">Check that {tools[tool][2]} is installed and available on your PATH.</p>}
        {(tool === 'dbeaver' || tool === 'mailpit') && <label>{tool === 'dbeaver' ? 'Connection ID' : 'Local HTTP port'}
          <input value={parameter} onChange={event => setParameter(event.target.value)} disabled={busy} /></label>}
        <div className="palette-buttons"><Button ref={back} variant="outline" disabled={busy} onClick={reset}>Back</Button>
          <Button disabled={busy || (!!tools[tool][2] && !discovery?.available?.includes(tools[tool][2]))} onClick={() => void run()}>{busy ? 'Working…' : tool === 'bruno' ? 'Run collection' : 'Continue'}</Button>
        </div>
        {result && <ToolResultView desktop={desktop} root={root} serviceId={id} result={result} />}
      </>}
    </div>
  </Modal>
}

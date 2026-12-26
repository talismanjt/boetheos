import { ArrowLeft, PanelLeft, RefreshCw, ShieldCheck, Square, Table2, Unplug, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Desktop, Workspace } from '../../model'
import type { ConnectionInput, DbConnection, ReadPage, TablePage, TableRef } from '../../workbench-model'
import { Button } from '../ui/button'
import { databaseError, engines, tableKey, tableName, type Frame, type Tab } from './model'
import { Resize } from './resize'
import { Tree } from './tree'
import { TableView } from './table-view'

type Props = {
  desktop: Desktop
  workspace: Workspace
  connection: DbConnection
  target: ConnectionInput
  launch?: { nonce: number; table?: TableRef }
  error: string
  switching: boolean
  switchDatabase: (name: string) => void
  stop: () => void
}

type Result = { query: ReadPage; page?: TablePage; error?: string }

function usePage(desktop: Desktop, root: string, id: string, query?: ReadPage) {
  const [result, setResult] = useState<Result>()
  // The worker accepts one read at a time. Skip superseded tabs before issuing another read.
  const queue = useRef(Promise.resolve())
  useEffect(() => {
    if (!query) return
    let active = true
    queue.current = queue.current.then(async () => {
      if (!active) return
      try {
        const page = await desktop.dbRead(root, id, query)
        if (active) setResult({ query, page })
      } catch (reason) {
        if (active) setResult({ query, error: databaseError(reason) })
      }
    })
    return () => { active = false }
  }, [desktop, root, id, query])
  return result?.query === query ? result : undefined
}

function initial(query: ReadPage): Frame {
  return { query, view: 'Data', cursors: [] }
}

export function Explorer({ desktop, workspace, connection, target, launch, error, switching, switchDatabase, stop }: Props) {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [selected, select] = useState(0)
  const [nonce, setNonce] = useState(launch?.nonce)
  const [tree, showTree] = useState<'auto' | 'open' | 'closed'>('auto')
  const [width, setWidth] = useState(204)
  const treePanel = useRef<HTMLElement>(null)
  const currentButton = useRef<HTMLButtonElement>(null)
  const tab = tabs.find(item => item.id === selected)
  const query = tab?.query
  const result = usePage(desktop, workspace.path, connection.id, switching ? undefined : query)
  const loading = switching || (!!query && !result)
  const { database, engine, host, port, serviceId } = target
  const service = workspace.applications.find(app => app.id === serviceId)
  const endpoint = [engines[engine], service?.name, host && `${host}:${port}`].filter(Boolean).join(' · ')
  const preference = `boetho:db:pins:${JSON.stringify([workspace.id, serviceId, engine, host, port, database])}`

  useEffect(() => {
    currentButton.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected])

  function open(table: TableRef) {
    const match = tabs.find(item => tableKey(item.query.table) === tableKey(table))
    if (match) select(match.id)
    else {
      const id = (tabs.at(-1)?.id ?? 0) + 1
      setTabs([...tabs, { id, history: [], ...initial({ table }) }])
      select(id)
    }
    if (tree === 'open') showTree('auto')
  }
  if (launch && launch.nonce !== nonce) {
    setNonce(launch.nonce)
    if (launch.table) open(launch.table)
  }

  function close(id: number) {
    const index = tabs.findIndex(item => item.id === id)
    const next = tabs.filter(item => item.id !== id)
    setTabs(next)
    if (selected === id) select((next[index] ?? next.at(-1))?.id ?? 0)
    if (!next.length) showTree('auto')
  }

  function update(change: Partial<Tab>) {
    setTabs(tabs.map(item => item === tab ? { ...item, ...change } : item))
  }

  function follow(query: ReadPage) {
    if (!tab) return
    const { query: previous, view, cursors } = tab
    update({ ...initial(query), history: [...tab.history.slice(-19), { query: previous, view, cursors }] })
  }

  const history = tab?.history ?? []
  const databases = [...new Set([database, ...connection.databases])]
  return <div className="db-connected">
    <div className="db-line db-bar">
      <Button variant="ghost" size="icon" aria-label="Toggle table browser" title="Toggle table browser"
        onClick={() => showTree(treePanel.current?.offsetWidth ? 'closed' : 'open')}><PanelLeft /></Button>
      <span className="db-ellipsis db-endpoint" title={endpoint}>{endpoint}</span>
      {engine !== 'sqlite' && databases.length > 1 ?
        <select aria-label="Database" className="db-database" disabled={switching} value={database}
          onChange={event => switchDatabase(event.target.value)}>
          {databases.map(name => <option key={name}>{name}</option>)}
        </select> : <strong className="db-ellipsis db-database" title={database}>{database}</strong>}
      <span className="db-line db-safe"><ShieldCheck size={14} />Read only</span>
      <Button variant="ghost" size="icon" aria-label="Refresh table" title="Refresh table" disabled={!query || loading}
        onClick={() => update({ query: { ...query! } })}><RefreshCw /></Button>
      <Button variant="outline" size="sm" aria-label={loading ? 'Stop and disconnect' : 'Disconnect'} onClick={stop}>
        {loading ? <><Square /> Stop</> : <><Unplug /><span className="db-disconnect">Disconnect</span></>}
      </Button>
    </div>
    {error && <p className="db-error" role="alert">{error}</p>}
    {switching ? <p className="db-message" role="status">Switching database…</p> :
      <div className="db-body" data-tree={tree} data-table={!!tab}>
        <aside ref={treePanel} className="db-tree" aria-label="Database tables" style={{ width }}>
          <Tree connection={engine === 'sqlite' ? { ...connection, databases: [] } : connection}
            database={database} current={query?.table} preference={preference}
            open={open} switchDatabase={switchDatabase} />
          <Resize label="Resize table browser" width={width} min={160} max={380} resize={setWidth} />
        </aside>
        <div className="db-main">
          {!tab ? <div className="db-message">
            <Table2 size={24} />
            <p role="status">{connection.tables.length ? 'Connected. Choose a table to inspect its rows.' : 'Connected. No readable tables in this database.'}</p>
          </div> : <>
            <nav className="db-tabs" aria-label="Open tables">
              {tabs.map(item => {
                const name = tableName(item.query.table)
                return <div key={item.id} className="db-line" data-current={item === tab}>
                  <button ref={item === tab ? currentButton : null} aria-current={item === tab}
                    className="db-ellipsis" title={name} onClick={() => select(item.id)}>{name}</button>
                  <button aria-label={`Close ${name}`} onClick={() => close(item.id)}><X size={14} /></button>
                </div>
              })}
            </nav>
            <div className="db-line db-views">
              {!!history.length && <Button variant="ghost" size="sm" title={`Back to ${tableName(history.at(-1)!.query.table)}`}
                onClick={() => update({ ...history.at(-1), history: history.slice(0, -1) })}><ArrowLeft />Back</Button>}
              {(['Data', 'Structure', 'Relationships'] as const).map(view =>
                <Button key={view} size="sm" variant="ghost" aria-pressed={tab.view === view}
                  onClick={() => update({ view })}>{view}</Button>)}
            </div>
            {!result ? <p className="db-message" role="status">Reading {tableName(tab.query.table)}…</p>
              : result.page ? <TableView key={tab.id} tab={tab} page={result.page} update={update} follow={follow} />
                : <div className="db-message">
                  <p className="db-error" role="alert">{result.error}</p>
                  <Button size="sm" variant="outline" onClick={() => update(initial({ table: tab.query.table }))}>
                    Reset filters and sort
                  </Button>
                </div>}
          </>}
        </div>
      </div>}
  </div>
}

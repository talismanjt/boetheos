import { Database, Search, Star, Table2 } from 'lucide-react'
import { useState } from 'react'
import type { DbConnection, TableRef } from '../../workbench-model'
import { tableKey, tableName } from './model'

type Props = {
  connection: DbConnection
  database: string
  current?: TableRef
  preference: string
  open: (table: TableRef) => void
  switchDatabase: (database: string) => void
}

function pinnedTables(preference: string) {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(preference) ?? '[]')
    if (Array.isArray(parsed)) return new Set<string>(parsed.filter(item => typeof item === 'string'))
  } catch { /* Pins can still be used when storage is unavailable. */ }
  return new Set<string>()
}

export function Tree({ connection, database, current, preference, open, switchDatabase }: Props) {
  const [search, setSearch] = useState('')
  const [pinned, setPinned] = useState(() => pinnedTables(preference))
  const needle = search.trim().toLowerCase()
  const matches = (name: string) => name.toLowerCase().includes(needle)
  const visible = connection.tables.filter(table => matches(`${database}.${tableName(table)}`))
  const groups = new Map<string, TableRef[]>()
  for (const table of visible) {
    if (!groups.has(table.schema)) groups.set(table.schema, [])
    groups.get(table.schema)!.push(table)
  }
  const favorites = visible.filter(table => pinned.has(tableKey(table)))

  function toggle(key: string) {
    const next = new Set(pinned)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setPinned(next)
    try {
      localStorage.setItem(preference, JSON.stringify([...next]))
    } catch { /* Session-only fallback. */ }
  }

  function item(table: TableRef, qualified = false) {
    const key = tableKey(table)
    const name = tableName(table)
    const active = current && key === tableKey(current)
    return <div key={key} className="db-tree-item" data-current={active}>
      <button type="button" title={name} aria-current={active} onClick={() => open(table)}>
        <Table2 size={14} /><span className="db-ellipsis">{qualified ? name : table.name}</span>
      </button>
      <button type="button" aria-label={`${pinned.has(key) ? 'Unpin' : 'Pin'} ${name}`}
        aria-pressed={pinned.has(key)} onClick={() => toggle(key)}>
        <Star size={14} fill={pinned.has(key) ? 'currentColor' : 'none'} />
      </button>
    </div>
  }

  return <>
    <label className="db-search"><Search size={15} />
      <input type="search" aria-label="Search databases, schemas and tables" placeholder="Search tables…" value={search}
        onChange={e => setSearch(e.target.value)} />
    </label>
    <div className="db-objects">
      <div className="db-line db-tree-title"><Database size={14} /><strong className="db-ellipsis" title={database}>{database}</strong></div>
      {!!favorites.length && <details open><summary>Pinned</summary>{favorites.map(table => item(table, true))}</details>}
      {[...groups].map(([schema, tables]) => <details key={schema + (needle ? ':search' : '')} open>
        <summary>{schema || 'Tables'} <span>{tables.length}</span></summary>
        {tables.map(table => item(table))}
      </details>)}
      {!visible.length && <p className="db-help">{connection.tables.length ? 'No matching tables.' : 'No readable tables.'}</p>}
      {connection.databases.filter(name => name !== database && matches(name)).map(name =>
        <button type="button" className="db-line db-other" key={name} title={`Switch to ${name}`} onClick={() => switchDatabase(name)}>
          <Database size={14} /><span className="db-ellipsis">{name}</span>
        </button>)}
    </div>
  </>
}

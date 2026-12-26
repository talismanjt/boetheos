import { ArrowUpRight, ChevronLeft, ChevronRight, Filter as FilterIcon, X } from 'lucide-react'
import { useState } from 'react'
import type { ReadPage, TablePage } from '../../workbench-model'
import { Button } from '../ui/button'
import { Grid } from './grid'
import { columnKind, operators, restricted, tableName, type Column, type Filter, type Tab } from './model'

type Props = {
  tab: Tab
  page: TablePage
  update: (change: Partial<Tab>) => void
  follow: (query: ReadPage) => void
}

function FilterForm({ columns, apply }: { columns: Column[]; apply: (filter: Filter) => void }) {
  const [name, setName] = useState(columns[0].name)
  const [op, setOp] = useState<Filter['op']>('eq')
  const [value, setValue] = useState('')
  const column = columns.find(item => item.name === name)!
  const kind = columnKind(column.type)
  const needsValue = op !== 'null' && op !== 'notNull'
  return <form className="db-line db-filter" autoComplete="off" onSubmit={event => {
    event.preventDefault()
    apply(needsValue ? { column: name, op, value } : { column: name, op })
  }}>
    <select aria-label="Filter column" value={name} onChange={e => {
      setName(e.target.value)
      setOp('eq')
      setValue('')
    }}>
      {columns.map(item => <option key={item.name} value={item.name}>{item.name} · {item.type}</option>)}
    </select>
    <select aria-label="Operator" value={op} onChange={e => setOp(e.target.value as Filter['op'])}>
      {Object.entries(operators).map(([id, label]) => {
        if (id === 'contains' && kind !== 'text' && kind !== 'other') return null
        if (kind === 'boolean' && (id === 'gt' || id === 'lt')) return null
        return <option key={id} value={id}>{label}</option>
      })}
    </select>
    {needsValue && (kind === 'boolean' ? <select aria-label="Filter value" required value={value} onChange={e => setValue(e.target.value)}>
      <option value="" disabled>Value</option><option>true</option><option>false</option>
    </select> : <input aria-label="Filter value" maxLength={4096} required={kind !== 'text' || op !== 'eq'}
      type={kind === 'number' || kind === 'date' ? kind : 'text'} step={kind === 'number' ? 'any' : undefined}
      placeholder={kind === 'text' && op === 'eq' ? 'Value or empty string' : 'Value'}
      value={value} onChange={e => setValue(e.target.value)} />)}
    <Button size="sm">Apply</Button>
  </form>
}

export function TableView({ tab, page, update, follow }: Props) {
  const [editing, setEditing] = useState(false)
  const { query, cursors } = tab
  const filters = query.filters ?? []
  const filterable = page.columns.filter(column => !restricted(column))
  const offset = cursors.length * 100
  const change = (fields: Partial<ReadPage>) => update({ query: { ...query, ...fields, cursor: undefined }, cursors: [] })

  if (tab.view === 'Structure') return <div className="db-scroll db-schema">
    <table><caption>Columns</caption>
      <thead><tr><th>Name</th><th>Type</th><th>Primary</th><th>Nullable</th></tr></thead>
      <tbody>{page.columns.map(column => <tr key={column.name}>
        <td>{column.name}</td><td>{column.type || 'Untyped'}</td><td>{column.primary ? 'Yes' : 'No'}</td><td>{column.nullable ? 'Yes' : 'No'}</td>
      </tr>)}</tbody>
    </table>
    {page.indexes.length ? <table><caption>Indexes</caption>
      <thead><tr><th>Name</th><th>Columns</th><th>Unique</th></tr></thead>
      <tbody>{page.indexes.map(index => <tr key={index.name}>
        <td>{index.name}</td><td>{index.columns.join(', ')}</td><td>{index.unique ? 'Yes' : 'No'}</td>
      </tr>)}</tbody>
    </table> : <p>No indexes reported.</p>}
  </div>

  if (tab.view === 'Relationships') return <div className="db-scroll db-schema">
    {page.relations.length ? <>
      <p>Inspect a row in Data to follow its foreign keys.</p>
      <table><caption>Foreign keys</caption>
        <thead><tr><th>From</th><th>Table</th><th>To</th></tr></thead>
        <tbody>{page.relations.map((relation, i) => <tr key={i}>
          <td>{relation.columns.join(', ')}</td>
          <td><Button variant="outline" size="sm" onClick={() => follow({ table: relation.target })}>
            {tableName(relation.target)} <ArrowUpRight /></Button></td>
          <td>{relation.targetColumns.join(', ')}</td>
        </tr>)}</tbody>
      </table>
    </> : <p>No foreign keys reported.</p>}
  </div>

  return <>
    <div className="db-line db-paging">
      <Button variant="ghost" size="sm" aria-expanded={editing} disabled={!filterable.length || filters.length >= 16}
        onClick={() => setEditing(!editing)}><FilterIcon />Filter</Button>
      <div className="db-line db-chips">
        {filters.map((filter, i) => <button key={i} className="db-line"
          aria-label={`Remove filter on ${filter.column} ${operators[filter.op]} ${filter.value === '' ? '""' : filter.value ?? ''}`} onClick={() => change({ filters: filters.filter((_, index) => index !== i) })}>
          <span className="db-ellipsis">{filter.column} {operators[filter.op]} {filter.value === '' ? '""' : filter.value}</span><X size={12} />
        </button>)}
      </div>
      <span role="status">{page.rows.length ? `${offset + 1}–${offset + page.rows.length}` : '0 rows'}</span>
      <Button variant="ghost" size="icon" aria-label="Previous page" disabled={!cursors.length}
        onClick={() => update({ query: { ...query, cursor: cursors.at(-1) }, cursors: cursors.slice(0, -1) })}><ChevronLeft /></Button>
      <Button variant="ghost" size="icon" aria-label="Next page" disabled={!page.next}
        onClick={() => update({ query: { ...query, cursor: page.next }, cursors: [...cursors, query.cursor] })}><ChevronRight /></Button>
    </div>
    {editing && <FilterForm columns={filterable} apply={filter => change({ filters: [...filters, filter] })} />}
    {page.warning && <p className="db-warning" role="status">{page.warning}</p>}
    <Grid page={page} query={query} offset={offset} follow={follow} onSort={column => {
      const sort = query.sort?.column === column ? query.sort : undefined
      change({ sort: sort?.descending ? undefined : { column, descending: !!sort } })
    }} />
  </>
}

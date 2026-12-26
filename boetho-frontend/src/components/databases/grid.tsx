import { ArrowDown, ArrowUp, ArrowUpRight, Copy, KeyRound, X } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import type { ReadPage, TablePage } from '../../workbench-model'
import { Button } from '../ui/button'
import { linkedQuery, restricted, tableName, unavailable } from './model'
import { Resize } from './resize'

type Props = {
  page: TablePage
  query: ReadPage
  offset: number
  follow: (query: ReadPage) => void
  onSort: (column: string) => void
}
type Position = { row: number; column: number }

function format(value: string) {
  if (/^\s*[[{]/.test(value)) {
    // Keep large integer IDs and exact decimals intact instead of reserializing JS numbers.
    try {
      JSON.parse(value)
      let depth = 0
      return value.replace(/"(?:\\.|[^"\\])*"|[ \r\n\t]+|[[{]|[\]}]|[:,]/g, token => {
        if (token.startsWith('"')) return token
        if (token === ':') return ': '
        if (token === ']' || token === '}') return '\n' + '  '.repeat(--depth) + token
        if (token === '[' || token === '{') {
          if (++depth > 48) throw new RangeError('Use the raw preview for deeply nested data.')
        }
        else if (token !== ',') return ''
        return token + '\n' + '  '.repeat(depth)
      })
    } catch { /* Plain or truncated text. */ }
  }
  return value
}

function content(value: string | null, detail = false) {
  if (value === null) return <em>NULL</em>
  if (value === '') return <em>""</em>
  if (value === '[masked]' || value === '[binary]') return <em>{value}</em>
  return detail ? format(value) : value.slice(0, 160)
}

const Rows = memo(function Rows({ page }: { page: TablePage }) {
  return <tbody>{page.rows.map((row, i) => <tr key={i}>
    {row.map((value, j) => <td key={j} tabIndex={i || j ? -1 : 0}>{content(value)}</td>)}
  </tr>)}</tbody>
})

function Inspector({ page, offset, position, close, follow, copy }: Pick<Props, 'page' | 'offset' | 'follow'> & {
  position: Position; close: () => void; copy: (value: string) => void
}) {
  const [width, setWidth] = useState(320)
  const selected = useRef<HTMLDivElement>(null)
  const row = page.rows[position.row]
  useEffect(() => {
    selected.current?.focus()
  }, [position])

  return <aside className="db-inspector" style={{ width }} aria-label="Row details">
    <Resize label="Resize row details" width={width} min={240} max={640} reverse resize={setWidth} />
    <div className="db-line db-detail-title">
      <strong>Row {offset + position.row + 1}</strong>
      <Button size="icon" variant="ghost" aria-label="Close row details" title="Close (Esc)" onClick={close}><X /></Button>
    </div>
    <div className="db-scroll">
      {page.columns.map(({ name, type }, index) => {
        const value = row[index]
        const active = index === position.column
        return <div key={name} className="db-field" ref={active ? selected : null} tabIndex={-1}
          role="group" aria-label={name} data-current={active}>
          <div className="db-line">
            <strong>{name}</strong><span>{type}</span>
            {value !== null && !unavailable(value) && <Button size="icon" variant="ghost" title="Copy displayed value without formatting"
              aria-label={`Copy ${name}`} onClick={() => copy(value)}><Copy /></Button>}
          </div>
          <pre>{content(value, true)}</pre>
          {page.relations.filter(relation => relation.columns[0] === name).map((relation, i) => {
            const link = linkedQuery(page, row, relation)
            return <Button key={i} variant="outline" size="sm" disabled={!link} className="db-follow"
              onClick={() => link && follow(link)}><ArrowUpRight />View {tableName(relation.target)} row</Button>
          })}
        </div>
      })}
    </div>
  </aside>
}

export function Grid({ page, query, offset, onSort, follow }: Props) {
  const [position, inspect] = useState<Position>()
  const [widths, setWidths] = useState<number[]>([])
  const [notice, setNotice] = useState('')
  const active = useRef<HTMLTableCellElement | null>(null)
  const sizes = page.columns.map((column, i) => widths[i] ?? Math.max(110, Math.min(260, column.name.length * 8 + 76)))
  const name = tableName(query.table)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2400)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice('Value copied.')
    } catch {
      setNotice('Clipboard unavailable.')
    }
  }

  function close() {
    inspect(undefined)
    active.current?.focus()
  }

  function select(cell: HTMLTableCellElement) {
    const previous = active.current ?? cell.closest('table')?.querySelector<HTMLElement>('td[tabindex="0"]')
    if (previous) previous.tabIndex = -1
    active.current = cell
    cell.tabIndex = 0
  }

  function show(cell: HTMLTableCellElement) {
    select(cell)
    inspect({ row: (cell.parentElement as HTMLTableRowElement).sectionRowIndex, column: cell.cellIndex })
  }

  return <div className="db-results" onKeyDown={event => {
    if (event.key === 'Escape' && position) {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }}>
    <div className="db-scroll">
      <table role="grid" aria-readonly="true" aria-label={`${name} rows`} className="db-grid"
        style={{ width: sizes.reduce((sum, size) => sum + size, 0) }}
        onClick={event => {
          const cell = (event.target as HTMLElement).closest('td')
          if (cell) show(cell)
        }}
        onKeyDown={event => {
          const cell = event.target
          if (!(cell instanceof HTMLTableCellElement) || cell.tagName !== 'TD') return
          const row = (cell.parentElement as HTMLTableRowElement).sectionRowIndex
          const column = cell.cellIndex
          if (event.key === 'Enter') show(cell)
          else if (event.key === 'c' && (event.metaKey || event.ctrlKey)) {
            const value = page.rows[row][column]
            if (value !== null && !unavailable(value)) void copy(value)
          } else {
            const vertical = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
            const horizontal = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
            if (!vertical && !horizontal) return
            const next = event.currentTarget.tBodies[0].rows[row + vertical]?.cells[column + horizontal]
            if (next) {
              select(next)
              next.focus()
            }
          }
          event.preventDefault()
        }}>
        <colgroup>{sizes.map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
        <thead><tr>{page.columns.map((column, i) => {
          const sort = query.sort?.column === column.name ? query.sort : undefined
          const linked = page.relations.some(relation => relation.columns.includes(column.name))
          return <th key={column.name} scope="col" aria-sort={!sort ? 'none' : sort.descending ? 'descending' : 'ascending'}>
            <button className="db-line" disabled={restricted(column)} onClick={() => onSort(column.name)}
              title={`${column.name} · ${column.type}`} aria-label={`Sort by ${column.name}`}>
              {column.primary && <KeyRound size={13} />}<span className="db-ellipsis">{column.name}</span>
              {linked && <ArrowUpRight size={14} />}
              {sort && (sort.descending ? <ArrowDown size={14} /> : <ArrowUp size={14} />)}
            </button>
            <Resize label={`Resize ${column.name}`} width={sizes[i]} min={80} max={640}
              resize={size => setWidths(sizes.with(i, size))} />
          </th>
        })}</tr></thead>
        <Rows page={page} />
      </table>
      {!page.rows.length && <p className="db-message" role="status">
        {query.filters?.length ? 'No rows match these filters.' : offset ? 'No more rows.' : 'This table is empty.'}
      </p>}
    </div>
    {position && <Inspector page={page} offset={offset} position={position} close={close} follow={follow} copy={copy} />}
    {notice && <button className="db-copy-status" onClick={() => setNotice('')}><span role="status">{notice}</span> ×</button>}
  </div>
}

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Columns2, Grid2X2, LayoutGrid, Square, SquareTerminal } from 'lucide-react'
import type { Application, Desktop, Log, ProcessStatus } from '../model'
import { logLayouts } from '../workspace-view'
import type { LogLayout } from '../workspace-view'
import { Button } from './ui/button'

const layouts = {
  1: { label: '1 terminal', Icon: Square },
  2: { label: '2 terminals', Icon: Columns2 },
  4: { label: '4 terminals', Icon: Grid2X2 },
  6: { label: '6 terminals', Icon: LayoutGrid },
}
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function timeLabel(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date)
}

function sameEntries(current: Log[], next: Log[]) {
  return current.length === next.length && current.every((entry, index) => {
    const other = next[index]
    return entry.time === other.time && entry.stream === other.stream && entry.message === other.message
  })
}

function LiveStatus({ status }: { status?: ProcessStatus }) {
  if (status?.status === 'running') return <span className="status live"><span aria-hidden="true" />Live</span>
  if (!status || status.status === 'stopped') return <span className="status"><span aria-hidden="true" />Stopped</span>
  const label = { starting: 'Starting', failed: 'Failed', conflict: 'Port in use' }[status.status]
  return <span className={'status ' + status.status}><span aria-hidden="true" />{label}</span>
}

function LogOutput({ desktop, application }: { desktop: Desktop; application?: Application }) {
  const [entries, setEntries] = useState<Log[]>([])
  const [readFailed, setReadFailed] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const followOutput = useRef(true)
  const id = application?.id

  useEffect(() => {
    if (id === undefined) return
    let active = true
    let reading = false
    const applicationId = id
    async function read() {
      if (reading) return
      reading = true
      try {
        const result = await desktop.getLogs(applicationId)
        if (active) {
          setEntries((current) => sameEntries(current, result) ? current : result)
          setReadFailed(false)
        }
      } catch {
        if (active) setReadFailed(true)
      } finally {
        reading = false
      }
    }
    void read()
    const interval = window.setInterval(() => void read(), 900)
    return () => { active = false; window.clearInterval(interval) }
  }, [desktop, id])

  useEffect(() => {
    if (followOutput.current && body.current) body.current.scrollTop = body.current.scrollHeight
  }, [entries])

  return (
    <div
      ref={body}
      className="logs-body"
      tabIndex={0}
      role="region"
      aria-label={application ? application.name + ' output' : 'Process output'}
      onScroll={(event) => {
        const element = event.currentTarget
        followOutput.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40
      }}
    >
      {readFailed && <p className="log-empty">Output is temporarily unavailable. Retrying…</p>}
      {entries.length ? entries.map((entry, index) => (
        <div className={'log-line log-' + entry.stream} key={entry.time + '-' + index}>
          <time>{timeLabel(entry.time)}</time>
          <span>{entry.message}</span>
        </div>
      )) : !readFailed && (
        <p className="log-empty"><span aria-hidden="true">$</span> {application ? 'Waiting for process output.' : 'Add an application to see its output here.'}</p>
      )}
    </div>
  )
}

export function LogPanel({
  desktop,
  applications,
  selectedId,
  onSelect,
  status,
  expanded,
  layout,
  onLayout,
}: {
  desktop: Desktop
  applications: Application[]
  selectedId?: number
  onSelect: (id: number) => void
  status: Record<string, ProcessStatus>
  expanded: boolean
  layout: LogLayout
  onLayout: (layout: LogLayout) => void
}) {
  const [page, setPage] = useState(0)
  const lastPage = Math.max(0, Math.ceil(applications.length / layout) - 1)
  const currentPage = Math.min(page, lastPage)
  const offset = currentPage * layout
  const visible = applications.slice(offset, offset + layout)
  const selected = applications.find((app) => app.id === selectedId)
  const grid = layout !== 1 && applications.length > 0

  return (
    <section className={expanded ? 'panel logs-panel logs-expanded' : 'panel logs-panel'} aria-labelledby="logs-heading">
      <div className="panel-heading logs-heading">
        <div className="heading-with-icon"><SquareTerminal size={16} /><h2 id="logs-heading">Live logs</h2></div>
        {applications.length > 0 && (
          <div className="logs-tools">
            {!grid && selected && <LiveStatus status={status[selected.id]} />}
            {!grid && (
              <select aria-label="Application logs" className="compact-select" value={selectedId ?? ''} onChange={(event) => onSelect(Number(event.target.value))}>
                {applications.map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}
              </select>
            )}
            <div className="log-layout" role="group" aria-label="Terminal layout">
              {logLayouts.map((count) => {
                const { label, Icon } = layouts[count]
                return (
                  <Button
                    key={count}
                    variant="ghost"
                    size="icon"
                    title={label}
                    aria-label={label}
                    aria-pressed={layout === count}
                    onClick={() => { setPage(0); onLayout(count) }}
                  >
                    <Icon />{count}
                  </Button>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {grid ? (
        <>
          <div className="log-grid" data-layout={layout}>
            {visible.map((app) => (
              <section className="log-tile" aria-label={app.name + ' terminal'} key={app.id}>
                <div className="log-tile-heading"><h3>{app.name}</h3><LiveStatus status={status[app.id]} /></div>
                <LogOutput desktop={desktop} application={app} />
              </section>
            ))}
          </div>
          {lastPage > 0 && (
            <div className="log-pagination" aria-label="Terminal pages">
              <span role="status">{offset + 1}–{offset + visible.length} of {applications.length} terminals</span>
              <Button variant="ghost" size="icon" aria-label="Previous terminals" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft /></Button>
              <Button variant="ghost" size="icon" aria-label="Next terminals" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight /></Button>
            </div>
          )}
        </>
      ) : <LogOutput key={selected?.id ?? 'empty'} desktop={desktop} application={selected} />}
    </section>
  )
}

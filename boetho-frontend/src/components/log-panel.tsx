import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Columns2, Grid2X2, LayoutGrid, Square, SquareTerminal } from 'lucide-react'
import type { Application, Desktop, Log, ProcessStatus } from '../model'
import { logLayouts } from '../workspace-view'
import type { LogLayout } from '../workspace-view'
import { Button } from './ui/button'
import { preferredEditor } from './tools/favorites'
import { errorText } from '../model'

const layouts = {
  1: { label: '1 stream', Icon: Square },
  2: { label: '2 streams', Icon: Columns2 },
  4: { label: '4 streams', Icon: Grid2X2 },
  6: { label: '6 streams', Icon: LayoutGrid },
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

function LogOutput({ desktop, application, root }: { desktop: Desktop; application?: Application; root?: string }) {
  const [editorError, setEditorError] = useState('')
  function link(message: string) {
    if (!root || !application) return message
    const offset = message.indexOf(root)
    const match = offset === -1
      ? /(?:^|[\s(])(?:file:\/\/)?((?:[A-Za-z]:)?[^\s():]+\.(?:php|[cm]?[jt]sx?|vue|svelte|css|scss))[:(](\d+)\)?/i.exec(message)
      : /^(.{1,4096}?\.(?:php|[cm]?[jt]sx?|vue|svelte|css|scss))[:(](\d+)\)?/i.exec(message.slice(offset))
    if (!match) return message
    const [, file, line] = match
    const at = Math.max(offset, 0) + match.index
    const start = at + match[0].indexOf(file)
    return <>{message.slice(0, start)}<button className="log-file" title="Open in editor" onClick={() => {
      setEditorError('')
      void desktop.runTool(root, application.id, { kind: 'editor', editor: preferredEditor(), file, line: Number(line) })
        .catch(e => setEditorError(errorText(e)))
    }}>{message.slice(start, at + match[0].length)}</button>{message.slice(at + match[0].length)}</>
  }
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
          <span>{link(entry.message)}</span>
        </div>
      )) : !readFailed && (
        <p className="log-empty"><span aria-hidden="true">$</span> {application ? 'Waiting for process output.' : 'Add an application to see its output here.'}</p>
      )}
      {editorError && <p role="alert">{editorError}</p>}
    </div>
  )
}

export function LogPanel({
  desktop,
  root,
  applications,
  selectedId,
  onSelect,
  status,
  expanded,
  layout,
  onLayout,
}: {
  desktop: Desktop
  root?: string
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
        <div className="heading-with-icon"><SquareTerminal size={16} /><h2 id="logs-heading">Live logs · Read only</h2></div>
        {applications.length > 0 && (
          <div className="logs-tools">
            {!grid && selected && <LiveStatus status={status[selected.id]} />}
            {!grid && (
              <select aria-label="Application logs" className="compact-select" value={selectedId ?? ''} onChange={(event) => onSelect(Number(event.target.value))}>
                {applications.map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}
              </select>
            )}
            <div className="log-layout" role="group" aria-label="Stream layout">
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
              <section className="log-tile" aria-label={app.name + ' stream'} key={app.id}>
                <div className="log-tile-heading"><h3>{app.name}</h3><LiveStatus status={status[app.id]} /></div>
                <LogOutput desktop={desktop} root={root} application={app} />
              </section>
            ))}
          </div>
          {lastPage > 0 && (
            <div className="log-pagination" aria-label="Stream pages">
              <span role="status">{offset + 1}–{offset + visible.length} of {applications.length} streams</span>
              <Button variant="ghost" size="icon" aria-label="Previous streams" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft /></Button>
              <Button variant="ghost" size="icon" aria-label="Next streams" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight /></Button>
            </div>
          )}
        </>
      ) : <LogOutput key={selected?.id ?? 'empty'} desktop={desktop} root={root} application={selected} />}
    </section>
  )
}

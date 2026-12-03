import { useEffect, useRef, useState } from 'react'
import { SquareTerminal } from 'lucide-react'
import type { Application, Desktop, Log, ProcessStatus } from '../model'

function timeLabel(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour12: false })
}

export function LogPanel({
  desktop,
  applications,
  selectedId,
  onSelect,
  running,
  expanded,
}: {
  desktop: Desktop
  applications: Application[]
  selectedId?: number
  onSelect: (id: number) => void
  running?: ProcessStatus
  expanded: boolean
}) {
  const [data, setData] = useState<{ id: number; entries: Log[] }>()
  const body = useRef<HTMLDivElement>(null)
  const followOutput = useRef(true)
  const entries = data?.id === selectedId ? data?.entries : undefined

  useEffect(() => {
    if (selectedId === undefined) return
    let active = true
    let reading = false
    const id = selectedId
    async function read() {
      if (reading) return
      reading = true
      try {
        const result = await desktop.getLogs(id)
        if (active) setData({ id, entries: result })
      } catch {
        // Keep recent output visible if a single poll fails.
      } finally {
        reading = false
      }
    }
    followOutput.current = true
    void read()
    const interval = window.setInterval(() => void read(), 900)
    return () => { active = false; window.clearInterval(interval) }
  }, [desktop, selectedId])

  useEffect(() => {
    if (followOutput.current && body.current) {
      body.current.scrollTop = body.current.scrollHeight
    }
  }, [entries])

  return (
    <section className={expanded ? 'panel logs-panel logs-expanded' : 'panel logs-panel'} aria-labelledby="logs-heading">
      <div className="panel-heading logs-heading">
        <div className="heading-with-icon"><SquareTerminal size={16} /><h2 id="logs-heading">Live logs</h2></div>
        <div className="logs-tools">
          {running?.status === 'running' && <span className="status live"><span />Live</span>}
          {applications.length > 0 && (
            <label className="sr-only" htmlFor="log-app">Application logs</label>
          )}
          {applications.length > 0 && (
            <select id="log-app" className="compact-select" value={selectedId ?? ''} onChange={(event) => onSelect(Number(event.target.value))}>
              {applications.map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}
            </select>
          )}
        </div>
      </div>
      <div
        ref={body}
        className="logs-body"
        tabIndex={0}
        aria-label="Process output"
        onScroll={(event) => {
          const element = event.currentTarget
          followOutput.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40
        }}
      >
        {entries?.length ? entries.map((entry, index) => (
          <div className={'log-line log-' + entry.stream} key={entry.time + '-' + index}>
            <time>{timeLabel(entry.time)}</time>
            <span>{entry.message}</span>
          </div>
        )) : (
          <p className="log-empty"><span>$</span> {selectedId === undefined ? 'Add an application to see its output here.' : 'Start this application to see its output here.'}</p>
        )}
      </div>
    </section>
  )
}

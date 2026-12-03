import { FileCode2, FolderOpen, Play, Square, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { errorText } from '../model'
import type { Desktop, Log } from '../model'
import { Modal } from './dialog'
import { EnvironmentEditor } from './environment-editor'
import { Button } from './ui/button'
import '../service.css'

type BackendStatus = Awaited<ReturnType<Desktop['getBackendStatus']>>
type Action = 'choose' | 'start' | 'stop'

const statusLabels: Record<BackendStatus['state'], string> = {
  stopped: 'Stopped',
  starting: 'Starting',
  running: 'Running',
  external: 'Running outside Boetho',
  conflict: 'Port in use',
  failed: 'Failed',
}

export function BackendServicePanel({
  desktop,
  onClose,
}: {
  desktop: Desktop
  onClose: () => void
}) {
  const [status, setStatus] = useState<BackendStatus>()
  const [logs, setLogs] = useState<Log[]>([])
  const [selectedFolder, setSelectedFolder] = useState<string>()
  const [envFolder, setEnvFolder] = useState<string>()
  const [action, setAction] = useState<Action>()
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const logOutput = useRef<HTMLDivElement>(null)
  const followOutput = useRef(true)
  const folder = selectedFolder ?? status?.folder
  const canStop = status?.state === 'starting' || status?.state === 'running'
  const canStart = status && !canStop && status.state !== 'external'

  useEffect(() => {
    let active = true
    let reading = false

    async function refresh() {
      if (reading) return
      reading = true
      try {
        const [current, entries] = await Promise.all([desktop.getBackendStatus(), desktop.getBackendLogs()])
        if (active) {
          setStatus(current)
          setLogs(entries.slice(-200))
          setReadError('')
        }
      } catch (failure) {
        if (active) setReadError(errorText(failure))
      } finally {
        reading = false
      }
    }

    void refresh()
    const timer = window.setInterval(() => void refresh(), 1000)
    return () => { active = false; window.clearInterval(timer) }
  }, [desktop])

  useEffect(() => {
    if (followOutput.current && logOutput.current) {
      logOutput.current.scrollTop = logOutput.current.scrollHeight
    }
  }, [logs])

  async function perform(next: Action) {
    setAction(next)
    setError('')
    try {
      if (next === 'choose') {
        const chosen = await desktop.selectBackendFolder()
        if (chosen !== null) setSelectedFolder(chosen)
      } else if (next === 'start' && folder) {
        await desktop.startBackend(folder)
        setStatus(await desktop.getBackendStatus())
      } else if (next === 'stop') {
        await desktop.stopBackend()
        setStatus(await desktop.getBackendStatus())
      }
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setAction(undefined)
    }
  }

  if (envFolder) {
    return <EnvironmentEditor desktop={desktop} workspacePath={envFolder} projectPath={envFolder} onClose={() => setEnvFolder(undefined)} />
  }

  return (
    <Modal
      title="Boetho backend"
      description="Manage the local Laravel API that powers sign-in and workspaces."
      onClose={onClose}
    >
      <section className="service-form" aria-label="Backend service">
        <div className="service-toolbar">
          <p className="mono service-address">127.0.0.1:8090</p>
          <p className={'status service-status ' + (status?.state === 'external' ? 'running' : status?.state ?? '')} role="status">
            <span aria-hidden="true" /> {status ? statusLabels[status.state] : 'Checking…'}
          </p>
        </div>
        {status?.message && <p className="service-muted">{status.message}</p>}
        <div className="service-folder">
          <div>
            <p className="service-label">Laravel folder</p>
            <p className="service-path mono" title={folder ?? undefined}>{folder ?? 'Choose the Boetho Laravel folder.'}</p>
          </div>
          <div className="service-folder-actions">
            {folder && (
              <Button variant="outline" size="sm" disabled={Boolean(action)} onClick={() => setEnvFolder(folder)}>
                <FileCode2 /> Edit .env
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={Boolean(action) || canStop} onClick={() => void perform('choose')}>
              <FolderOpen /> {action === 'choose' ? 'Opening…' : 'Choose folder'}
            </Button>
          </div>
        </div>
        {(error || readError) && <p className="form-error service-error" role="alert">{error || readError}</p>}
        <section className="service-logs" aria-label="Backend logs">
          <h3><SquareTerminal size={16} aria-hidden="true" /> Backend logs</h3>
          <div
            ref={logOutput}
            className="service-log-output"
            role="region"
            aria-label="Backend output"
            tabIndex={0}
            onScroll={(event) => {
              const output = event.currentTarget
              followOutput.current = output.scrollHeight - output.scrollTop - output.clientHeight < 32
            }}
          >
            {logs.length ? logs.map((log, index) => (
              <p className={'log-' + log.stream} key={log.time + '-' + index}>{log.message}</p>
            )) : <p className="service-log-empty">Startup messages appear here when Boetho runs the API.</p>}
          </div>
        </section>
        <div className="modal-actions service-actions">
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {canStop ? (
            <Button variant="outline" disabled={Boolean(action)} onClick={() => void perform('stop')}>
              <Square /> {action === 'stop' ? 'Stopping…' : 'Stop backend'}
            </Button>
          ) : (
            <Button disabled={Boolean(action) || !canStart || !folder} onClick={() => void perform('start')}>
              <Play /> {action === 'start' ? 'Starting…' : 'Start backend'}
            </Button>
          )}
        </div>
      </section>
    </Modal>
  )
}

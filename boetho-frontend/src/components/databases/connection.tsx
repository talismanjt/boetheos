import { Database, FileKey, FolderOpen, ShieldCheck, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DatabaseEngine } from '../../database-presets'
import type { Desktop, Workspace } from '../../model'
import type { ConnectionInput } from '../../workbench-model'
import { Button } from '../ui/button'
import { databaseError, engines } from './model'

type Props = {
  desktop: Desktop
  workspace: Workspace
  serviceId?: number
  connecting: boolean
  error: string
  connect: (input: ConnectionInput) => void
  stop: () => void
}

function defaults(engine: DatabaseEngine): ConnectionInput {
  return engine === 'sqlite' ? { engine, database: '' }
    : { engine, database: '', host: '127.0.0.1', port: engine === 'pgsql' ? 5432 : 3306, user: '' }
}

export function ConnectionForm(props: Props) {
  const { desktop, workspace, connecting, connect, stop } = props
  const [review, setReview] = useState(props.serviceId !== undefined)
  const [serviceId, setServiceId] = useState(props.serviceId ?? workspace.applications[0]?.id)
  const service = workspace.applications.find(app => app.id === serviceId)
  const [filename, setFilename] = useState('.env')
  const [variants, setVariants] = useState<string[]>([])
  const [draft, setDraft] = useState<ConnectionInput>(() => defaults('pgsql'))
  const [previewed, setPreviewed] = useState(false)
  const [manualPassword, setManualPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stored = !!draft.filename && !!draft.revision
  const project = review ? service?.path : undefined

  useEffect(() => {
    if (!project) return
    let current = true
    desktop.listEnvVariants(workspace.path, project).then(files => {
      if (current) setVariants(files.filter(name => name !== '.env' && !/\.(example|sample|template)(?:\.|$)/i.test(name)))
    }).catch(() => { if (current) setError('Could not list environment files. Check the service folder.') })
    return () => { current = false }
  }, [desktop, workspace.path, project])

  function reset(nextReview: boolean, nextId = serviceId) {
    if (!nextReview || serviceId !== nextId) setVariants([])
    setReview(nextReview)
    setServiceId(nextId)
    setFilename('.env')
    setPreviewed(false)
    setDraft(defaults('pgsql'))
    setError('')
    setPassword('')
    setManualPassword(false)
  }

  async function preview() {
    if (!service) return
    setBusy(true)
    setError('')
    setPassword('')
    setManualPassword(false)
    setDraft(defaults('pgsql'))
    try {
      const input = await desktop.dbPreview(workspace.path, service.id, filename)
      setDraft(input)
    } catch (reason) {
      setError(`${databaseError(reason)} Enter the connection details manually below.`)
    } finally {
      setPreviewed(true)
      setBusy(false)
    }
  }

  // Editing any target field invalidates the file reference, even if the edit is later undone.
  function edit(fields: Partial<ConnectionInput>) {
    const base = fields.engine ? defaults(fields.engine) : draft
    setDraft({ ...base, ...fields, filename: undefined, revision: undefined })
    setPassword('')
  }

  async function choose() {
    setBusy(true)
    setError('')
    try {
      const file = await desktop.dbChoose(workspace.path, review ? serviceId : undefined)
      if (file) edit({ database: file })
    } catch (reason) {
      setError(databaseError(reason))
    } finally {
      setBusy(false)
    }
  }

  const sqlite = draft.engine === 'sqlite'
  const useFile = stored && !manualPassword && !sqlite
  return <form className="db-setup" autoComplete="off" onSubmit={event => {
    event.preventDefault()
    if (busy || connecting || (review && (!previewed || !service))) return
    setError('')
    connect({
      ...draft,
      serviceId: review ? serviceId : undefined,
      filename: useFile ? draft.filename : undefined,
      revision: useFile ? draft.revision : undefined,
      password: useFile || sqlite ? undefined : password,
    })
    setPassword('')
  }}>
    <div className="db-line db-intro">
      <ShieldCheck size={18} /><strong>Read only</strong>
      <span>Local connections · Session-only credentials · Shells have separate permissions.</span>
    </div>
    <fieldset disabled={busy || connecting}>
      <div className="db-line db-modes">
        <Button type="button" variant={review ? 'ghost' : 'outline'} aria-pressed={!review} onClick={() => reset(false)}>
          <Database /> Add local connection
        </Button>
        <Button type="button" variant={review ? 'outline' : 'ghost'} aria-pressed={review} onClick={() => reset(true)}>
          <FileKey /> Review project settings
        </Button>
      </div>
      {review && <div className="db-fields db-source">
        <label>Service
          <select value={service?.id ?? ''} onChange={e => reset(true, Number(e.target.value))}>
            {!service && <option value="" disabled>Choose a saved service</option>}
            {workspace.applications.map(app => <option key={app.id} value={app.id}>{app.name} · {app.path}</option>)}
          </select>
        </label>
        <label>Environment file
          <select value={filename} disabled={!service} onChange={e => { reset(true); setFilename(e.target.value) }}>
            {['.env', ...variants].map(file => <option key={file}>{file}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" disabled={!service} onClick={preview}>Preview settings</Button>
        {!workspace.applications.length && <p className="db-wide">Save a service first, or add a local connection.</p>}
      </div>}
      {(!review || (previewed && service)) && <>
        <div className="db-fields">
          <label>Engine
            <select value={draft.engine} onChange={e => edit({ engine: e.target.value as DatabaseEngine })}>
              {Object.entries(engines).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {sqlite ? <div className="db-line">
            <Button type="button" variant="outline" onClick={choose}><FolderOpen /> Choose file</Button>
            <span className="db-path">{draft.database || 'Existing SQLite file'}</span>
          </div> : <>
            <label>Database<input required value={draft.database} onChange={e => edit({ database: e.target.value })} /></label>
            <label>Host<input required value={draft.host ?? ''} onChange={e => edit({ host: e.target.value })} /></label>
            <label>Port<input type="number" min="1" max="65535" required value={draft.port ?? ''}
              onChange={e => edit({ port: Number(e.target.value) || undefined })} /></label>
            <label>User<input required value={draft.user ?? ''} onChange={e => edit({ user: e.target.value })} /></label>
            <div>
              {stored && <label className="db-line db-check">
                <input type="checkbox" checked={useFile} onChange={e => { setManualPassword(!e.target.checked); setPassword('') }} />
                Use password from {filename}
              </label>}
              {!useFile && <label>Password (optional)<input type="password" autoComplete="new-password"
                value={password} onChange={e => setPassword(e.target.value)} /></label>}
            </div>
          </>}
        </div>
        <p className="db-help">{sqlite ? `Folder: ${project ?? workspace.path}`
          : 'Verify the target before connecting. A local port may forward to production.'}</p>
      </>}
    </fieldset>
    {(error || props.error) && <p role="alert" className="db-error">{error || props.error}</p>}
    {connecting ? <div className="db-line"><span role="status">Testing connection…</span>
      <Button type="button" variant="outline" onClick={stop}><Square /> Stop</Button></div>
      : (!review || (previewed && service)) && <div className="db-line">
        <Button type="submit" disabled={busy || (sqlite && !draft.database)}>Test connection</Button>
        <span className="db-help">Opens the browser if the test succeeds.</span>
      </div>}
  </form>
}

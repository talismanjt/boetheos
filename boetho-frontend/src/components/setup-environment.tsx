import { useEffect, useState } from 'react'
import { setupProjects } from '../environment-form'
import type { Application, Desktop, Workspace } from '../model'
import { Button } from './ui/button'
import './setup-environment.css'

type Props = {
  desktop: Desktop
  workspace: Workspace
  applications: Application[]
  siteId?: number
  onContinue: (changes: string[]) => void
  onBusy: (busy: boolean) => void
  onDirty: (dirty: boolean) => void
}

type Project = Awaited<ReturnType<typeof setupProjects>>[number]
type FileReview = {
  project: Project
  name: string
  label: string
  status: 'Pending' | 'Saved' | 'Skipped' | 'Failed'
  selected: string[]
  message?: string
  revision?: string | null
  templateRevision?: string
  review?: Awaited<ReturnType<Desktop['setupEnvSafety']>>['review']
}

const variants = ['.env.local', '.env.development', '.env.development.local']

async function inspect(desktop: Desktop, root: string, project: Project, name: string, label: string): Promise<FileReview> {
  const { folder, targets } = project
  const file = { project, name, label, selected: [] }
  try {
    const { allowed, reason, revision, templateRevision, review } = await desktop.setupEnvSafety(root, folder, name, targets)
    if (!allowed || !review) {
      return { ...file, status: revision === null ? 'Skipped' : 'Pending', message: reason }
    }
    if (review.blocked) {
      return { ...file, status: 'Pending', message: review.warnings.join(' ') || 'No unambiguous template keys. Review the example manually.' }
    }
    return { ...file, revision, templateRevision, review, status: revision && !review.changes.length ? 'Skipped' : 'Pending' }
  } catch {
    return { ...file, status: 'Failed', message: 'Could not read this file. Check its format, links and permissions, then reload.' }
  }
}

function summary(file: FileReview) {
  const keys = file.status === 'Saved' && file.selected.length ? `: ${file.selected.join(', ')}` : ''
  return `${file.status} ${file.label}${keys}`
}

export function SetupEnvironment({ desktop, workspace, applications, siteId, onContinue, onBusy, onDirty }: Props) {
  // Keep the reviewed catalog snapshot stable across parent renders. A fresh
  // setup mounts a new step; never regenerate proposals under an edited draft.
  const [snapshot] = useState(() => ({ root: workspace.path, applications }))
  const [loadedSite, setLoadedSite] = useState(siteId)
  const [files, setFiles] = useState<FileReview[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [focusFile, setFocusFile] = useState<FileReview>()
  const dirty = Boolean(files?.some(file => file.status !== 'Saved' && file.selected.length))
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { root, applications } = snapshot
      const projects = await setupProjects(root, applications, siteId, desktop)
      const result: FileReview[] = []
      for (const project of projects) {
        if (cancelled) return
        const folder = project.folder
        const relative = folder.slice(projects[0].folder.length).replace(/^[/\\]/, '')
        const names = await desktop.listEnvVariants(root, folder).catch((): string[] => [])
        const targets = ['.env', ...variants.filter(name => names.includes(name))]
        for (const name of targets) {
          if (cancelled) return
          const label = relative ? `${relative}/${name}` : name
          result.push(await inspect(desktop, root, project, name, label))
        }
      }
      if (cancelled) return
      setLoadedSite(siteId)
      setFiles(current => {
        const saved = new Map(current?.filter(file => file.status === 'Saved').map(file => [file.label, file]))
        return result.map(file => {
          const prior = saved.get(file.label)
          return prior ? { ...prior, project: file.project, message: 'Live page selection changed. Recheck any saved origins manually.' } : file
        })
      })
    }
    void load()
    return () => { cancelled = true }
  }, [desktop, snapshot, siteId])

  function replace(file: FileReview, next: FileReview) {
    setFiles(current => current?.map(item => item === file ? next : item) ?? null)
    if (next.status !== file.status || next.review !== file.review) setFocusFile(next)
  }

  async function update(file: FileReview, action: 'save' | 'reload') {
    if (busy) return
    setBusy(true)
    onBusy(true)
    setNotice(`${action === 'save' ? 'Saving' : 'Reloading'} ${file.label}…`)
    try {
      if (action === 'reload') {
        const next = await inspect(desktop, snapshot.root, file.project, file.name, file.label)
        replace(file, next)
        setNotice(summary(next))
      } else if (file.review && file.revision !== undefined) {
        await desktop.saveSetupEnv(snapshot.root, file.project.folder, file.selected, file.revision,
          file.name, file.project.targets, file.templateRevision)
        const saved: FileReview = { ...file, status: 'Saved', review: undefined, message: undefined }
        replace(file, saved)
        setNotice(summary(saved))
      }
    } catch {
      const message = 'Could not save. Check Git ignore rules and permissions. If the file changed, reload before retrying.'
      replace(file, { ...file, status: 'Failed', message })
      setNotice(`Failed ${file.label}. ${message}`)
    } finally {
      onBusy(false)
      setBusy(false)
    }
  }

  if (!files || loadedSite !== siteId) return <p role="status">Checking local environment files…</p>
  return (
    <div className="setup-env">
      <p>Choose local changes and save each file separately. Existing values stay hidden. Review leaves unsaved files untouched.</p>
      <div className="setup-env-list" role="region" aria-label="Local development files" tabIndex={0}>
        {files.map((file, index) => {
          const { project, status, selected, review, label } = file
          const template = file.revision === null
          const actionable = review && (template || review.changes.length > 0)
          const skipped = status === 'Skipped'
          const first = files[index - 1]?.project !== project
          return (
            <section key={label} aria-label={label}>
              {first && <h3>{index === 0 ? 'Workspace root' : label.slice(0, -file.name.length - 1)}</h3>}
              {first && files[index + 1]?.project === project &&
                <p className="setup-env-warning">Development variants can override .env. Check which file your framework loads.</p>}
              <div className="setup-env-heading">
                <strong className="mono">{file.name}</strong>
                <span tabIndex={-1} aria-label={`${label}: ${status}`}
                  ref={file === focusFile ? node => { node?.focus(); setFocusFile(undefined) } : undefined}>{status}</span>
              </div>
              {file.message && <p className={skipped ? '' : 'setup-env-warning'}>{file.message}</p>}
              {review && <>
                {template && <p>Copy keys only from .env.example. All unchecked values will be blank, including secrets.</p>}
                <details>
                  <summary>{review.keys.length} {template ? 'template' : 'masked'} keys</summary>
                  <p className="mono">{review.keys.join(', ') || 'No keys found.'}</p>
                </details>
                {review.warnings.map(warning => <p key={warning} className="setup-env-warning">{warning}</p>)}
                {!actionable && <p>No local changes to suggest.</p>}
                {!skipped && review.changes.map(({ key, value }) => (
                  <label key={key}>
                    <input type="checkbox" checked={selected.includes(key)} disabled={busy}
                      onChange={event => replace(file, {
                        ...file, selected: event.target.checked ? [...selected, key] : selected.filter(item => item !== key),
                      })} />
                    <span className="mono">{key}</span>
                    <span className="mono">{value}</span>
                  </label>
                ))}
              </>}
              {status === 'Saved' ? <p>{selected.join(', ') || 'Created with blank values.'}</p> :
                <div className="setup-env-buttons">
                  {(!review || status === 'Failed') && <Button type="button" size="sm" variant="outline" disabled={busy}
                    onClick={() => update(file, 'reload')}>{selected.length ? 'Discard and reload' : 'Reload'}</Button>}
                  {(!skipped || actionable) && <Button type="button" size="sm" variant="ghost" disabled={busy}
                    onClick={() => replace(file, { ...file, status: skipped ? 'Pending' : 'Skipped', selected: [] })}>
                    {skipped ? 'Revisit' : selected.length ? 'Discard and skip' : 'Skip'}
                  </Button>}
                  {actionable && !skipped && <Button type="button" size="sm" variant="outline"
                    disabled={busy || (!template && !selected.length)} onClick={() => update(file, 'save')}>
                    {status === 'Failed' ? 'Retry save' : template ? 'Create .env' : `Save ${file.name}`}
                  </Button>}
                </div>}
            </section>
          )
        })}
      </div>
      <p role="status">{notice}</p>
      {dirty && !busy && <p>Save or discard selected changes before continuing.</p>}
      <div className="modal-actions">
        <Button type="button" disabled={busy || dirty} onClick={() => onContinue(files.map(summary))}>Review setup</Button>
      </div>
    </div>
  )
}

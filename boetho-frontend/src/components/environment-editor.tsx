import { Braces, ChevronLeft, ChevronRight, Database, Eye, EyeOff, FileCode2, List, Plus, RefreshCw, Save, Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { environmentSource, mergeEnvironmentSuggestions, parseEnvironment, textareaSource, validEnvironmentVariable } from '../environment-form'
import { databaseSuggestions } from '../database-presets'
import type { DatabaseEngine } from '../database-presets'
import type { EnvironmentEdits, EnvironmentVariable } from '../environment-form'
import { errorText } from '../model'
import type { Desktop } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'
import '../service.css'
import '../workspace-tools.css'

type EnvironmentFile = Awaited<ReturnType<Desktop['readEnvVariant']>>
type Addition = EnvironmentVariable & { id: number }
type View = 'form' | 'text'

const pageSize = 24

export function EnvironmentEditor({
  desktop,
  workspacePath,
  projectPath,
  onClose,
}: {
  desktop: Desktop
  workspacePath: string
  projectPath: string
  onClose: () => void
}) {
  const editorId = useId()
  const additionId = useRef(0)
  const [file, setFile] = useState<EnvironmentFile>()
  const [draft, setDraft] = useState('')
  const [edits, setEdits] = useState<EnvironmentEdits>({})
  const [additions, setAdditions] = useState<Addition[]>([])
  const [view, setView] = useState<View>('form')
  const [reveal, setReveal] = useState(false)
  const [page, setPage] = useState(0)
  const [selectedFile, setSelectedFile] = useState('.env')
  const [variants, setVariants] = useState<string[]>([])
  const [variantListError, setVariantListError] = useState('')
  const [pendingFile, setPendingFile] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [frameworkState, setFrameworkState] = useState<{ projectPath: string; value: 'laravel' | null }>()
  const framework = frameworkState?.projectPath === projectPath ? frameworkState.value : undefined
  const [databaseOpen, setDatabaseOpen] = useState(false)
  const [databaseEngine, setDatabaseEngine] = useState<DatabaseEngine>('sqlite')
  const [databaseChoices, setDatabaseChoices] = useState<Record<string, 'current' | 'suggested'>>({})

  const parsedDraft = useMemo(() => parseEnvironment(draft), [draft])
  const parsed = parsedDraft
  const composed = view === 'text' ? draft : environmentSource(parsedDraft, edits, additions)
  const dirty = file && composed !== (file.content ?? '')
  const readOnly = !file || saving || loading

  const rows = [
    ...additions.map((entry) => ({ ...entry, line: undefined })),
    ...parsed.entries.flatMap((entry) => {
      const value = edits[entry.line] === undefined ? entry : edits[entry.line]
      return value ? [{ ...value, id: undefined, line: entry.line }] : []
    }),
  ]
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const firstRow = pageIndex * pageSize
  const invalid = view === 'form' && rows.some((entry) => !validEnvironmentVariable(entry))

  useEffect(() => {
    let active = true
    void desktop.listEnvVariants(workspacePath, projectPath)
      .then((result) => { if (active) { setVariants(result); setVariantListError('') } })
      .catch((failure: unknown) => { if (active) setVariantListError(errorText(failure)) })
    return () => { active = false }
  }, [desktop, workspacePath, projectPath, reload])

  useEffect(() => {
    let active = true
    void desktop.readEnvVariant(workspacePath, projectPath, selectedFile)
      .then((result) => {
        if (!active) return
        setFile(result)
        setDraft(result.content ?? '')
        setEdits({})
        setAdditions([])
        setPage(0)
      })
      .catch((failure: unknown) => { if (active) setError(errorText(failure)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [desktop, workspacePath, projectPath, selectedFile, reload])

  useEffect(() => {
    let active = true
    void desktop.detectProjectFramework(workspacePath, projectPath)
      .then((value) => { if (active) setFrameworkState({ projectPath, value }) })
      .catch(() => { if (active) setFrameworkState({ projectPath, value: null }) })
    return () => { active = false }
  }, [desktop, workspacePath, projectPath])

  function selectFile(name: string) {
    setPendingFile(undefined)
    if (name === selectedFile) return
    setFile(undefined)
    setDraft('')
    setEdits({})
    setAdditions([])
    setLoading(true)
    setError('')
    setNotice('')
    setSelectedFile(name)
    setReveal(false)
    setView('form')
    setPage(0)
    setConfirmDiscard(false)
  }

  function refresh() {
    setPendingFile(undefined)
    setFile(undefined)
    setLoading(true)
    setError('')
    setNotice('')
    setConfirmDiscard(false)
    setReload((current) => current + 1)
  }

  function edited() {
    setNotice('')
    setConfirmDiscard(false)
  }

  function applyDatabaseSuggestions() {
    const merged = mergeEnvironmentSuggestions(composed, databaseSuggestions[databaseEngine], databaseChoices)
    if (merged.conflicts.length) return
    if (view === 'form') {
      setDraft(merged.content)
      setEdits({})
      setAdditions([])
    } else {
      setDraft(merged.content)
    }
    setPage(0)
    setDatabaseChoices({})
    setDatabaseOpen(false)
    edited()
  }

  const databasePreview = mergeEnvironmentSuggestions(composed, databaseSuggestions[databaseEngine], databaseChoices)

  function setEditorView(next: View) {
    if (next === view) return
    if (next === 'text') {
      setDraft(composed)
      setEdits({})
      setAdditions([])
    }
    setView(next)
    setPage(0)
  }

  function addVariable() {
    const id = additionId.current++
    setAdditions((current) => [{ id, key: '', value: '' }, ...current])
    setPage(0)
    edited()
  }

  function updateVariable(row: typeof rows[number], value: EnvironmentVariable | null) {
    if (row.line !== undefined) {
      const line = row.line
      setEdits((current) => ({ ...current, [line]: value }))
    } else if (value) {
      setAdditions((current) => current.map((entry) => entry.id === row.id ? { ...entry, ...value } : entry))
    } else {
      setAdditions((current) => current.filter((entry) => entry.id !== row.id))
    }
    edited()
  }

  function close() {
    if (saving) return
    if (dirty) setConfirmDiscard(true)
    else onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || !dirty || invalid || readOnly) return
    setSaving(true)
    setError('')
    setNotice('')
    setConfirmDiscard(false)
    try {
      const { revision } = await desktop.saveEnv(workspacePath, projectPath, composed, file.revision, selectedFile)
      setFile({ ...file, content: composed, revision })
      setDraft(composed)
      setEdits({})
      setAdditions([])
      setPendingFile(undefined)
      setNotice(`Saved ${selectedFile}.`)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSaving(false)
    }
  }

  async function applyExample() {
    if (selectedFile !== '.env' || readOnly || dirty) return
    setSaving(true)
    setError('')
    try {
      const example = await desktop.readEnvVariant(workspacePath, projectPath, '.env.example')
      setDraft(example.content ?? '')
      setPage(0)
      edited()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Environment variables" description="Review and edit environment files for this application." onClose={close}>
      <form className="service-form environment-form" onSubmit={submit}>
        <p className="service-path mono" title={projectPath}>{projectPath}</p>
        {loading && <p className="service-muted" role="status">Reading environment files…</p>}
        {(file || variants.length > 0 || selectedFile !== '.env') && (
          <>
            <div className="service-toolbar">
              <div className="service-label"><FileCode2 size={16} aria-hidden="true" /> <span>{selectedFile}</span></div>
              <select className="environment-file-picker" aria-label="Environment file" value={selectedFile} disabled={loading || saving} onChange={(event) => {
                const next = event.target.value
                if (dirty) setPendingFile(next)
                else selectFile(next)
              }}>
                <option value=".env">.env</option>
                {selectedFile !== '.env' && !variants.includes(selectedFile) && <option value={selectedFile}>{selectedFile}</option>}
                {variants.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div className="service-toolbar environment-tools">
              <div className="environment-switch" role="group" aria-label="Environment editor view">
                <Button type="button" size="sm" variant="ghost" aria-pressed={view === 'form'} disabled={loading || saving} onClick={() => setEditorView('form')}><List /> Form</Button>
                <Button type="button" size="sm" variant="ghost" aria-pressed={view === 'text'} disabled={loading || saving} onClick={() => setEditorView('text')}><Braces /> Text editor</Button>
              </div>
              {view === 'form' && rows.length > 0 && (
                <Button type="button" variant="ghost" size="sm" aria-pressed={reveal} onClick={() => setReveal((current) => !current)}>
                  {reveal ? <EyeOff /> : <Eye />} {reveal ? 'Hide values' : 'Show values'}
                </Button>
              )}
              {framework === 'laravel' && <Button type="button" variant="outline" size="sm" aria-expanded={databaseOpen}
                onClick={() => { setDatabaseOpen((open) => !open); setDatabaseChoices({}) }}>
                <Database /> Database suggestions
              </Button>}
            </div>
            {databaseOpen && framework === 'laravel' && (
              <section className="database-suggestions" aria-labelledby={`${editorId}-database-title`}>
                <div className="database-suggestions-heading">
                  <div><h3 id={`${editorId}-database-title`}>Laravel database setup suggestions</h3>
                    <p>Preview and choose what to add to the unsaved draft.</p></div>
                  <label>Database
                    <select value={databaseEngine} onChange={(event) => {
                      setDatabaseEngine(event.target.value as DatabaseEngine)
                      setDatabaseChoices({})
                    }}>
                      <option value="sqlite">SQLite</option>
                      <option value="pgsql">PostgreSQL</option>
                      <option value="mysql">MySQL</option>
                    </select>
                  </label>
                </div>
                <ul className="database-suggestion-list">
                  {databaseSuggestions[databaseEngine].map(({ key, value }) => {
                    const existing = parseEnvironment(composed).entries.filter((entry) => entry.key === key)
                    return <li key={key}>
                      <code>{key}</code><code>{value || '(empty)'}</code>
                      {existing.some((entry) => entry.value !== value) && (
                        <label className="database-conflict-choice">
                          <span>Existing: {existing.map((entry) => entry.value || '(empty)').join(', ')}</span>
                          <select aria-label={`Choose value for ${key}`} value={databaseChoices[key] ?? ''}
                            onChange={(event) => setDatabaseChoices((choices) => ({
                              ...choices,
                              [key]: event.target.value as 'current' | 'suggested',
                            }))}>
                            <option value="">Choose which value to keep</option>
                            <option value="current">Keep current</option>
                            <option value="suggested">Use suggestion</option>
                          </select>
                        </label>
                      )}
                    </li>
                  })}
                </ul>
                <p className="database-suggestions-note">Draft only: nothing is saved, and these suggestions do not install drivers, create databases or the SQLite file, run migrations, validate credentials, or confirm a connection. Add or verify credentials separately.</p>
                {selectedFile === '.env.example' && <p className="service-muted">Suggestions cannot be applied to .env.example.</p>}
                <div className="database-suggestions-actions">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setDatabaseOpen(false)}>Close</Button>
                  <Button type="button" size="sm" disabled={readOnly || selectedFile === '.env.example' || databasePreview.conflicts.length > 0}
                    onClick={applyDatabaseSuggestions}>Apply to unsaved draft</Button>
                </div>
              </section>
            )}
            {selectedFile === '.env.example' && <p className="service-muted">Template file. Do not save real credentials here.</p>}
            {file?.content === null && <p className="service-muted">Saving will create the .env file.</p>}
            {view === 'form' ? (
              <>
                {rows.length > 0 && (
                  <div className="environment-fields" role="group" aria-label="Variables">
                    <div className="environment-row environment-column-labels" aria-hidden="true"><span>Variable name</span><span>Value</span></div>
                    {rows.slice(firstRow, firstRow + pageSize).map((row, index) => (
                      <div className="environment-row" key={row.line === undefined ? `new-${row.id}` : `line-${row.line}`}>
                        <input className="mono" aria-label={`Variable ${firstRow + index + 1} name`} value={row.key} readOnly={readOnly} placeholder="VARIABLE_NAME" spellCheck={false} autoComplete="off" onChange={(event) => updateVariable(row, { key: event.target.value, value: row.value })} />
                        <input className="mono" aria-label={row.key ? 'Value for ' + row.key : `Variable ${firstRow + index + 1} value`} type={reveal ? 'text' : 'password'} value={row.value} readOnly={readOnly} spellCheck={false} autoComplete="off" onChange={(event) => updateVariable(row, { key: row.key, value: event.target.value })} />
                        <Button type="button" variant="ghost" size="icon" className="danger-icon" aria-label={'Remove variable ' + (row.key || (firstRow + index + 1))} title="Remove variable" disabled={readOnly} onClick={() => updateVariable(row, null)}><Trash2 /></Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="service-toolbar">
                  <Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={addVariable}><Plus /> Add variable</Button>
                  {rows.length > pageSize && (
                    <div className="environment-page">
                      <span role="status">{firstRow + 1}–{Math.min(firstRow + pageSize, rows.length)} of {rows.length}</span>
                      <Button type="button" size="icon" variant="ghost" aria-label="Previous variables" disabled={firstRow === 0} onClick={() => setPage(pageIndex - 1)}><ChevronLeft /></Button>
                      <Button type="button" size="icon" variant="ghost" aria-label="Next variables" disabled={firstRow + pageSize >= rows.length} onClick={() => setPage(pageIndex + 1)}><ChevronRight /></Button>
                    </div>
                  )}
                </div>
                {parsed.protectedEntries > 0 && <p className="service-muted">{parsed.protectedEntries} {parsed.protectedEntries === 1 ? 'entry is' : 'entries are'} preserved. Open Text editor for the original lines.</p>}
                {invalid && <p className="form-error" role="status">Enter a key using letters, numbers, underscores, dots, or hyphens. Use quotes for values with surrounding spaces or a hash.</p>}
              </>
            ) : (
              <>
                <label htmlFor={editorId} className="sr-only">{selectedFile} source</label>
                <textarea
                  id={editorId}
                  className="service-env-input"
                  rows={13}
                  value={draft.replace(/\r\n?/g, '\n')}
                  readOnly={readOnly}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  wrap="off"
                  onChange={(event) => { setDraft(textareaSource(draft, event.target.value)); edited() }}
                />
              </>
            )}
          </>
        )}
        {variantListError && <p className="form-error" role="alert">Could not list environment variants: {variantListError}</p>}
        {error && <p className="form-error service-error" role="alert">{error}</p>}
        {notice && <p className="service-muted" role="status">{notice}</p>}
        {pendingFile && (
          <div className="service-toolbar service-discard">
            <p role="status">Discard changes to {selectedFile} and open {pendingFile}?</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setPendingFile(undefined)}>Keep editing</Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => selectFile(pendingFile)}>Discard and switch</Button>
          </div>
        )}
        {confirmDiscard && (
          <div className="service-toolbar service-discard">
            <p role="status">Discard your unsaved changes?</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
            <Button type="button" size="sm" variant="destructive" onClick={onClose}>Discard</Button>
          </div>
        )}
        <div className="modal-actions service-actions">
          {selectedFile === '.env' && file?.content === null && variants.includes('.env.example') && !dirty && (
            <Button type="button" variant="ghost" disabled={loading || saving} onClick={() => { void applyExample() }}>Use example</Button>
          )}
          {(!file || error || variantListError) && !loading && (
            <Button type="button" variant="outline" disabled={saving} onClick={refresh}>
              <RefreshCw /> {dirty ? 'Discard draft and reload' : 'Reload'}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={saving} onClick={close}>{dirty ? 'Cancel' : 'Close'}</Button>
          <Button type="submit" disabled={readOnly || invalid || !dirty}>
            <Save /> {saving ? 'Saving…' : `Save ${selectedFile}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

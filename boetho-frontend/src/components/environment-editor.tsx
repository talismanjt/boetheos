import { Braces, ChevronLeft, ChevronRight, Eye, EyeOff, FileCode2, List, Plus, RefreshCw, Save, Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { environmentSource, parseEnvironment, textareaSource, validEnvironmentVariable } from '../environment-form'
import type { EnvironmentEdits, EnvironmentVariable } from '../environment-form'
import { errorText } from '../model'
import type { Desktop } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'
import '../service.css'
import '../workspace-tools.css'

type EnvironmentFile = Awaited<ReturnType<Desktop['readEnv']>>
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
  const [showExample, setShowExample] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const parsedDraft = useMemo(() => parseEnvironment(draft), [draft])
  const exampleDocument = useMemo(() => parseEnvironment(file?.example ?? ''), [file?.example])
  const parsed = showExample ? exampleDocument : parsedDraft
  const composed = view === 'text' ? draft : environmentSource(parsedDraft, edits, additions)
  const dirty = file && composed !== (file.content ?? '')
  const readOnly = showExample || saving || loading

  const rows = [
    ...(showExample ? [] : additions.map((entry) => ({ ...entry, line: undefined }))),
    ...parsed.entries.flatMap((entry) => {
      const value = showExample ? entry : edits[entry.line] === undefined ? entry : edits[entry.line]
      return value ? [{ ...value, id: undefined, line: entry.line }] : []
    }),
  ]
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const firstRow = pageIndex * pageSize
  const invalid = view === 'form' && !showExample && rows.some((entry) => !validEnvironmentVariable(entry))
  const source = showExample ? file?.example ?? '' : draft

  useEffect(() => {
    let active = true
    void desktop.readEnv(workspacePath, projectPath)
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
  }, [desktop, workspacePath, projectPath, reload])

  function refresh() {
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
      const { revision } = await desktop.saveEnv(workspacePath, projectPath, composed, file.revision)
      setFile({ ...file, content: composed, revision })
      setDraft(composed)
      setEdits({})
      setAdditions([])
      setNotice('Saved .env.')
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Environment variables" description="Review and edit the local .env file for this application." onClose={close}>
      <form className="service-form environment-form" onSubmit={submit}>
        <p className="service-path mono" title={projectPath}>{projectPath}</p>
        {loading && <p className="service-muted" role="status">Reading environment files…</p>}
        {file && (
          <>
            <div className="service-toolbar">
              <div className="service-label"><FileCode2 size={16} aria-hidden="true" /> <span>{showExample ? '.env.example' : '.env'}</span></div>
              {file.example !== null && (
                <div className="environment-switch" role="group" aria-label="Environment file">
                  <Button type="button" size="sm" variant="ghost" aria-pressed={!showExample} disabled={loading || saving} onClick={() => { setShowExample(false); setPage(0) }}>.env</Button>
                  <Button type="button" size="sm" variant="ghost" aria-pressed={showExample} disabled={loading || saving} onClick={() => { setShowExample(true); setPage(0) }}>View example</Button>
                </div>
              )}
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
            </div>
            {showExample && <p className="service-muted">Read-only example</p>}
            {file.content === null && !showExample && <p className="service-muted">Saving will create the .env file.</p>}
            {view === 'form' ? (
              <>
                {rows.length > 0 && (
                  <div className={'environment-fields' + (showExample ? ' environment-readonly' : '')} role="group" aria-label="Variables">
                    <div className="environment-row environment-column-labels" aria-hidden="true"><span>Variable name</span><span>Value</span></div>
                    {rows.slice(firstRow, firstRow + pageSize).map((row, index) => (
                      <div className="environment-row" key={row.line === undefined ? `new-${row.id}` : `line-${row.line}`}>
                        <input className="mono" aria-label={`Variable ${firstRow + index + 1} name`} value={row.key} readOnly={readOnly} placeholder="VARIABLE_NAME" spellCheck={false} autoComplete="off" onChange={(event) => updateVariable(row, { key: event.target.value, value: row.value })} />
                        <input className="mono" aria-label={row.key ? 'Value for ' + row.key : `Variable ${firstRow + index + 1} value`} type={reveal ? 'text' : 'password'} value={row.value} readOnly={readOnly} spellCheck={false} autoComplete="off" onChange={(event) => updateVariable(row, { key: row.key, value: event.target.value })} />
                        {!showExample && <Button type="button" variant="ghost" size="icon" className="danger-icon" aria-label={'Remove variable ' + (row.key || (firstRow + index + 1))} title="Remove variable" disabled={readOnly} onClick={() => updateVariable(row, null)}><Trash2 /></Button>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="service-toolbar">
                  {!showExample && <Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={addVariable}><Plus /> Add variable</Button>}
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
                <label htmlFor={editorId} className="sr-only">{showExample ? '.env.example source' : '.env source'}</label>
                <textarea
                  id={editorId}
                  className="service-env-input"
                  rows={13}
                  value={source.replace(/\r\n?/g, '\n')}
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
        {error && <p className="form-error service-error" role="alert">{error}</p>}
        {notice && <p className="service-muted" role="status">{notice}</p>}
        {confirmDiscard && (
          <div className="service-toolbar service-discard">
            <p role="status">Discard your unsaved changes?</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
            <Button type="button" size="sm" variant="destructive" onClick={onClose}>Discard</Button>
          </div>
        )}
        <div className="modal-actions service-actions">
          {file?.content === null && file.example && !dirty && (
            <Button type="button" variant="ghost" disabled={loading || saving} onClick={() => {
              setDraft(file.example ?? '')
              setShowExample(false)
              setPage(0)
              edited()
            }}>Use example</Button>
          )}
          {(!file || error) && !loading && (
            <Button type="button" variant="outline" disabled={saving} onClick={refresh}>
              <RefreshCw /> {dirty ? 'Discard draft and reload' : 'Reload'}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={saving} onClick={close}>{dirty ? 'Cancel' : 'Close'}</Button>
          <Button type="submit" disabled={readOnly || invalid || !dirty}>
            <Save /> {saving ? 'Saving…' : 'Save .env'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

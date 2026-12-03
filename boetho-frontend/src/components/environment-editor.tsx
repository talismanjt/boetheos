import { FileCode2, RefreshCw, Save } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { errorText } from '../model'
import type { Desktop } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'
import '../service.css'

type EnvironmentFile = Awaited<ReturnType<Desktop['readEnv']>>

function editorText(content: string | null) {
  return (content ?? '').replace(/\r\n?/g, '\n')
}

function retainLineEndings(draft: string, original: string | null) {
  if (!original || !original.includes('\r\n')) return draft
  const withoutCrLf = original.replaceAll('\r\n', '')
  return !/[\r\n]/.test(withoutCrLf) ? draft.replaceAll('\n', '\r\n') : draft
}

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
  const [file, setFile] = useState<EnvironmentFile>()
  const [draft, setDraft] = useState('')
  const [showExample, setShowExample] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const dirty = file && draft !== editorText(file.content)

  useEffect(() => {
    let active = true
    void desktop.readEnv(workspacePath, projectPath)
      .then((result) => {
        if (!active) return
        setFile(result)
        setDraft(editorText(result.content))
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

  function close() {
    if (saving) return
    if (dirty) setConfirmDiscard(true)
    else onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || !dirty || showExample) return
    setSaving(true)
    setError('')
    setNotice('')
    setConfirmDiscard(false)
    try {
      const content = retainLineEndings(draft, file.content ?? file.example)
      const { revision } = await desktop.saveEnv(workspacePath, projectPath, content, file.revision)
      setFile({ ...file, content, revision })
      setNotice('Saved .env.')
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Environment file" description="Edit the .env file for this application." onClose={close}>
      <form className="service-form" onSubmit={submit}>
        <p className="service-path mono" title={projectPath}>{projectPath}</p>
        {loading && <p className="service-muted" role="status">Reading environment files…</p>}
        {file && (
          <>
            <div className="service-toolbar">
              <label htmlFor={editorId} className="service-label">
                <FileCode2 size={16} aria-hidden="true" />
                {showExample ? '.env.example' : '.env'}
              </label>
              {file.example !== null && (
                <Button type="button" size="sm" variant="outline" disabled={loading || saving} onClick={() => setShowExample((previous) => !previous)}>
                  {showExample ? 'Edit .env' : 'View example'}
                </Button>
              )}
            </div>
            {showExample && <p className="service-muted">Read-only example</p>}
            {file.content === null && !showExample && <p className="service-muted">No .env file yet. Saving will create one.</p>}
            <textarea
              id={editorId}
              className="service-env-input"
              rows={11}
              value={showExample ? editorText(file.example) : draft}
              readOnly={showExample || saving || loading}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap="off"
              onChange={(event) => {
                setDraft(event.target.value)
                setNotice('')
                setConfirmDiscard(false)
              }}
            />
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
          {file?.content === null && file.example && !draft && (
            <Button type="button" variant="ghost" disabled={loading || saving} onClick={() => { setDraft(editorText(file.example)); setShowExample(false) }}>
              Use example
            </Button>
          )}
          {(!file || error) && !loading && (
            <Button type="button" variant="outline" disabled={saving} onClick={refresh}>
              <RefreshCw /> {dirty ? 'Discard draft and reload' : 'Reload'}
            </Button>
          )}
          <Button type="button" variant="outline" disabled={saving} onClick={close}>{dirty ? 'Cancel' : 'Close'}</Button>
          <Button type="submit" disabled={loading || saving || !dirty || showExample}>
            <Save /> {saving ? 'Saving…' : 'Save .env'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

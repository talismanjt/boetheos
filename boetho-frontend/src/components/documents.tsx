import { useEffect, useState } from 'react'
import { Columns2, Eye, FileText, Pencil, RefreshCw, Save } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Desktop, FileEntry, Workspace } from '../model'
import { errorText } from '../model'
import { Modal } from './dialog'
import { Button } from './ui/button'
import './workspace-catalog.css'

type Mode = 'preview' | 'edit' | 'split'

function title(file: FileEntry) {
  return file.name.replace(/\.(md|markdown)$/i, '').replaceAll('-', ' ')
}

export function Documents({ desktop, workspace, onDirtyChange }: {
  desktop: Desktop
  workspace?: Workspace
  onDirtyChange: (dirty: boolean) => void
}) {
  const [files, setFiles] = useState<FileEntry[]>()
  const [selected, setSelected] = useState<string>()
  const [mode, setMode] = useState<Mode>('preview')
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [revision, setRevision] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const [discard, setDiscard] = useState<{ destination: string; action: () => void }>()
  const dirty = content !== original
  const root = workspace?.path

  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    if (!root) return
    let active = true
    void desktop.listDocuments(root).then((listing) => {
      if (!active) return
      setFiles(listing.entries)
      setTruncated(listing.truncated)
      const first = listing.entries.find((entry) => /^readme\.(md|markdown)$/i.test(entry.path)) ?? listing.entries[0]
      setSelected((current) => listing.entries.some((entry) => entry.path === current) ? current : first?.path)
    }).catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, root, reload])

  useEffect(() => {
    if (!root || !selected) return
    let active = true
    void desktop.readDocument(root, selected).then((document) => {
      if (!active) return
      setContent(document.content)
      setOriginal(document.content)
      setRevision(document.revision)
      setLoaded(true)
    }).catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, root, selected, reload])

  function reloadDocument() {
    if (dirty) {
      setDiscard({ destination: 'reload this document from disk', action: reloadDocumentNow })
      return
    }
    reloadDocumentNow()
  }

  function reloadDocumentNow() {
    setLoaded(false)
    setNotice(undefined)
    setReload((current) => current + 1)
  }

  function choose(next: string) {
    if (saving || selected === next) return
    if (dirty) {
      setDiscard({ destination: `open ${title({ name: next.split('/').at(-1) ?? next, path: next, kind: 'file' })}`, action: () => chooseNow(next) })
      return
    }
    chooseNow(next)
  }

  function chooseNow(next: string) {
    setLoaded(false)
    setNotice(undefined)
    setSelected(next)
    setMode('preview')
  }

  async function save() {
    if (!root || !selected || !dirty || !loaded || saving) return
    setSaving(true)
    setNotice(undefined)
    try {
      const saved = await desktop.saveDocument(root, selected, content, revision)
      setRevision(saved.revision)
      setOriginal(content)
      setNotice({ text: 'Saved to disk.' })
    } catch (error) {
      setNotice({ text: errorText(error), error: true })
    } finally {
      setSaving(false)
    }
  }

  function followLink(href?: string) {
    if (!href || !selected || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/') || href.startsWith('#')) return
    const relative = selected.split('/').slice(0, -1)
    for (const segment of href.split('#')[0].split('/')) {
      if (segment === '..') relative.pop()
      else if (segment && segment !== '.') {
        try { relative.push(decodeURIComponent(segment)) } catch { return }
      }
    }
    const next = relative.join('/')
    if (files?.some((entry) => entry.path === next)) choose(next)
  }

  return (
    <div className="documents-layout">
      <nav className="panel documents-nav" id="markdown-library" aria-label="Markdown documents">
        <div className="panel-heading catalog-heading"><h2><FileText /> Workspace Markdown</h2></div>
        <section aria-label="Workspace documents">
          {files?.map((file) => (
            <button type="button" key={file.path} title={file.path} disabled={saving}
              aria-current={selected === file.path ? 'page' : undefined}
              onClick={() => choose(file.path)}>
              <FileText /><span>{title(file)}{file.path.includes('/') && <small>{file.path}</small>}</span>
            </button>
          ))}
          {!root && <p>Select a workspace to browse its docs.</p>}
          {root && !files && !notice && <p role="status">Finding Markdown files…</p>}
          {files?.length === 0 && <p>No Markdown files found.</p>}
          {truncated && <p>Showing a limited scan of this workspace.</p>}
        </section>
      </nav>
      <section className="panel documents-reader" id="markdown-document" aria-label="Document">
        <div className="documents-toolbar">
          <span className="mono" title={selected}>{selected ?? 'Select a document'}{dirty && ' •'}</span>
          <div className="documents-actions">
            {([
              ['preview', Eye, 'Read'], ['edit', Pencil, 'Edit'], ['split', Columns2, 'Split'],
            ] as const).map(([value, Icon, label]) => (
              <Button key={value} variant={mode === value ? 'outline' : 'ghost'} size="sm" disabled={!loaded}
                aria-pressed={mode === value} onClick={() => setMode(value)}><Icon /> {label}</Button>
            ))}
            <Button variant="ghost" size="icon" disabled={!selected || saving} title="Reload document" aria-label="Reload document" onClick={reloadDocument}><RefreshCw /></Button>
            <Button size="sm" disabled={!loaded || !dirty || saving} onClick={() => void save()}><Save /> {saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </div>
        {notice && <p className={'catalog-footnote' + (notice.error ? ' documents-error' : '')} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        {!loaded && !notice && <p className="catalog-empty">{selected ? 'Reading Markdown…' : 'Choose a workspace Markdown file.'}</p>}
        {loaded && (
          <div className={'documents-content documents-' + mode}>
            {mode !== 'preview' && <textarea aria-label="Markdown source" value={content} readOnly={saving} spellCheck={false} onChange={(event) => setContent(event.target.value)} />}
            {mode !== 'edit' && (
              <article className="markdown-review" aria-label="Markdown preview">
                <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
                  a: ({ href, children }) => {
                    const internal = Boolean(href?.match(/\.(md|markdown)(#.*)?$/i) && !/^[a-z][a-z0-9+.-]*:|^\//i.test(href))
                    return internal ? <button type="button" className="markdown-link" onClick={() => followLink(href)}>{children}</button> : <span title={href}>{children}</span>
                  },
                  img: ({ alt }) => alt ? <span>{alt}</span> : null,
                }}>{content}</Markdown>
              </article>
            )}
          </div>
        )}
      </section>
      {discard && <Modal title="Discard unsaved Markdown changes?" description={`Your edits have not been saved. Keep editing or discard them to ${discard.destination}.`} onClose={() => setDiscard(undefined)}>
        <div className="modal-actions">
          <Button variant="outline" onClick={() => setDiscard(undefined)}>Keep editing</Button>
          <Button variant="destructive" onClick={() => {
            const action = discard.action
            setDiscard(undefined)
            action()
          }}>Discard changes</Button>
        </div>
      </Modal>}
    </div>
  )
}

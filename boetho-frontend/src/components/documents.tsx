import { useEffect, useState } from 'react'
import { BookOpen, Columns2, Eye, FileText, Pencil, RefreshCw, Save } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Desktop, DocumentSource, FileEntry, Workspace } from '../model'
import { errorText } from '../model'
import { Button } from './ui/button'
import './workspace-catalog.css'

type Selected = { source: DocumentSource; path: string }
type Mode = 'preview' | 'edit' | 'split'

function title(file: FileEntry) {
  return file.name.replace(/\.(md|markdown)$/i, '').replaceAll('-', ' ')
}

export function Documents({ desktop, workspace, onDirtyChange }: {
  desktop: Desktop
  workspace?: Workspace
  onDirtyChange: (dirty: boolean) => void
}) {
  const [files, setFiles] = useState<Record<DocumentSource, FileEntry[]>>({ guide: [], workspace: [] })
  const [selected, setSelected] = useState<Selected>()
  const [mode, setMode] = useState<Mode>('preview')
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [revision, setRevision] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const dirty = content !== original
  const root = workspace?.path

  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    let active = true
    void desktop.listDocuments(root).then((listing) => {
      if (!active) return
      setFiles({ guide: listing.guide, workspace: listing.workspace })
      setTruncated(listing.truncated)
      const first = listing.guide[0]
      setSelected((current) => current ?? (first ? { source: 'guide', path: first.path } : undefined))
    }).catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, root, reload])

  useEffect(() => {
    if (!selected) return
    let active = true
    void desktop.readDocument(selected.source, root, selected.path).then((document) => {
      if (!active) return
      setContent(document.content)
      setOriginal(document.content)
      setRevision(document.revision)
      setLoaded(true)
    }).catch((error: unknown) => { if (active) setNotice({ text: errorText(error), error: true }) })
    return () => { active = false }
  }, [desktop, root, selected, reload])

  function reloadDocument() {
    if (dirty && !window.confirm('Discard unsaved Markdown changes?')) return
    setLoaded(false)
    setNotice(undefined)
    setReload((current) => current + 1)
  }

  function choose(next: Selected) {
    if (saving || (selected?.source === next.source && selected.path === next.path)) return
    if (dirty && !window.confirm('Discard unsaved Markdown changes?')) return
    setLoaded(false)
    setNotice(undefined)
    setSelected(next)
    setMode('preview')
  }

  async function save() {
    if (!selected || !dirty || !loaded || saving) return
    setSaving(true)
    setNotice(undefined)
    try {
      const saved = await desktop.saveDocument(selected.source, root, selected.path, content, revision)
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
    const relative = selected.path.split('/').slice(0, -1)
    for (const segment of href.split('#')[0].split('/')) {
      if (segment === '..') relative.pop()
      else if (segment && segment !== '.') {
        try { relative.push(decodeURIComponent(segment)) } catch { return }
      }
    }
    const next = relative.join('/')
    if (files[selected.source].some((entry) => entry.path === next)) choose({ source: selected.source, path: next })
  }

  return (
    <div className="documents-layout">
      <nav className="panel documents-nav" aria-label="Markdown documents">
        <div className="panel-heading catalog-heading"><h2><BookOpen /> Library</h2></div>
        {(['guide', 'workspace'] as const).map((source) => (
          <section key={source} aria-label={source === 'guide' ? 'Product guides' : 'Workspace documents'}>
            <h3>{source === 'guide' ? 'Product guides' : 'Workspace Markdown'}</h3>
            {files[source].map((file) => (
              <button type="button" key={file.path} title={file.path} disabled={saving}
                aria-current={selected?.source === source && selected.path === file.path ? 'page' : undefined}
                onClick={() => choose({ source, path: file.path })}>
                <FileText /><span>{title(file)}{source === 'workspace' && file.path.includes('/') && <small>{file.path}</small>}</span>
              </button>
            ))}
            {source === 'workspace' && files.workspace.length === 0 && <p>{workspace ? 'No Markdown files found.' : 'Select a workspace to browse its docs.'}</p>}
            {source === 'workspace' && truncated && <p>Showing a limited scan of this workspace.</p>}
          </section>
        ))}
      </nav>
      <section className="panel documents-reader" aria-label="Document">
        <div className="documents-toolbar">
          <span className="mono" title={selected?.path}>{selected?.path ?? 'Select a document'}{dirty && ' •'}</span>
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
        {!loaded && !notice && <p className="catalog-empty">{selected ? 'Reading Markdown…' : 'Choose a document from the library.'}</p>}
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
    </div>
  )
}

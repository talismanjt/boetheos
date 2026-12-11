import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { playbookChapters } from '../playbook-content'
import { Button } from './ui/button'
import './playbook.css'

export function Playbook() {
  const [chapterIndex, setChapterIndex] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const chapter = playbookChapters[chapterIndex]
  const previous = playbookChapters[chapterIndex - 1]
  const next = playbookChapters[chapterIndex + 1]

  useLayoutEffect(() => {
    heading.current?.focus()
    heading.current?.scrollIntoView({ block: 'start' })
  }, [chapterIndex])

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Open Boetheos playbook" title="Boetheos Playbook">
          <BookOpen aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="playbook" onOpenAutoFocus={(event) => {
          event.preventDefault()
          heading.current?.focus()
        }}>
          <header className="playbook-header">
            <span className="playbook-icon"><BookOpen aria-hidden="true" /></span>
            <div>
              <Dialog.Title className="playbook-title">Boetheos Playbook</Dialog.Title>
              <Dialog.Description className="playbook-description">A practical guide to running your local projects.</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Close playbook"><X /></Button>
            </Dialog.Close>
          </header>
          <div className="playbook-body">
            <nav className="playbook-nav" aria-label="Playbook chapters">
              <h3>Chapters</h3>
              {playbookChapters.map((entry, index) => (
                <button type="button" key={entry.id} aria-current={index === chapterIndex ? 'page' : undefined}
                  onClick={() => setChapterIndex(index)}>{entry.title}</button>
              ))}
            </nav>
            <article className="playbook-article" aria-labelledby="playbook-chapter">
              <h3 ref={heading} tabIndex={-1} id="playbook-chapter">{chapter.title}</h3>
              <p className="playbook-summary">{chapter.summary}</p>
              {chapter.sections.map((section) => (
                <section key={section.title}>
                  <h4>{section.title}</h4>
                  {section.body?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.steps && <ol>{section.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
                  {section.tip && <aside className="playbook-tip"><Lightbulb aria-hidden="true" /><p>{section.tip}</p></aside>}
                </section>
              ))}
              <footer className="playbook-pagination" aria-label="Adjacent chapters">
                {previous && <Button type="button" variant="outline" onClick={() => setChapterIndex(chapterIndex - 1)}><ArrowLeft /> {previous.title}</Button>}
                {next && <Button type="button" variant="outline" onClick={() => setChapterIndex(chapterIndex + 1)}>{next.title} <ArrowRight /></Button>}
              </footer>
            </article>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

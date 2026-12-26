import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import '@xterm/xterm/css/xterm.css'
import type { TerminalBridge } from '../workbench-model'

// Keep the parser and scrollback alive even when the renderer hides the pane.
// Output goes straight to xterm, never through React state or storage.
export class TerminalScreen {
  readonly terminal = new Terminal({
    disableStdin: true, scrollback: 3000, fontSize: 13, lineHeight: 1.2,
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
    theme: { background: '#0c0c0e', foreground: '#d4d4d8', cursor: '#c4b5fd' },
    screenReaderMode: true,
  })
  readonly search = new SearchAddon()
  private readonly fit = new FitAddon()

  constructor() {
    this.terminal.loadAddon(this.fit)
    this.terminal.loadAddon(this.search)
  }

  show(host: HTMLElement, desktop: TerminalBridge, root: string, id: string, running: boolean, report: (error: unknown) => void) {
    const term = this.terminal
    if (!term.element) term.open(host)
    term.options.disableStdin = !running
    term.textarea?.setAttribute('aria-label', 'Terminal input. Press F6 for terminal controls.')
    const input = term.onData(data => {
      if (running) void desktop.ptyInput(root, id, data).catch(report)
    })
    const resize = term.onResize(({ cols, rows }) => {
      if (running) void desktop.ptyResize(root, id, cols, rows).catch(report)
    })
    const observer = new ResizeObserver(() => {
      if (host.clientWidth && host.clientHeight) this.fit.fit()
    })
    observer.observe(host)
    this.fit.fit()
    return () => {
      observer.disconnect()
      input.dispose()
      resize.dispose()
      term.options.disableStdin = true
      term.blur()
    }
  }
}

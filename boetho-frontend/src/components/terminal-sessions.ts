import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { errorText, type Desktop, type Workspace } from '../model'
import type { PtyEvent, ShellRequest } from '../workbench-model'
import type { TerminalScreen } from './terminal-screen'

export type TerminalTab = {
  id: string
  root: string
  folder: string
  name: string
  tmux?: string
  exit?: number
  screen: TerminalScreen
}

export type DockProps = {
  desktop: Desktop
  workspace?: Workspace
  visible: boolean
  onHide: () => void
  launch?: { root: string; request: ShellRequest; nonce: number }
  onCounts: (counts: Record<string, number>) => void
}

export function useTerminalSessions({ desktop, workspace, launch, onCounts }: DockProps) {
  const [tabs, setTabs] = useState<TerminalTab[]>([])
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<{ root: string; message: string }>()
  const screens = useRef(new Map<string, TerminalScreen>())
  const starting = useRef(0)
  const early = useRef<PtyEvent[]>([])
  const mounted = useRef(false)
  const lastLaunch = useRef<number | undefined>(undefined)
  const root = workspace?.path ?? ''
  const local = tabs.filter(tab => tab.root === root)
  const active = local.find(tab => tab.id === selected[root]) ?? local.at(-1)

  const report = useCallback((error: unknown) => setFailure({ root, message: errorText(error) }), [root])
  const publish = useEffectEvent(() => {
    const counts: Record<string, number> = {}
    for (const tab of tabs) {
      if (tab.exit === undefined) counts[tab.root] = (counts[tab.root] ?? 0) + 1
    }
    onCounts(counts)
  })
  useEffect(() => { publish() }, [tabs])

  const receive = useCallback((event: PtyEvent) => {
    const { id, data, exit } = event
    const screen = screens.current.get(id)
    if (!screen) {
      // IPC events can beat the create reply, especially for a failed spawn.
      // Unacknowledged startup output is bounded by main's PTY high-water mark.
      if (starting.current) early.current.push(event)
      return
    }
    if (data) screen.terminal.write(data, () => {
      void desktop.ptyAck(id, data.length).catch(() => { /* window closed */ })
    })
    if (exit !== undefined) setTabs(list => list.map(tab => tab.id === id ? { ...tab, exit } : tab))
  }, [desktop])

  useEffect(() => {
    mounted.current = true
    const unsubscribe = desktop.onPty(receive)
    const live = screens.current
    return () => {
      mounted.current = false
      unsubscribe()
      for (const screen of live.values()) screen.terminal.dispose()
      live.clear()
    }
  }, [desktop, receive])

  function select(tab: TerminalTab) {
    setSelected(previous => ({ ...previous, [tab.root]: tab.id }))
  }

  async function open(request: ShellRequest) {
    if (!workspace) return
    const service = workspace.applications.find(app => app.id === request.serviceId)
    if (request.serviceId !== undefined && !service) return report('Service no longer available.')
    if (screens.current.size + starting.current >= 16) return report('Close a terminal tab before opening another.')
    setFailure(undefined)
    starting.current++
    let screen: TerminalScreen | undefined
    try {
      const { TerminalScreen } = await import('./terminal-screen')
      if (!mounted.current) return
      screen = new TerminalScreen()
      const id = await desktop.ptyCreate(root, request)
      if (!mounted.current) {
        screen.terminal.dispose()
        await desktop.ptyClose(root, id)
        return
      }
      const name = request.tmux ? `tmux · ${request.tmux}` : service?.name ?? workspace.name
      const tab = { root, id, name, folder: service?.path ?? root, tmux: request.tmux, screen }
      screens.current.set(id, screen)
      setTabs(previous => [...previous, tab])
      select(tab)
      const events = early.current.filter(event => event.id === id)
      early.current = early.current.filter(event => event.id !== id)
      events.forEach(receive)
    } catch (error) {
      screen?.terminal.dispose()
      report(error)
    } finally {
      if (!--starting.current) early.current = []
    }
  }

  const start = useEffectEvent((target: string, request: ShellRequest) => {
    if (mounted.current && target === root) void open(request)
  })
  useEffect(() => {
    if (!launch || launch.nonce === lastLaunch.current) return
    lastLaunch.current = launch.nonce
    queueMicrotask(() => start(launch.root, launch.request))
  }, [launch])

  async function close(tab: TerminalTab) {
    if (tab.exit === undefined && !tab.tmux && !window.confirm(`Close the running shell “${tab.name}” in ${tab.folder}? Its jobs may stop.`)) return
    try {
      if (tab.exit === undefined) await desktop.ptyClose(tab.root, tab.id)
      screens.current.delete(tab.id)
      tab.screen.terminal.dispose()
      setTabs(list => list.filter(item => item.id !== tab.id))
    } catch (error) { report(error) }
  }

  function rename(id: string, name: string) {
    if (name.trim()) setTabs(list => list.map(tab => tab.id === id ? { ...tab, name: name.trim() } : tab))
  }

  return {
    tabs, local, active, select, open, close, rename, report,
    failure: failure?.root === root ? failure.message : undefined,
    dismiss: () => setFailure(undefined),
  }
}

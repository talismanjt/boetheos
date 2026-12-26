import { useEffect, useRef, useState } from 'react'
import type { Desktop, Workspace } from '../../model'
import type { ConnectionInput, DbConnection, TableRef } from '../../workbench-model'
import { ConnectionForm } from './connection'
import { Explorer } from './explorer'
import { databaseError } from './model'
import './databases.css'

type Props = {
  desktop: Desktop
  workspace: Workspace
  launch?: { nonce: number; serviceId?: number; table?: TableRef }
  onTables: (tables: TableRef[]) => void
}

type Session = { connection: DbConnection; target: ConnectionInput }

export function DatabaseBrowser(props: Props) {
  // A new service launch replaces the entire session; table launches stay in this session.
  const [source, setSource] = useState(props.launch?.serviceId !== undefined ? props.launch : undefined)
  if (props.launch?.serviceId !== undefined && props.launch.nonce !== source?.nonce) setSource(props.launch)
  // A service can also be selected inside the form. Never show its old
  // preview or rows under changed service locations.
  const locations = props.workspace.applications.map(app => [app.id, app.path])
  return <BrowserSession key={JSON.stringify([props.workspace.path, source?.nonce, locations])} {...props} serviceId={source?.serviceId} />
}

function BrowserSession({ desktop, workspace, serviceId, launch, onTables }: Props & { serviceId?: number }) {
  const root = workspace.path
  const [session, setSession] = useState<Session>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reset, setReset] = useState(0)
  const request = useRef(0)
  const worker = useRef<string | null | undefined>(undefined)

  useEffect(() => () => {
    request.current++
    if (worker.current !== undefined) {
      void desktop.dbDisconnect(root, worker.current ?? undefined).catch(() => {})
    }
  }, [desktop, root])

  useEffect(() => {
    if (!session) return
    onTables(session.connection.tables)
    return () => onTables([])
  }, [onTables, session])

  async function stop() {
    const token = ++request.current
    const id = worker.current
    worker.current = undefined
    setSession(undefined)
    setError('')
    setBusy(false)
    setReset(value => value + 1)
    try {
      await desktop.dbDisconnect(root, id ?? undefined)
    } catch (reason) {
      if (request.current === token) setError(databaseError(reason))
    }
  }

  async function connect(input: ConnectionInput) {
    const token = ++request.current
    const { engine, database, host, port, serviceId } = input
    const target = { engine, database, host, port, serviceId }
    setError('')
    setBusy(true)
    // No ID exists yet while a worker is opening or replacing a connection.
    worker.current = null
    try {
      const connection = await (session
        ? desktop.dbSwitch(root, session.connection.id, database)
        : desktop.dbConnect(root, input))
      if (request.current !== token) {
        void desktop.dbDisconnect(root, connection.id).catch(() => {})
        return
      }
      worker.current = connection.id
      setSession({ connection, target })
    } catch (reason) {
      if (request.current !== token) return
      worker.current = undefined
      if (session) void desktop.dbDisconnect(root, session.connection.id).catch(() => {})
      setSession(undefined)
      setError(databaseError(reason))
    } finally {
      if (request.current === token) setBusy(false)
    }
  }

  return <section className="db-browser" aria-label="Database browser">
    {session ? <Explorer key={JSON.stringify([session.connection.id, session.target.database])}
      {...session} desktop={desktop} workspace={workspace} launch={launch} error={error} switching={busy}
      switchDatabase={database => connect({ ...session.target, database })} stop={stop} />
      : <ConnectionForm key={reset} desktop={desktop} workspace={workspace} serviceId={serviceId}
        connecting={busy} error={error} connect={connect} stop={stop} />}
  </section>
}

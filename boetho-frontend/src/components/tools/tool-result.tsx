import { useState } from 'react'
import { errorText } from '../../model'
import type { Desktop } from '../../model'
import type { ToolResult } from '../../workbench-model'
import { Button } from '../ui/button'

interface ToolResultViewProps {
  readonly desktop: Desktop
  readonly root: string
  readonly serviceId?: number
  readonly result: ToolResult
}

export function ToolResultView({ desktop, root, serviceId, result }: ToolResultViewProps) {
  const [error, setError] = useState('')
  return <div className="tool-result">
    <pre role="status">{result.text}</pre>
    {result.links?.map(({ label, url }) => <Button key={url} size="sm" variant="outline" onClick={() => {
      void desktop.runTool(root, serviceId, { kind: 'githubOpen', url }).catch(e => setError(errorText(e)))
    }}>{label} ↗</Button>)}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function GithubChecks({ desktop, root, serviceId }: Omit<ToolResultViewProps, 'result'>) {
  const [result, setResult] = useState<ToolResult>()
  const [pending, setPending] = useState(false)
  return <div className="github-checks">
    <Button variant="outline" size="sm" disabled={pending} onClick={() => {
      setPending(true)
      void desktop.runTool(root, serviceId, { kind: 'github' }).then(setResult,
        error => setResult({ text: errorText(error) })).finally(() => setPending(false))
    }}>{pending ? 'Checking…' : 'Check GitHub PR & CI'}</Button>
    {result && <ToolResultView result={result} root={root} serviceId={serviceId} desktop={desktop} />}
  </div>
}

import { useEffect, useRef, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import type { PortChoice } from '../workbench-model'
import { portStatus, validPort } from '../port-review'
import { Button } from './ui/button'
import './workspace-scan-dialog.css'

export function PortPicker({ name, current, choices, checking, disabled, onSelect, onRefresh, onCheck }: {
  name: string
  current: number | null
  choices: PortChoice[]
  checking: boolean
  disabled: boolean
  onSelect?: (port: number) => void
  onRefresh: () => void
  onCheck?: (port: number) => void
}) {
  const [input, setInput] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const typed = /^\d+$/.test(input) ? Number(input) : NaN
  const available = choices.filter(choice => choice.state === 'free')
  const unavailable = choices.filter(choice => choice.state !== 'free')
  const blocked = disabled || checking
  const inScan = Boolean(onCheck)
  useEffect(() => {
    if (inScan && !checking && !document.activeElement?.matches(':focus-visible')) {
      panel.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [inScan, checking])
  return (
    <div ref={panel} className="port-picker" role="group" aria-label={`Ports for ${name}`}>
      <div className="port-picker-controls">
        {onCheck && <>
          <input className="mono" inputMode="numeric" maxLength={5} placeholder="Other port"
            aria-label={`Check another port for ${name}`} value={input} readOnly={disabled}
            aria-invalid={Boolean(input) && !validPort(typed)}
            onChange={event => setInput(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              if (!blocked && validPort(typed)) onCheck(typed)
            }} />
          <Button type="button" size="sm" variant="outline" disabled={disabled || !validPort(typed)}
            aria-disabled={checking || undefined} onClick={() => { if (!blocked) onCheck(typed) }}>Check port</Button>
        </>}
        <Button type="button" size="sm" variant="ghost" disabled={disabled} aria-disabled={checking || undefined}
          onClick={() => { if (!blocked) onRefresh() }}
          aria-label={`Refresh ports for ${name}`}><RefreshCw aria-hidden="true" />Refresh</Button>
      </div>
      {onCheck && input && !validPort(typed) && <span className="workspace-scan-warning">Enter a port from 1 to 65535.</span>}
      <div role="status" aria-atomic="true">
        {checking ? 'Checking ports…' : <>
          {available.length > 0 && <div className="port-picker-options">
            <strong>Available</strong>
            {available.map(({ port }) => onSelect ? (
              <Button key={port} type="button" variant="outline" size="sm" className="mono"
                aria-label={`Use port ${port} for ${name}`} aria-pressed={port === current}
                disabled={disabled} onClick={() => onSelect(port)}>
                {port === current && <Check aria-hidden="true" />}{port}
              </Button>
            ) : <span key={port} className="mono">{port}</span>)}
          </div>}
          {unavailable.length > 0 && <div className="port-picker-unavailable">
            <strong>In use &amp; reserved</strong>
            {unavailable.map(choice => <div key={choice.port}>
              <span className="mono">{choice.port}</span> · {portStatus(choice)}
            </div>)}
          </div>}
        </>}
      </div>
    </div>
  )
}

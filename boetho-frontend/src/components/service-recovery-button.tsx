import { useCallback } from 'react'
import { Square } from 'lucide-react'
import type { ProcessStatus } from '../model'
import { Button } from './ui/button'

export function ServiceRecoveryButton({ name, state, focusId, iconId, disabled, onClick }: {
  name: string
  state: ProcessStatus
  focusId: string
  iconId?: string
  disabled: boolean
  onClick: () => void
}) {
  const stopping = state.reason === 'migrating'
  const waiting = state.message?.startsWith('Waiting for Laravel migrations') || state.message?.startsWith('Migrations completed')
  const label = !stopping ? 'Retry' : waiting ? 'Stop startup' : 'Stop migrations'
  const moveFocus = useCallback((button: HTMLButtonElement) => {
    if (document.activeElement === button) document.getElementById(focusId)?.focus()
  }, [focusId])
  // Progress can finish while the button has focus, even without activation.
  const trackFocus = useCallback((button: HTMLButtonElement | null) => {
    if (button) return () => moveFocus(button)
  }, [moveFocus])
  return <Button ref={trackFocus} variant="outline" size={iconId ? 'icon' : 'sm'} id={iconId}
    className={iconId ? 'application-run' : undefined} title={iconId ? label : undefined}
    aria-label={`${label}${stopping ? ' for' : ''} ${name}`} disabled={disabled}
    onClick={event => { moveFocus(event.currentTarget); onClick() }}>
    {iconId ? <Square /> : label}
  </Button>
}

import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { Button } from './ui/button'

export function Modal({
  title,
  description,
  onClose,
  returnFocus,
  focusOnOpen,
  children,
}: {
  title: string
  description: string
  onClose: () => void
  returnFocus?: HTMLElement | null
  focusOnOpen?: () => HTMLElement | null
  children: ReactNode
}) {
  const opener = useRef(returnFocus ?? document.activeElement)
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal" onOpenAutoFocus={(event) => {
          const target = focusOnOpen?.()
          if (target) {
            event.preventDefault()
            target.focus()
          }
        }} onCloseAutoFocus={(event) => {
          if (opener.current instanceof HTMLElement && opener.current.isConnected) {
            event.preventDefault()
            opener.current.focus()
          }
        }}>
          <div className="modal-heading">
            <Dialog.Title className="modal-title">{title}</Dialog.Title>
            <Dialog.Description className="modal-description">{description}</Dialog.Description>
          </div>
          <Dialog.Close asChild>
            <Button variant="ghost" size="icon" className="modal-close" aria-label="Close dialog">
              <X />
            </Button>
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

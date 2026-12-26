import { useRef } from 'react'

type Props = {
  label: string
  width: number
  min: number
  max: number
  reverse?: boolean
  resize: (width: number) => void
}

export function Resize({ label, width, min, max, reverse, resize }: Props) {
  const start = useRef(0)
  const direction = reverse ? -1 : 1
  const change = (next: number) => resize(Math.max(min, Math.min(max, Math.round(next))))
  return <div className="db-resize" role="separator" tabIndex={0} aria-label={label}
    aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
    aria-valuetext={`${width} pixels`} title={`${label} · Drag or use left and right arrows`}
    onPointerDown={event => {
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = width - direction * event.clientX
    }}
    onPointerMove={event => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) change(start.current + direction * event.clientX)
    }}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft') change(width - direction * 16)
      else if (event.key === 'ArrowRight') change(width + direction * 16)
      else if (event.key === 'Home') change(min)
      else if (event.key === 'End') change(max)
      else return
      event.preventDefault()
    }} />
}

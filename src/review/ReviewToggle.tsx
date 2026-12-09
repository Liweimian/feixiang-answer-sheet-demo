import { useLayoutEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'

export function ReviewToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [position, setPosition] = useState({ left: window.innerWidth - 130, top: 58 })
  const dragged = useRef(false)
  const moved = useRef(false)
  const drag = useRef<{ x: number; y: number; left: number; top: number }>()

  useLayoutEffect(() => {
    const place = () => {
      const button = buttonRef.current
      if (!button) return
      const bounds = button.getBoundingClientRect()
      const clamp = (point: { left: number; top: number }) => ({
        left: Math.max(8, Math.min(window.innerWidth - bounds.width - 8, point.left)),
        top: Math.max(8, Math.min(window.innerHeight - bounds.height - 8, point.top)),
      })
      if (dragged.current) { setPosition((current) => clamp(current)); return }
      const download = [...document.querySelectorAll<HTMLButtonElement>('.editor-toolbar button')].find((element) => element.textContent?.trim() === '下载')
      const anchor = download?.getBoundingClientRect()
      if (anchor) setPosition(clamp({ left: anchor.right - bounds.width, top: anchor.bottom + 12 }))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [])

  return <button ref={buttonRef} type="button" className="studio-review-toggle print-hidden" style={{ left: position.left, top: position.top }} aria-label="需求文档" aria-expanded={open} aria-controls={open ? 'answer-sheet-review-sidebar' : undefined}
    onPointerDown={(event) => {
      if (event.button !== 0) return
      moved.current = false
      drag.current = { x: event.clientX, y: event.clientY, ...position }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={(event) => {
      const start = drag.current
      if (!start) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (!moved.current && Math.hypot(dx, dy) < 5) return
      moved.current = true
      dragged.current = true
      const bounds = event.currentTarget.getBoundingClientRect()
      setPosition({ left: Math.max(8, Math.min(window.innerWidth - bounds.width - 8, start.left + dx)), top: Math.max(8, Math.min(window.innerHeight - bounds.height - 8, start.top + dy)) })
    }}
    onPointerUp={() => { drag.current = undefined }}
    onPointerCancel={() => { drag.current = undefined }}
    onClick={() => { if (moved.current) { moved.current = false; return } onToggle() }}
  ><FileText size={17} />需求文档</button>
}

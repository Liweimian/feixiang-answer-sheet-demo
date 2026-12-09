import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function ReviewWindow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number }>()
  useEffect(() => {
    const clamp = () => {
      const element = ref.current
      if (!element) return
      const bounds = element.getBoundingClientRect()
      element.style.width = `${Math.min(bounds.width, window.innerWidth - 16)}px`
      element.style.height = `${Math.min(bounds.height, window.innerHeight - 16)}px`
      setPosition({ left: Math.max(8, Math.min(bounds.left, window.innerWidth - Math.min(bounds.width, window.innerWidth - 16) - 8)), top: Math.max(8, Math.min(bounds.top, window.innerHeight - Math.min(bounds.height, window.innerHeight - 16) - 8)) })
    }
    window.addEventListener('resize', clamp)
    return () => window.removeEventListener('resize', clamp)
  }, [])
  return createPortal(<div ref={ref} id="answer-sheet-review-sidebar" className="review-sidebar-content print-hidden" style={position ? { ...position, right: 'auto' } : undefined} onPointerDown={(event) => {
    const target = event.target as HTMLElement
    if (event.button !== 0 || !target.closest('.review-document-title') || target.closest('button, input, select, textarea')) return
    event.preventDefault()
    const element = event.currentTarget
    const bounds = element.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const move = (pointer: PointerEvent) => setPosition({
      left: Math.max(8, Math.min(window.innerWidth - bounds.width - 8, bounds.left + pointer.clientX - startX)),
      top: Math.max(8, Math.min(window.innerHeight - bounds.height - 8, bounds.top + pointer.clientY - startY)),
    })
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }}>{children}</div>, document.body)
}

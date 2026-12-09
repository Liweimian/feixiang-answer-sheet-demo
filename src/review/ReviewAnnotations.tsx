import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { reviewSections, type ReviewSelection } from './ReviewSidebar'

const targets: Record<string, { selector: string; edge?: 'right' }> = {
  '1': { selector: '.editor-back-link' },
  '2': { selector: '.editor-stage-subject' },
  '3': { selector: '.question-type-library h2', edge: 'right' },
  '4': { selector: '.workbench-layout-toolbar .layout-menu-trigger' },
  '5': { selector: '.paper-stack .answer-block-heading', edge: 'right' },
  '6': { selector: '.paper-stack [data-question-row], .paper-stack [data-answer-preset]' },
  '7': { selector: '.paper-stack :is(.slot-response-cells, .answer-preset-fill-blanks, .answer-rich-editor, .essay-area, .ruled-lines, .writing-grid, .blank-response-area)', edge: 'right' },
  '8': { selector: '[data-review-anchor="8"]', edge: 'right' },
  '9': { selector: '[data-review-anchor="9"]' },
  '10': { selector: '[data-review-anchor="10"]' },
  '11': { selector: '.studio-review-toggle', edge: 'right' },
}

type Bounds = { left: number; top: number; right: number; bottom: number }
type Annotation = { id: string; title: string; x: number; y: number; box: Bounds }

function readTarget(root: HTMLElement, id: string, inView: boolean) {
  const matches = (id === '11' ? document : root).querySelectorAll<HTMLElement>(targets[id].selector)
  const elements = id === '5' && !matches.length ? root.querySelectorAll<HTMLElement>('.paper-stack .paper-blocks') : matches
  let fallback: { element: HTMLElement; bounds: DOMRect; box: Bounds } | undefined
  for (const element of elements) {
    const bounds = element.getBoundingClientRect()
    if (bounds.width < 3 || bounds.height < 3) continue
    const clip = element.closest('.paper-viewport')?.getBoundingClientRect()
    const box = {
      left: Math.max(bounds.left, clip?.left ?? 0, 0),
      right: Math.min(bounds.right, clip?.right ?? window.innerWidth, window.innerWidth),
      top: Math.max(bounds.top, clip?.top ?? 0, 0),
      bottom: Math.min(bounds.bottom, clip?.bottom ?? window.innerHeight, window.innerHeight),
    }
    const candidate = { element, bounds, box }
    fallback ??= candidate
    if (box.right - box.left >= 12 && box.bottom - box.top >= 12 && bounds.top >= box.top - 2) return candidate
  }
  if (!inView) return fallback
}

export function ReviewAnnotations({ studioRef, selected, onSelect, onLocateResult }: {
  studioRef: RefObject<HTMLDivElement>
  selected?: ReviewSelection
  onSelect: (id: string) => void
  onLocateResult: (found: boolean) => void
}) {
  const [marks, setMarks] = useState<Annotation[]>([])

  useLayoutEffect(() => {
    const root = studioRef.current
    if (!root) return
    let frame = 0
    const measure = () => {
      const next: Annotation[] = []
      for (const { id, title } of reviewSections) {
        const target = readTarget(root, id, true)
        if (!target) continue
        const { box, bounds } = target
        const edge = targets[id].edge
        let x = edge === 'right' ? box.right + 2 : bounds.left - 7
        x = Math.max(14, Math.min(window.innerWidth - 14, x))
        let y = Math.max(14, box.top + Math.min(10, (box.bottom - box.top) / 2))
        if (target.element.closest('.editor-toolbar')) y = Math.min(box.bottom + 1, window.innerHeight - 14)
        // Adjacent question areas can start on the same line after a reflow.
        while (next.some((mark) => Math.abs(mark.x - x) < 26 && Math.abs(mark.y - y) < 26)) y += 27
        if (y < window.innerHeight - 13) next.push({ id, title, x, y, box })
      }
      setMarks((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    measure()
    const resize = new ResizeObserver(schedule)
    resize.observe(root)
    const viewport = root.querySelector('.paper-viewport')
    if (viewport) resize.observe(viewport)
    const mutation = new MutationObserver(schedule)
    mutation.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] })
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
    }
  }, [studioRef])

  useEffect(() => {
    const root = studioRef.current
    if (!root || selected?.source !== 'document') return
    const target = readTarget(root, selected.id, false)
    onLocateResult(Boolean(target))
    if (target?.element.closest('.paper-viewport')) {
      target.element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    }
  }, [selected, studioRef, onLocateResult])

  const active = marks.find(({ id }) => id === selected?.id)
  return createPortal(<div className="answer-sheet-review-annotations print-hidden" aria-label="答题卡页面标注">
    {active && <div className="review-region-outline" aria-hidden="true" style={{
      left: active.box.left, top: active.box.top, width: active.box.right - active.box.left, height: active.box.bottom - active.box.top,
    }} />}
    {marks.map(({ id, title, x, y }) => <button type="button" key={id} className="review-page-marker" data-review-marker={id} title={`${id}. ${title}`} aria-label={`标注 ${id}：${title}`} aria-current={selected?.id === id ? 'location' : undefined} style={{ left: x, top: y }} onClick={() => onSelect(id)}>{id}</button>)}
  </div>, document.body)
}

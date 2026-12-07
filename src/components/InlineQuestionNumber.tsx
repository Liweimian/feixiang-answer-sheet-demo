import { useStructureLock } from '../features/answer-sheet/structureLock'
import { useEffect, useRef, useState } from 'react'
import { Pencil } from 'lucide-react'

export function InlineQuestionNumber({ value, label, unit, min, max, step, placeholder = '不统一', alwaysShowStepper = false, onCommit }: {
  value?: number
  label: string
  unit: string
  min: number
  max?: number
  step: number
  placeholder?: string
  alwaysShowStepper?: boolean
  onCommit: (value: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value === undefined ? '' : String(Number(value.toFixed(2))))
  const trigger = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const displayValue = value === undefined ? undefined : Number(value.toFixed(2))
  useEffect(() => setDraft(displayValue === undefined ? '' : String(displayValue)), [displayValue])
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false
      trigger.current?.focus()
    }
  }, [editing])

  const locked = useStructureLock()
  if (locked && /题量|选项|空数|小题数/.test(label)) return <span className="question-structure-input">{displayValue ?? placeholder} {unit}</span>
  if (alwaysShowStepper) {
    const commit = (raw: string) => {
      const next = Number(raw)
      if (!raw || !Number.isFinite(next) || next < min || max !== undefined && next > max) {
        setDraft(displayValue === undefined ? '' : String(displayValue))
        return
      }
      if (next !== displayValue) onCommit(next)
      setDraft(String(next))
    }
    const adjust = (direction: -1 | 1) => {
      const base = Number.isFinite(Number(draft)) && draft !== '' ? Number(draft) : displayValue ?? min
      commit(String(Math.max(min, Math.min(max ?? Infinity, Number((base + direction * step).toFixed(2))))))
    }
    return <span className="question-structure-input question-score-stepper">
      <span className="question-score-stepper-field">
        <input type="number" min={min} max={max} step={step} value={draft} aria-label={label}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } else if (event.key === 'Escape') { setDraft(displayValue === undefined ? '' : String(displayValue)); event.currentTarget.blur() } }} />
        <span className="question-score-stepper-controls">
          <button type="button" aria-label={`${label}增加${step}分`} onPointerDown={(event) => event.preventDefault()} onClick={() => adjust(1)}>▲</button>
          <button type="button" aria-label={`${label}减少${step}分`} onPointerDown={(event) => event.preventDefault()} onClick={() => adjust(-1)}>▼</button>
        </span>
      </span>
      <span>{unit}</span>
    </span>
  }
  return <span className="question-structure-input">
    {editing ? <input
      type="number"
      min={min}
      max={max}
      step={step}
      defaultValue={displayValue}
      aria-label={label}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => {
        const field = event.currentTarget
        if (field.validity.valid && Number.isFinite(field.valueAsNumber) && field.valueAsNumber !== displayValue) onCommit(field.valueAsNumber)
        setEditing(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        restoreFocus.current = true
        if (event.key === 'Escape') event.currentTarget.value = displayValue === undefined ? '' : String(displayValue)
        event.currentTarget.blur()
      }}
    /> : <button ref={trigger} type="button" className="question-inline-number" aria-label={`编辑${label}，当前 ${displayValue ?? placeholder}`} title={`点击修改${label}`} onClick={() => setEditing(true)}>{displayValue ?? placeholder}<Pencil className="question-inline-edit-icon" size={10} aria-hidden="true" /></button>}
    {(editing || displayValue !== undefined) && <span>{unit}</span>}
  </span>
}

import { renderToStaticMarkup } from 'react-dom/server'
import { useStructureLock } from '../features/answer-sheet/structureLock'
import { InlineQuestionNumber } from './InlineQuestionNumber'
import { editableQuestionGroup, MAX_CHOICE_OPTIONS, MIN_CHOICE_OPTIONS } from '../features/answer-sheet/directQuestionEdit'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { MetisInput, MetisInputNumber, MetisSelect } from '@yuanfudao/metis-web-component'
import { AlignCenter, AlignLeft, AlignRight, Bold, ChevronDown, Combine, GripVertical, Image, Italic, LockKeyhole, ListOrdered, MoreHorizontal, Network, Omega, Pencil, Plus, Scissors, SlidersHorizontal, Sigma, Table2, Trash2, Underline } from 'lucide-react'
import { isQuestionBlockKind, type AnswerBlock, type AnswerBlockKind, type ContentElement, type FillSlotSetting, type FillSlotStyle, type FloatingContentObject, type ManualScoreStyle, type ObjectiveSortMode, type SlashScoreStyle, type SubquestionNumberStyle } from '../features/answer-sheet/types'
import { formatQuestionRange, moduleTitleWithoutQuestionRange, questionNumbers } from '../features/answer-sheet/range'
import { sourceParts } from '../features/answer-sheet/operations'

interface AnswerBlockViewProps {
  block: AnswerBlock
  subject?: string
  layout: { x: number; y: number; width: number }
  seamlessTop?: boolean
  seamlessLeft?: boolean
  selected: boolean
  multiSelected?: boolean
  locked?: boolean
  onSelect: (additive?: boolean) => void
  onTitleCommit?: (title: string) => void
  onMoveCommit?: (x: number, y: number, page: number) => void
  onResizeCommit?: (height: number, width: number) => void
  onToggleContent?: (element: ContentElement) => void
  questionSelection?: { number: number; subIndex?: number; expandDetails?: boolean }
  selectedQuestionNumbers?: number[]
  batchSelectionMode?: boolean
  onQuestionAction?: (number: number | undefined, action: string, value?: number, editedSubIndex?: number) => void
  onUpdateBlock?: (patch: Partial<AnswerBlock>) => void
  onInsertAfter?: (kind: AnswerBlockKind, responseStyle?: AnswerBlock['responseStyle'], position?: 'before' | 'after') => void
  onSplitMerged?: () => void
  onMergeSelected?: () => void
  mergeToolbarOwner?: boolean
  canMergeSelected?: boolean
  mergeTooltip?: string
  onDeleteBlock?: () => void
  onUndo?: () => void
  onRedo?: () => void
  questionAnswer?: boolean
  questionContext?: string
  objectiveSortMode?: ObjectiveSortMode
  objectiveMerge?: boolean
  subjectiveAnswerStyle?: 'blank' | 'lines'
  subjectiveLineHeight?: number
  showHeaderDivider?: boolean
  subjectiveManualGrading?: boolean
  manualScoreStyle?: ManualScoreStyle
  fillBlankManualGrading?: boolean
  allowHalfScore?: boolean
  embeddedPart?: boolean
  activeMixedPartSelection?: { id: string; number: number; subIndex?: number; expandDetails?: boolean }
  activeMixedSelectedQuestionNumbers?: number[]
}

function objectiveOptions(mode: AnswerBlock['objectiveMode'], count: number, subject?: string) {
  return mode === 'judge' ? subject === '英语' ? ['T', 'F'] : ['√', '×'] : Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index))
}

function QuestionPrefix({ value = '', number, numberText, onCommit }: { value?: string; number: number; numberText: string; onCommit?: (number: number, value: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  useEffect(() => { if (!editing) setDraft(value) }, [value, editing])
  if (!onCommit) return <span>{value}{numberText}</span>
  const commit = () => { onCommit(number, draft.trim()); setEditing(false) }
  return editing ? <><input className="question-prefix-input" style={{ width: `${Math.max(52, Math.min(240, (draft.length + 2) * 9))}px` }} autoFocus value={draft} aria-label={`第${number}题题号前文字`} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setDraft(value); setEditing(false) } }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} />{numberText}</>
    : <span className="question-number-editable" title="双击题号，在序号前输入文字" onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation(); setEditing(true) }}>{value}{numberText}</span>
}

function ObjectiveGrid({ block, subject, compact = false, sortMode = 'number-horizontal-option-horizontal', merged = true, onPrefixChange }: { block: AnswerBlock; subject?: string; compact?: boolean; sortMode?: ObjectiveSortMode; merged?: boolean; onPrefixChange?: (number: number, value: string) => void }) {
  const questions = questionNumbers(block.range)
  if (questions.length === 0) return <div className="unconfigured-block">请在左侧设置题号范围与分值</div>
  const draft = block.questionGroupDraft
  const mode = block.objectiveMode ?? (draft?.type === 'judge' ? 'judge' : undefined)
  const maxOptionCount = mode === 'judge' ? 2 : Math.max(block.optionCount ?? 4, ...(draft?.items.flatMap((item) => [item.optionCount, ...(item.subquestionOptionCounts ?? [])]) ?? []))
  const labelWidth = (block.answerSlotCounts?.some(Boolean) ? 34 : 24) + Math.max(0, ...Object.values(block.questionPrefixes ?? {}).map((prefix) => prefix.length * 9))
  const rowWidth = Math.max(102, labelWidth + 18 * maxOptionCount)
  const rowCount = questions.reduce((sum, _, index) => sum + Math.max(1, block.answerSlotCounts?.[index] ?? 0), 0)
  const verticalOptions = sortMode === 'number-horizontal-option-vertical'
  return (
    <div
      className={`objective-grid adaptive sort-${sortMode} ${merged ? 'layout-merged' : ''} ${compact ? 'compact' : ''}`}
      style={{ '--objective-rows': Math.min(rowCount, Math.max(1, block.itemsPerColumn ?? 10)), '--objective-row-width': `${rowWidth}px` } as CSSProperties}
    >
      {questions.flatMap((no, questionIndex) => {
        const subCount = block.answerSlotCounts?.[questionIndex] ?? 0
        const item = draft?.items.find((entry) => entry.number === no)
        return Array.from({ length: Math.max(1, subCount) }, (_, index) => {
          const subIndex = subCount > 0 ? index : undefined
          const count = (subIndex === undefined ? item?.optionCount : item?.subquestionOptionCounts?.[subIndex] ?? item?.optionCount) ?? block.optionCount ?? 4
          const options = objectiveOptions(mode, count, subject)
          return <div key={`${no}-${index}`} className="bubble-row" data-question-row={no} data-subquestion-index={subIndex} style={{ gridTemplateColumns: verticalOptions ? `${labelWidth}px` : `${labelWidth}px repeat(${options.length}, 18px)` }}>
            <b data-question-number={no} data-subquestion-index={subIndex}><QuestionPrefix value={block.questionPrefixes?.[String(no)]} number={no} numberText={subIndex === undefined ? String(no) : `${no}（${subIndex + 1}）`} onCommit={onPrefixChange} /></b>
            {options.map((option) => <span key={option}>[{option}]</span>)}
          </div>
        })
      })}
    </div>
  )
}

function questionHitRows(root: HTMLElement) {
  const rows = [...root.querySelectorAll<HTMLElement>('[data-question-row]')]
  const standaloneLabels = [...root.querySelectorAll<HTMLElement>('[data-question-number]:not([data-subquestion-index])')]
    .filter((label) => !label.closest('[data-question-row]'))
  return [...rows, ...standaloneLabels].filter((element) => element.getClientRects().length > 0)
}

function nearestQuestionRow(rows: HTMLElement[], x: number, y: number) {
  return rows.reduce<HTMLElement | null>((closest, candidate) => {
    const distance = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect()
      const dx = Math.max(rect.left - x, 0, x - rect.right)
      const dy = Math.max(rect.top - y, 0, y - rect.bottom)
      return dx * dx + dy * dy
    }
    const candidateDistance = distance(candidate)
    const closestDistance = closest ? distance(closest) : Infinity
    return !closest || candidateDistance < closestDistance || candidateDistance === closestDistance && candidate.getBoundingClientRect().height < closest.getBoundingClientRect().height ? candidate : closest
  }, null)
}

function RuledLines({ count, dashed = false, lineHeight }: { count: number; dashed?: boolean; lineHeight?: number }) {
  return (
    <div
      className={`ruled-lines ${dashed ? 'dashed' : ''}`}
      style={lineHeight ? { gridAutoRows: `${lineHeight}px` } : undefined}
    >
      {Array.from({ length: count }, (_, index) => <span key={index} />)}
    </div>
  )
}

const circledNumbers = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳']
const chineseNumbers = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const romanNumbers = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix']
const slotKeyboardRows = [
  { label: '数字', values: Array.from({ length: 9 }, (_, index) => String(index + 1)) },
  { label: '括号', values: Array.from({ length: 9 }, (_, index) => `（${index + 1}）`) },
  { label: '圆圈', values: circledNumbers.slice(0, 9) },
  { label: '罗马小写', values: romanNumbers },
  { label: '罗马大写', values: romanNumbers.map((value) => value.toUpperCase()) },
  { label: '字母小写', values: Array.from({ length: 9 }, (_, index) => String.fromCharCode(97 + index)) },
  { label: '字母大写', values: Array.from({ length: 9 }, (_, index) => String.fromCharCode(65 + index)) },
]

function splitSlotLabels(value: string) {
  return value.split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean)
}

function slotNumberFromLabel(label: string, fallback: number) {
  const digit = label.match(/\d+/)?.[0]
  if (digit) return Number(digit)
  const circleIndex = circledNumbers.indexOf(label)
  if (circleIndex >= 0) return circleIndex + 1
  const chineseIndex = chineseNumbers.findIndex((value) => label.includes(value))
  if (chineseIndex >= 0) return chineseIndex + 1
  return fallback
}

function formatSubquestionNumber(value: number, style: SubquestionNumberStyle = 'paren') {
  if (style === 'circle') return circledNumbers[value - 1] ?? `㊉${value}`
  if (style === 'plain') return `${value}.`
  if (style === 'chinese') return `${chineseNumbers[value - 1] ?? value}、`
  return `（${value}）`
}

function scoreKeys(block: AnswerBlock) {
  return questionNumbers(block.range).flatMap((number, questionIndex) => {
    const count = block.answerSlotCounts?.[questionIndex] ?? 0
    const slots = block.answerSlotNumbers?.[questionIndex] ?? Array.from({ length: count }, (_, index) => index + 1)
    return count > 0 ? slots.map((slot) => `${number}.${slot}`) : [String(number)]
  })
}

function questionScore(block: AnswerBlock, key: string) {
  if (block.questionGroupDraft?.type === 'fill' && !key.includes('.')) {
    const item = block.questionGroupDraft.items.find((entry) => String(entry.number) === key)
    if (item) return item.score
  }
  if (!block.showUnitScore) return undefined
  if (block.questionScores?.[key] !== undefined) return block.questionScores[key]
  const keys = scoreKeys(block)
  if (!keys.length || block.score === undefined) return undefined
  return Number((block.score / keys.length).toFixed(2))
}

const QuestionScoreEditContext = createContext<((scoreKey: string, score: number) => void) | null>(null)

function QuestionScore({ block, scoreKey, fallbackScore }: { block: AnswerBlock; scoreKey: string; fallbackScore?: number }) {
  const score = fallbackScore ?? questionScore(block, scoreKey)
  const onScoreChange = useContext(QuestionScoreEditContext)
  const [editing, setEditing] = useState(false)
  if (score === undefined) return null
  return <small className="question-unit-score" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>（{onScoreChange
    ? editing ? <input type="number" min={0} max={300} step={0.5} defaultValue={score} autoFocus aria-label={`修改第${scoreKey}题分值`}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => { if (event.currentTarget.validity.valid && Number.isFinite(event.currentTarget.valueAsNumber) && event.currentTarget.valueAsNumber !== score) onScoreChange(scoreKey, event.currentTarget.valueAsNumber); setEditing(false) }}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = String(score); event.currentTarget.blur() } }} />
      : <button type="button" title="点击修改分值" aria-label={`修改第${scoreKey}题分值，当前${score}分`} onClick={() => setEditing(true)}>{score}</button>
    : score}分）</small>
}

function escapeAnswerText(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function defaultBlankAnswerHtml(block: AnswerBlock, subject?: string) {
  return questionNumbers(block.range).flatMap((number, questionIndex) => {
    const subCount = block.answerSlotCounts?.[questionIndex] ?? 0
    const slots = block.answerSlotNumbers?.[questionIndex] ?? Array.from({ length: subCount }, (_, index) => index + 1)
    if (subCount > 0) {
      const numberStyle = block.answerSlotNumberStyles?.[questionIndex] ?? 'paren'
      const labels = block.answerSlotLabels?.[questionIndex]
      return slots.map((slot, slotIndex) => {
        const label = labels?.[slotIndex] ?? formatSubquestionNumber(slot, numberStyle)
        const score = questionScore(block, `${number}.${slot}`)
        const parent = slotIndex === 0 ? `<b contenteditable="false" data-question-number="${number}">${escapeAnswerText(block.questionPrefixes?.[String(number)] ?? '')}${number}.</b>` : ''
        const item = block.questionGroupDraft?.items.find((entry) => entry.number === number)
        const blankCount = block.questionGroupDraft?.type === 'comprehensive' && item?.subquestionTypes?.[slotIndex] === 'fill'
          ? Math.max(1, item.subquestionBlankCounts?.[slotIndex] ?? 1)
          : 0
        const subType = block.questionGroupDraft?.type === 'comprehensive' ? item?.subquestionTypes?.[slotIndex] : undefined
        const choices = subType === 'single' || subType === 'multiple' || subType === 'judge'
          ? `<span class="answer-preset-choice-options" contenteditable="false" aria-label="${subType === 'judge' ? '判断' : subType === 'single' ? '单选' : '多选'}题选项">${objectiveOptions(subType, subType === 'judge' ? 2 : item?.subquestionOptionCounts?.[slotIndex] ?? item?.optionCount ?? 4, subject).map((option) => `<span>[${option}]</span>`).join('')}</span>`
          : ''
        const displayScore = item?.subquestionScores?.[slotIndex] ?? score ?? (subCount > 0 ? (item?.score ?? 0) / subCount : undefined)
        const blanks = blankCount ? `<span class="answer-preset-fill-blanks" contenteditable="false" aria-label="${blankCount}个填空">${Array.from({ length: blankCount }, (_, blankIndex) => {
          const key = `${number}.${slotIndex + 1}.${blankIndex + 1}`
          const setting = block.answerSlotSettings?.[key]
          const style = ['lines', 'bracket', 'squares', 'composition', 'tian', 'mi', 'four-line'].includes(setting?.style ?? '') ? setting?.style : 'lines'
          const count = Math.max(1, Math.min(style === 'composition' ? 200 : 40, setting?.count ?? (style === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(style ?? '') ? 4 : 1)))
          const width = setting?.widthPercent ?? 100
          const blankLabel = blankCount > 1 ? `<span class="answer-preset-blank-number" aria-hidden="true">${escapeAnswerText(block.answerBlankLabels?.[key] ?? String(circledNumbers[blankIndex] ?? blankIndex + 1))}</span>` : ''
          return `<span class="answer-preset-blank answer-preset-style-${style}" data-blank-key="${key}" data-blank-index="${blankIndex}" title="点击设置第${blankIndex + 1}空分值${style === 'lines' ? '，拖动右端调整长度' : ''}">${blankLabel}<span class="answer-preset-blank-cells">${Array.from({ length: count }, () => `<i class="answer-preset-blank-line"${style === 'lines' ? ` style="width:${Math.max(28, Math.min(900, width)) * .56}px"` : ''}></i>`).join('')}</span>${style === 'lines' ? '<span class="answer-preset-blank-handle" aria-hidden="true">◀▶</span>' : ''}</span>`
        }).join('')}</span>` : ''
        return `<div data-answer-preset="true">${parent}<b class="answer-preset-subnumber" contenteditable="false" data-question-number="${number}" data-subquestion-index="${slotIndex}">${escapeAnswerText(label)}</b>${displayScore === undefined ? '' : blankCount > 1 ? `<span class="answer-preset-score is-total" contenteditable="false">（${displayScore}分）</span>` : `<span class="answer-preset-score" contenteditable="false">（<input class="answer-preset-score-input" type="number" min="0" max="300" step="0.5" value="${displayScore}" data-score-number="${number}" data-score-subindex="${slotIndex}" aria-label="第${number}题第${slotIndex + 1}小题分值" />分）</span>`}${blanks}${choices}</div>`
      })
    }
    const item = block.questionGroupDraft?.items.find((entry) => entry.number === number)
    const score = item?.score ?? questionScore(block, String(number)) ?? (block.score === undefined ? undefined : block.score / Math.max(1, questionNumbers(block.range).length))
    return [`<div data-answer-preset="true"><b contenteditable="false" data-question-number="${number}">${escapeAnswerText(block.questionPrefixes?.[String(number)] ?? '')}${number}.</b>${score === undefined ? '' : `<span class="answer-preset-score" contenteditable="false">（<input class="answer-preset-score-input" type="number" min="0" max="300" step="0.5" value="${score}" data-score-number="${number}" aria-label="第${number}题分值" />分）</span>`}</div>`]
  }).join('')
}

function hasOnlyGeneratedAnswerContent(html: string | undefined) {
  if (!html || typeof document === 'undefined') return true
  const template = document.createElement('template')
  template.innerHTML = html
  template.content.querySelectorAll('[data-question-number], .answer-preset-score, .answer-preset-fill-blanks, .answer-preset-choice-options').forEach((element) => element.remove())
  return !template.content.textContent?.trim() && !template.content.querySelector('img, table, svg, input, video')
}

function joinLegacyBlankAnswerRows(html: string) {
  if (!html.includes('data-subquestion-index="0"') || typeof document === 'undefined') return html
  const template = document.createElement('template')
  template.innerHTML = html
  let changed = false
  for (const row of template.content.querySelectorAll<HTMLElement>('[data-answer-preset="true"]')) {
    const question = row.querySelector<HTMLElement>('[data-question-number]:not([data-subquestion-index])')
    const next = row.nextElementSibling
    const first = next?.querySelector<HTMLElement>('[data-subquestion-index="0"]')
    if (!question || row.querySelector('[data-subquestion-index]') || !first || !next?.matches('[data-answer-preset="true"]')
      || first.dataset.questionNumber !== question.dataset.questionNumber) continue
    next.prepend(question)
    if (row.textContent?.trim() || row.children.length) next.append(...row.childNodes)
    row.remove()
    changed = true
  }
  if (!changed) return html
  for (const label of template.content.querySelectorAll<HTMLElement>('[data-answer-preset="true"] b[data-subquestion-index]')) {
    if (label.classList.contains('answer-preset-subnumber')) continue
    label.textContent = label.textContent?.trimStart() ?? ''
    label.classList.add('answer-preset-subnumber')
  }
  return template.innerHTML
}

function syncComprehensiveBlankControls(html: string, block: AnswerBlock, subject?: string) {
  if (typeof document === 'undefined') return html
  const existing = document.createElement('template')
  const generated = document.createElement('template')
  existing.innerHTML = html
  generated.innerHTML = defaultBlankAnswerHtml(block, subject)
  const rows = [...existing.content.querySelectorAll<HTMLElement>('[data-answer-preset="true"]')]
  const freshRows = [...generated.content.querySelectorAll<HTMLElement>('[data-answer-preset="true"]')]
  for (const row of rows) {
    const label = row.querySelector<HTMLElement>('[data-subquestion-index]') ?? row.querySelector<HTMLElement>('[data-question-number]')
    if (!label) continue
    const fresh = freshRows.find((candidate) => {
      const nextLabel = candidate.querySelector<HTMLElement>('[data-subquestion-index]') ?? candidate.querySelector<HTMLElement>('[data-question-number]')
      return nextLabel?.dataset.questionNumber === label.dataset.questionNumber && nextLabel?.dataset.subquestionIndex === label.dataset.subquestionIndex
    })
    const parentNumber = row.querySelector<HTMLElement>('b[data-question-number]:not([data-subquestion-index])')
    const freshParentNumber = fresh?.querySelector<HTMLElement>('b[data-question-number]:not([data-subquestion-index])')
    if (parentNumber && freshParentNumber) parentNumber.textContent = freshParentNumber.textContent
    const newScore = fresh?.querySelector('.answer-preset-score')
    row.querySelectorAll('.answer-preset-score').forEach((score) => score.remove())
    if (newScore) {
      const following = label.nextSibling
      if (following?.nodeType === Node.TEXT_NODE) following.textContent = (following.textContent ?? '').replace(/^[\s\u3000]*(?:（\d+(?:\.\d+)?分）)?/, '')
      label.after(newScore.cloneNode(true))
    }
    if (block.questionGroupDraft?.type !== 'comprehensive') continue
    const oldBlanks = row.querySelector('.answer-preset-fill-blanks')
    const newBlanks = fresh?.querySelector('.answer-preset-fill-blanks')
    if (oldBlanks && newBlanks) {
      oldBlanks.replaceWith(newBlanks.cloneNode(true))
    }
    else if (!oldBlanks && newBlanks) row.append(newBlanks.cloneNode(true))
    else oldBlanks?.remove()
    row.querySelectorAll('.answer-preset-choice-options').forEach((options) => options.remove())
    const newChoices = fresh?.querySelector('.answer-preset-choice-options')
    if (newChoices) (row.querySelector('.answer-preset-score') ?? label).after(newChoices.cloneNode(true))
  }
  return existing.innerHTML
}

/** Refresh generated question rows while keeping text typed into the answer area. */
export function refreshBlankAnswerHtml(previous: AnswerBlock, next: AnswerBlock, removedParts?: ReadonlyMap<number, readonly number[]>, subject?: string) {
  if (previous.answerRichText === undefined) return undefined
  const oldMarkup = defaultBlankAnswerHtml(previous, subject)
  const newMarkup = defaultBlankAnswerHtml(next, subject)
  if (oldMarkup === newMarkup) return previous.answerRichText
  const parse = (html: string) => {
    const template = document.createElement('template')
    template.innerHTML = html
    return template.content
  }
  const prior = parse(oldMarkup)
  const edited = parse(joinLegacyBlankAnswerRows(previous.answerRichText))
  const result = parse(newMarkup)
  const presetRows = (root: DocumentFragment) => [...root.querySelectorAll<HTMLElement>('[data-answer-preset="true"]')]
  const rowKey = (row: HTMLElement) => {
    const label = row.querySelector<HTMLElement>('[data-subquestion-index]') ?? row.querySelector<HTMLElement>('[data-question-number]')
    return label && `${label.dataset.questionNumber}:${label.dataset.subquestionIndex ?? ''}`
  }
  const originalRows = new Map(presetRows(prior).map((row) => [rowKey(row), row]))
  const nextRows = new Map(presetRows(result).map((row) => [rowKey(row), row]))
  for (const row of presetRows(edited)) {
    const key = rowKey(row)
    const original = originalRows.get(key)
    if (!original || !key) continue
    const [number, subIndex] = key.split(':')
    const removals = removedParts?.get(Number(number)) ?? []
    const index = Number(subIndex)
    const destination = subIndex !== '' && removals.includes(index) ? undefined : nextRows.get(
      subIndex === '' ? key : `${number}:${index - removals.filter((removed) => removed < index).length}`,
    ) ?? (subIndex === '' ? nextRows.get(`${number}:0`) : undefined)
    const remainder = row.cloneNode(true) as HTMLElement
    remainder.querySelectorAll('[data-question-number], .answer-preset-fill-blanks, .answer-preset-choice-options, .answer-preset-score').forEach((label) => label.remove())
    const lastLabel = original.querySelector('[data-subquestion-index]') ?? original.querySelector('[data-question-number]')
    const originalPrefix = lastLabel?.nextSibling?.textContent ?? ''
    const first = remainder.firstChild
    if (first?.nodeType === Node.TEXT_NODE && first.textContent?.startsWith(originalPrefix)) {
      first.textContent = first.textContent.slice(originalPrefix.length)
    }
    if (destination) destination.append(...remainder.childNodes)
    else if (remainder.textContent?.trim() || remainder.children.length) {
      remainder.removeAttribute('data-answer-preset')
      result.append(remainder)
    }
    row.remove()
  }
  result.append(...edited.childNodes)
  const template = document.createElement('template')
  template.content.append(result)
  return template.innerHTML
}

function ManualScoreRail({ score, mode, allowHalfScore = false, inline = false }: { score: number; mode: SlashScoreStyle; allowHalfScore?: boolean; inline?: boolean }) {
  const wholeMax = Math.floor(Math.max(0, score))
  const deduct = mode === 'slash-deduct'
  const firstValue = deduct ? 1 : 0
  const label = deduct ? '划线扣分' : '划线加分'
  const inlineClass = inline ? ' inline-score-rail' : ''
  const halfScore = allowHalfScore && (!deduct || score >= 0.5) && <i className="half-score">{deduct ? '−0.5' : '0.5'}</i>

  if (deduct && wholeMax === 0 && !halfScore) return null

  if (wholeMax > 20) {
    return <div className={`digit-score-rail${inlineClass}`} role="group" aria-label={label}>
      <span>{deduct ? '扣分十位' : '十位'}</span>
      {Array.from({ length: Math.floor(wholeMax / 10) + 1 - firstValue }, (_, index) => <i key={`t${index}`}>{index + firstValue}</i>)}
      <span>个位</span>
      {Array.from({ length: 10 - firstValue }, (_, index) => <i key={`o${index}`}>{index + firstValue}</i>)}
      {halfScore}
    </div>
  }

  return <div className={`slash-score-rail${inlineClass}`} role="group" aria-label={label}>
    {Array.from({ length: wholeMax + 1 - firstValue }, (_, index) => {
      const value = deduct ? index + firstValue : wholeMax - index
      return <i key={value}>{deduct ? `−${value}` : value}</i>
    })}
    {halfScore}
  </div>
}

function AnswerMarks({ block, onPrefixChange }: { block: AnswerBlock; onPrefixChange?: (number: number, value: string) => void }) {
  const numbers = questionNumbers(block.range)
  const mark = block.responseStyle === 'square' ? '□' : '（　）'
  return <div className="answer-marks">{numbers.map((number) => <span key={number} data-question-row={number}><b data-question-number={number}><QuestionPrefix value={block.questionPrefixes?.[String(number)]} number={number} numberText={`${number}.`} onCommit={onPrefixChange} /></b><QuestionScore block={block} scoreKey={String(number)} />{mark}</span>)}</div>
}

function GridPaper({ rows = 8, cells, variant = 'grid' }: { rows?: number; cells?: number; variant?: 'grid' | 'tian' | 'mi' }) {
  const count = Math.max(12, Math.min(2000, cells ?? rows * 12))
  const countMarkers = cells ? Array.from({ length: Math.floor(count / 200) }, (_, index) => (index + 1) * 200) : []
  return (
    <div className={`writing-grid writing-grid-${variant} ${cells ? 'writing-grid-composition' : ''}`}>
      {Array.from({ length: count }, (_, index) => <i key={index} />)}
      {countMarkers.map((marker) => (
        <span
          key={marker}
          className="writing-count-marker"
          style={{ top: `${marker / count * 100}%` }}
          aria-label={`已到 ${marker} 字`}
        >▲ {marker}字</span>
      ))}
    </div>
  )
}

const compositionRowHeight = 18
const compositionRowGap = 5

function compositionBlockHeight(rows: number, reservedHeight: number) {
  const safeRows = Math.max(1, Math.min(40, Math.round(rows)))
  return reservedHeight + safeRows * compositionRowHeight + Math.max(0, safeRows - 1) * compositionRowGap
}

function essayLinesBlockHeight(lines: number) {
  return 72 + Math.max(1, Math.min(40, Math.round(lines))) * 14
}

function compositionRowsForWords(words: number) {
  return Math.max(1, Math.ceil(Math.max(20, words) / 20))
}

function selectNumber(value: unknown, fallback: number) {
  const raw = typeof value === 'object' && value !== null && 'value' in value
    ? (value as { value?: unknown }).value
    : value
  const next = Number(raw)
  return Number.isFinite(next) ? next : fallback
}

function ShortAnswerContent({
  block,
  subject,
  fillModule = false,
  lineHeight = 16,
  activeSlotKey,
  onSlotClick,
  onSlotSettingChange,
  showInlineHandwriteScore = false,
  inlineSlashScoreStyle,
  fillBlankManualGrading = false,
  allowHalfScore = false,
  onPrefixChange,
}: {
  block: AnswerBlock
  subject?: string
  fillModule?: boolean
  lineHeight?: number
  activeSlotKey?: string | null
  onSlotClick?: (slotKey: string) => void
  onSlotSettingChange?: (slotKey: string, patch: Partial<FillSlotSetting>) => void
  showInlineHandwriteScore?: boolean
  fillBlankManualGrading?: boolean
  inlineSlashScoreStyle?: SlashScoreStyle
  allowHalfScore?: boolean
  onPrefixChange?: (number: number, value: string) => void
}) {
  const [resizingSlotKey, setResizingSlotKey] = useState<string | null>(null)
  const [slotResizePreview, setSlotResizePreview] = useState<{ slotKey: string; widthPercent: number } | null>(null)
  const count = block.lineCount ?? 4
  const numbers = questionNumbers(block.range)
  const gradingItems = editableQuestionGroup(block).items
  const dashed = block.lineStyle === 'dashed'
  const beginSlotResize = (event: React.PointerEvent<HTMLSpanElement>, slotKey: string, initialWidthPercent: number) => {
    if (!onSlotSettingChange) return
    event.preventDefault()
    event.stopPropagation()
    const item = event.currentTarget.closest('.fill-slot-item') as HTMLElement | null
    if (!item) return
    const startX = event.clientX
    const itemWidth = Math.max(1, item.getBoundingClientRect().width)
    const baseUnitWidth = Math.max(1, itemWidth / (Math.min(initialWidthPercent, 300) / 100))
    let nextWidthPercent = initialWidthPercent
    setResizingSlotKey(slotKey)
    setSlotResizePreview({ slotKey, widthPercent: initialWidthPercent })
    const move = (moveEvent: PointerEvent) => {
      nextWidthPercent = Math.max(28, Math.min(900, initialWidthPercent + ((moveEvent.clientX - startX) / baseUnitWidth) * 100))
      setSlotResizePreview({ slotKey, widthPercent: nextWidthPercent })
    }
    const finish = () => {
      setResizingSlotKey(null)
      setSlotResizePreview(null)
      onSlotSettingChange(slotKey, { widthPercent: Number(nextWidthPercent.toFixed(1)) })
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }
  if (fillModule && block.answerVariant === 'fill' && !block.answerSlotCounts?.length) {
    const fullLineCount = Math.max(1, Math.round(count))
    return <div className="full-module-answer"><div className="answer-number-strip">{numbers.map((number) => <b data-question-number={number} key={number}><QuestionPrefix value={block.questionPrefixes?.[String(number)]} number={number} numberText={`${number}.`} onCommit={onPrefixChange} /><QuestionScore block={block} scoreKey={String(number)} /></b>)}</div><RuledLines count={fullLineCount} dashed={dashed} /></div>
  }
  if (block.responseStyle === 'grid' && !block.questionResponseStyles && numbers.length > 0) {
    const totalRows = compositionRowsForWords(block.wordCount ?? 400)
    const baseRows = Math.floor(totalRows / numbers.length)
    const remainder = totalRows % numbers.length
    return <div className="short-answer-groups composition-answer-groups">{numbers.map((no, index) => {
      const rows = Math.max(1, baseRows + (index < remainder ? 1 : 0))
      return <div key={no} data-question-row={no}><b data-question-number={no}><QuestionPrefix value={block.questionPrefixes?.[String(no)]} number={no} numberText={`${no}.`} onCommit={onPrefixChange} /><QuestionScore block={block} scoreKey={String(no)} /></b><GridPaper rows={rows} cells={rows * 20} /></div>
    })}</div>
  }
  if ((block.answerVariant === 'solution' || block.questionGroupDraft?.type === 'comprehensive') && numbers.length > 0) {
    return <div className="solution-question-groups" style={{ paddingTop: block.responseStyle === 'blank' ? `${(block.leadingBlankLines ?? 0) * lineHeight}px` : undefined }}>{numbers.map((no, questionIndex) => {
      const item = gradingItems.find((entry) => entry.number === no)
      const questionStyle = block.questionResponseStyles?.[String(no)] ?? block.responseStyle
      const subCount = block.answerSlotCounts?.[questionIndex] ?? 0
      const totalLines = block.questionLineCounts?.[String(no)] ?? Math.max(2, Math.floor(count / Math.max(1, numbers.length)))
      const slots = subCount > 0 ? (block.answerSlotNumbers?.[questionIndex] ?? Array.from({ length: subCount }, (_, index) => index + 1)) : [0]
      const numberStyle = block.answerSlotNumberStyles?.[questionIndex] ?? 'paren'
      const labels = block.answerSlotLabels?.[questionIndex]
      return <section key={no} data-question-row={no}><b data-question-number={no}><QuestionPrefix value={block.questionPrefixes?.[String(no)]} number={no} numberText={`${no}.`} onCommit={onPrefixChange} /></b>{slots.map((slot, slotIndex) => {
        const subType = block.questionGroupDraft?.type === 'comprehensive' ? item?.subquestionTypes?.[slotIndex] : undefined
        const optionCount = item?.subquestionOptionCounts?.[slotIndex] ?? item?.optionCount ?? 4
        const blankCount = item?.subquestionBlankCounts?.[slotIndex] ?? 1
        return <div key={`${slot}-${slotIndex}`} className={`solution-subquestion ${subType ? `is-${subType}` : ''}`} data-question-row={no} data-subquestion-index={slot > 0 ? slotIndex : undefined}>{slot > 0
        ? <em data-question-number={no} data-subquestion-index={slotIndex}>{labels?.[slotIndex] ?? formatSubquestionNumber(slot, numberStyle)}<QuestionScore block={block} scoreKey={`${no}.${slot}`} fallbackScore={item?.subquestionScores?.[slotIndex]} />{showInlineHandwriteScore && <span className="inline-handwrite-score-box" aria-label={`${no}.${slot}题手写分数框`} />}</em>
        : <span className="solution-score-label"><QuestionScore block={block} scoreKey={String(no)} fallbackScore={item?.score} />{showInlineHandwriteScore && <span className="inline-handwrite-score-box" aria-label={`${no}题手写分数框`} />}</span>}{subType === 'single' || subType === 'multiple' || subType === 'judge'
          ? <div className="comprehensive-choice-options">{objectiveOptions(subType, subType === 'judge' ? 2 : optionCount, subject).map((option) => <span key={option}>[{option}]</span>)}</div>
          : subType === 'fill' ? <div className="comprehensive-fill-blanks">{Array.from({ length: blankCount }, (_, index) => <span className="comprehensive-graded-blank" key={index}><i />{inlineSlashScoreStyle && fillBlankManualGrading && <ManualScoreRail score={item?.subquestionBlankScores?.[slotIndex]?.[index] ?? (item?.subquestionScores?.[slotIndex] ?? 0) / blankCount} mode={inlineSlashScoreStyle} allowHalfScore={allowHalfScore} inline />}</span>)}{inlineSlashScoreStyle && !fillBlankManualGrading && <ManualScoreRail score={item?.subquestionScores?.[slotIndex] ?? 0} mode={inlineSlashScoreStyle} allowHalfScore={allowHalfScore} inline />}</div>
          : questionStyle === 'blank' ? <div className="blank-response-area" /> : questionStyle === 'grid' ? <GridPaper rows={Math.max(1, Math.ceil(compositionRowsForWords(block.wordCount ?? 400) / numbers.length / slots.length))} cells={Math.max(1, Math.ceil(compositionRowsForWords(block.wordCount ?? 400) / numbers.length / slots.length)) * 20} /> : <RuledLines count={Math.max(1, Math.floor(totalLines / slots.length))} dashed={dashed} lineHeight={lineHeight} />}</div>
      })}</section>
    })}</div>
  }
  if (block.answerSlotCounts?.length && numbers.length > 0) {
    return (
      <div className="short-answer-slots">
        {numbers.map((no, questionIndex) => {
          const slotCount = Math.max(1, block.answerSlotCounts?.[questionIndex] ?? 1)
          const slotNumbers = block.answerSlotNumbers?.[questionIndex] ?? Array.from({ length: slotCount }, (_, index) => index + 1)
          const slotLabels = block.answerSlotLabels?.[questionIndex]
          const numberStyle = block.answerSlotNumberStyles?.[questionIndex] ?? 'paren'
          const item = gradingItems.find((entry) => entry.number === no)
          const subquestionStarts = (item?.subquestionBlankCounts ?? []).map((_, index, counts) => counts.slice(0, index).reduce((sum, count) => sum + count, 0))
          return (
            <div key={no} className="short-answer-slot-row" data-question-row={no} style={{ paddingLeft: `${32 + (block.questionPrefixes?.[String(no)]?.length ?? 0) * 9}px` }}>
              <b data-question-number={no}><QuestionPrefix value={block.questionPrefixes?.[String(no)]} number={no} numberText={`${no}.`} onCommit={onPrefixChange} /></b>
              {Array.from({ length: slotCount }, (_, slotIndex) => {
                const slotNumber = slotNumbers[slotIndex] ?? slotIndex + 1
                const subIndex = subquestionStarts.indexOf(slotIndex)
                const owningSubIndex = subquestionStarts.reduce((found, start, index) => start <= slotIndex ? index : found, -1)
                const firstBlankIndex = owningSubIndex >= 0 ? subquestionStarts[owningSubIndex] : 0
                const blanksInPart = owningSubIndex >= 0 ? item?.subquestionBlankCounts?.[owningSubIndex] ?? 1 : slotCount
                const blankNumber = slotIndex - firstBlankIndex
                const slotKey = `${no}.${slotNumber}`
                const blankLabelKey = item?.subquestionCount && owningSubIndex >= 0 ? `${no}.${owningSubIndex + 1}.${blankNumber + 1}` : slotKey
                const circleLabel = blanksInPart > 1 ? block.answerBlankLabels?.[blankLabelKey] ?? circledNumbers[blankNumber] ?? String(blankNumber + 1) : null
                const setting = block.answerSlotSettings?.[slotKey]
                const rawStyle = setting?.style ?? block.responseStyle ?? 'lines'
                const style: FillSlotStyle = ['lines', 'bracket', 'squares', 'composition', 'tian', 'mi', 'four-line'].includes(rawStyle)
                  ? rawStyle as FillSlotStyle
                  : 'lines'
                const cellCount = Math.max(1, Math.min(style === 'composition' ? 200 : 40, setting?.count ?? (style === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(style) ? 4 : 1)))
                const widthPercent = slotResizePreview?.slotKey === slotKey ? slotResizePreview.widthPercent : (setting?.widthPercent ?? 100)
                const widthWrappedCount = style === 'lines' ? Math.max(1, Math.ceil(widthPercent / 300)) : 1
                const wrappedLineCount = style === 'lines' ? Math.max(widthWrappedCount, cellCount) : 1
                const finalLinePercent = widthPercent > 300 ? ((widthPercent - 1) % 300) + 1 : 300
                const firstLinePercent = widthWrappedCount > 1 ? finalLinePercent : widthPercent
                const isLastBlank = item?.subquestionCount ? blankNumber === blanksInPart - 1 : slotIndex === slotCount - 1
                const totalScore = item?.subquestionCount
                  ? item.subquestionScores?.[owningSubIndex] ?? 0
                  : item?.score ?? questionScore(block, String(no)) ?? 0
                const blankScore = item?.subquestionCount
                  ? item.subquestionBlankScores?.[owningSubIndex]?.[blankNumber] ?? totalScore / blanksInPart
                  : item?.blankScores?.[slotIndex] ?? totalScore / slotCount
                const manualScore = Math.max(0, fillBlankManualGrading ? blankScore : totalScore)
                const hasManualRail = Boolean(inlineSlashScoreStyle && (fillBlankManualGrading || isLastBlank))
                const railWidth = hasManualRail ? (manualScore > 20 ? 280 : (Math.floor(manualScore) + 1 + (allowHalfScore ? 1 : 0)) * 24) + 12 : 0
                return <span key={slotIndex} data-question-row={item?.subquestionCount ? no : undefined} data-subquestion-index={item?.subquestionCount ? owningSubIndex : undefined} className={`fill-slot-item ${hasManualRail ? 'has-manual-rail' : ''} slot-style-${style} ${wrappedLineCount > 1 ? 'wrapped-slot-item' : ''}`} style={style === 'lines' ? { width: `calc(${Math.min(firstLinePercent, 300) * 0.29}% + ${railWidth}px)`, maxWidth: '100%' } : undefined}>
                  <span
                    className={`${onSlotClick ? 'fill-slot-clickable' : ''} ${activeSlotKey === slotKey ? 'active-slot' : ''} ${wrappedLineCount > 1 ? 'wrapped-slot' : ''}`}
                    role={onSlotClick ? 'button' : undefined}
                    tabIndex={onSlotClick ? 0 : undefined}
                    aria-label={onSlotClick ? `设置第${no}题第${slotNumber}空` : undefined}
                    onClick={onSlotClick ? (event) => {
                      if ((event.target as HTMLElement).closest('[data-question-number]')) return
                      onSlotClick(slotKey)
                    } : undefined}
                    onKeyDown={onSlotClick ? (event) => {
                      if ((event.target as HTMLElement).closest('[data-question-number]')) return
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      event.stopPropagation()
                      onSlotClick(slotKey)
                    } : undefined}
                  ><em>{subIndex >= 0 ? <span data-question-number={no} data-subquestion-index={subIndex}>{slotLabels?.[slotIndex] || formatSubquestionNumber(subIndex + 1, numberStyle)}</span> : slotLabels?.[slotIndex] ?? ''}{slotCount > 1 ? item?.subquestionCount ? subIndex >= 0 ? <small className="question-unit-score">（{item.subquestionScores?.[subIndex] ?? 0}分）</small> : null : slotIndex === 0 ? <QuestionScore block={block} scoreKey={String(no)} /> : null : <QuestionScore block={block} scoreKey={slotKey} />}</em>{circleLabel && <span className="fill-slot-circle-number" aria-hidden="true">{circleLabel}</span>}<span className={`slot-response-cells ${wrappedLineCount > 1 ? 'wrapped-lines' : ''}`}>{Array.from({ length: style === 'lines' ? wrappedLineCount : cellCount }, (_, cellIndex) => <i key={cellIndex} />)}</span>{showInlineHandwriteScore && <span className="inline-handwrite-score-box" aria-label={`${slotKey}题手写分数框`} />}{inlineSlashScoreStyle && (fillBlankManualGrading || (item?.subquestionCount ? blankNumber === blanksInPart - 1 : slotIndex === slotCount - 1)) && <ManualScoreRail
                    score={manualScore}
                    mode={inlineSlashScoreStyle} allowHalfScore={allowHalfScore} inline
                  />}{style === 'lines' && onSlotSettingChange ? <span className={`fill-slot-resize-handle ${resizingSlotKey === slotKey ? 'resizing' : ''}`} role="slider" aria-label={`调整第${no}题第${slotNumber}空长度`} aria-valuemin={28} aria-valuemax={900} aria-valuenow={Math.round(setting?.widthPercent ?? 100)} title="左右拖动调整当前空的长度" onPointerDown={(event) => beginSlotResize(event, slotKey, setting?.widthPercent ?? 100)}><i aria-hidden="true">◀▶</i></span> : null}</span>{activeSlotKey === slotKey && onSlotSettingChange ? <span className="inline-slot-editor" role="dialog" aria-label={`第${no}题第${slotNumber}空作答样式`} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                  <MetisSelect
                    size="small"
                    value={style}
                    options={[
                      { value: 'lines', label: '作答线' },
                      { value: 'bracket', label: '括号' },
                      { value: 'squares', label: '方格' },
                      { value: 'composition', label: '作文格' },
                      { value: 'tian', label: '田字格' },
                      { value: 'mi', label: '米字格' },
                      { value: 'four-line', label: '四线三格' },
                    ]}
                    onChange={(value) => {
                      const nextStyle = typeof value === 'string' ? value : String((value as { value?: unknown } | null)?.value ?? '')
                      if (nextStyle) onSlotSettingChange(slotKey, { style: nextStyle as FillSlotStyle, count: nextStyle === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(nextStyle) ? 4 : 1 })
                    }}
                    aria-label="当前空作答样式"
                  />
                  <MetisInputNumber
                    size="small"
                    min={1}
                    max={style === 'composition' ? 200 : 40}
                    value={cellCount}
                    addonAfter={style === 'lines' || style === 'four-line' ? '行' : style === 'bracket' ? '个' : '格'}
                    aria-label={`当前空${style === 'lines' || style === 'four-line' ? '行' : style === 'bracket' ? '括号' : '格'}数`}
                    onChange={(value) => onSlotSettingChange(slotKey, { count: Math.max(1, Number(value ?? cellCount)) })}
                  />
                </span> : null}</span>
              })}
            </div>
          )
        })}
      </div>
    )
  }
  if (block.responseStyle === 'bracket' || block.responseStyle === 'square') return <AnswerMarks block={block} onPrefixChange={onPrefixChange} />
  if (block.responseStyle === 'grid' || block.responseStyle === 'tian' || block.responseStyle === 'mi') return <GridPaper rows={Math.max(4, block.lineCount ?? 4)} cells={block.responseStyle === 'grid' ? block.wordCount : undefined} variant={block.responseStyle === 'grid' ? 'grid' : block.responseStyle} />
  if (block.responseStyle === 'four-line') return <div className="four-line-grid">{Array.from({ length: Math.max(2, block.lineCount ?? 4) }, (_, index) => <span key={index}>{Array.from({ length: 4 }, (_, line) => <i key={line} />)}</span>)}</div>
  if (block.responseStyle === 'blank') return <div className="blank-response-area" />
  if (numbers.length > 1) {
    const linesPerQuestion = Math.max(2, Math.floor(count / numbers.length))
    return (
      <div className="short-answer-groups">
        {numbers.map((no) => <div key={no} data-question-row={no}><b data-question-number={no}><QuestionPrefix value={block.questionPrefixes?.[String(no)]} number={no} numberText={`${no}.`} onCommit={onPrefixChange} /><QuestionScore block={block} scoreKey={String(no)} /></b><RuledLines count={linesPerQuestion} dashed={dashed} /></div>)}
      </div>
    )
  }
  return <div className="single-short-answer" data-question-row={numbers[0]}><b data-question-number={numbers[0]}><QuestionPrefix value={block.questionPrefixes?.[String(numbers[0])]} number={numbers[0]} numberText={`${numbers[0] ?? '　'}.`} onCommit={onPrefixChange} /><QuestionScore block={block} scoreKey={String(numbers[0] ?? '')} /></b><RuledLines count={count} dashed={dashed} /></div>
}

function RichElements({ elements = [] }: { elements?: ContentElement[] }) {
  if (!elements.length) return null
  return (
    <div className={`rich-elements ${elements.includes('table') ? 'has-table' : ''}`}>
      {elements.includes('table') && <span className="rich-table"><Table2 size={12} />{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</span>}
      {elements.includes('formula') && <span className="rich-formula"><Sigma size={12} /> x² + y² = ______</span>}
      {elements.includes('image') && <span className="rich-image"><Image size={12} /> 图片作答素材区</span>}
    </div>
  )
}

function FloatingContentObjects({ objects = [], selectedId, locked, onSelect, onChange }: { objects?: FloatingContentObject[]; selectedId: string | null; locked: boolean; onSelect: (id: string) => void; onChange: (objects: FloatingContentObject[]) => void }) {
  const updateObject = (id: string, patch: Partial<FloatingContentObject>) => onChange(objects.map((object) => object.id === id ? { ...object, ...patch } : object))
  const beginObjectDrag = (event: React.PointerEvent<HTMLElement>, object: FloatingContentObject) => {
    if (locked) return
    event.preventDefault()
    event.stopPropagation()
    onSelect(object.id)
    const blockElement = event.currentTarget.closest('.answer-block') as HTMLElement | null
    if (!blockElement) return
    const rect = blockElement.getBoundingClientRect()
    const start = { x: event.clientX, y: event.clientY, objectX: object.x, objectY: object.y }
    const move = (pointerEvent: PointerEvent) => updateObject(object.id, {
      x: Math.max(0, Math.min(100 - object.width, start.objectX + (pointerEvent.clientX - start.x) / rect.width * 100)),
      y: Math.max(24, Math.min(blockElement.offsetHeight - object.height, start.objectY + (pointerEvent.clientY - start.y) / (rect.height / blockElement.offsetHeight))),
    })
    const finish = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }
  const beginObjectResize = (event: React.PointerEvent<HTMLButtonElement>, object: FloatingContentObject) => {
    if (locked) return
    event.preventDefault()
    event.stopPropagation()
    const blockElement = event.currentTarget.closest('.answer-block') as HTMLElement | null
    if (!blockElement) return
    const rect = blockElement.getBoundingClientRect()
    const start = { x: event.clientX, y: event.clientY, width: object.width, height: object.height }
    const move = (pointerEvent: PointerEvent) => updateObject(object.id, {
      width: Math.max(16, Math.min(100 - object.x, start.width + (pointerEvent.clientX - start.x) / rect.width * 100)),
      height: Math.max(44, Math.min(blockElement.offsetHeight - object.y, start.height + (pointerEvent.clientY - start.y) / (rect.height / blockElement.offsetHeight))),
    })
    const finish = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }
  return <div className="floating-content-layer">{objects.map((object) => {
    const selected = object.id === selectedId
    const rows = object.rows ?? 3
    const columns = object.columns ?? 4
    return <div key={object.id} className={`floating-content-object floating-${object.kind} ${selected ? 'selected' : ''}`} style={{ left: `${object.x}%`, top: `${object.y}px`, width: `${object.width}%`, height: `${object.height}px` }} onPointerDown={object.kind === 'image' ? (event) => beginObjectDrag(event, object) : undefined} onClick={(event) => { event.stopPropagation(); onSelect(object.id) }}>
      {object.kind === 'image' ? <div className="floating-image-placeholder"><Image size={18} /><span>图片</span></div> : <div className={`floating-table-grid ${object.squareCells ? 'square-cells' : ''}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: object.squareCells ? `repeat(${rows}, auto)` : `repeat(${rows}, minmax(0, 1fr))` }}>{Array.from({ length: rows * columns }, (_, index) => <span key={index} contentEditable={!locked} suppressContentEditableWarning onPointerDown={(event) => event.stopPropagation()} onBlur={(event) => { const cells = [...(object.cells ?? [])]; cells[index] = event.currentTarget.textContent ?? ''; updateObject(object.id, { cells }) }}>{object.cells?.[index] ?? ''}</span>)}</div>}
      {object.kind === 'table' && !locked && <button type="button" className="floating-object-drag" aria-label="拖动表格" onPointerDown={(event) => beginObjectDrag(event, object)}><GripVertical size={12} /></button>}
      {selected && !locked && <><div className="floating-object-tools" onPointerDown={(event) => event.stopPropagation()}>{object.kind === 'table' && <><button type="button" onClick={() => updateObject(object.id, { rows: Math.min(12, rows + 1) })}>+行</button><button type="button" onClick={() => updateObject(object.id, { rows: Math.max(1, rows - 1) })}>−行</button><button type="button" onClick={() => updateObject(object.id, { columns: Math.min(12, columns + 1) })}>+列</button><button type="button" onClick={() => updateObject(object.id, { columns: Math.max(1, columns - 1) })}>−列</button></>}<button type="button" className="danger" onClick={() => onChange(objects.filter((item) => item.id !== object.id))}><Trash2 size={11} /></button></div><button type="button" className="floating-object-resize" aria-label={`调整${object.kind === 'table' ? '表格' : '图片'}大小`} onPointerDown={(event) => beginObjectResize(event, object)} /></>}
    </div>
  })}</div>
}

function ScoreBox({ block, enabled, style = 'handwrite', allowHalfScore = false }: { block: AnswerBlock; enabled?: boolean; style?: ManualScoreStyle; allowHalfScore?: boolean }) {
  if (!enabled) return null
  const keys = scoreKeys(block).filter((key) => {
    if (style === 'handwrite' || block.questionGroupDraft?.type !== 'comprehensive') return true
    const [number, subquestion] = key.split('.').map(Number)
    return block.questionGroupDraft.items.find((item) => item.number === number)?.subquestionTypes?.[subquestion - 1] !== 'fill'
  })
  const fallback = (block.score ?? 0) / Math.max(1, keys.length)
  return <div className={`manual-score-list style-${style}`}>{keys.map((key) => {
    const score = Math.max(0, block.questionScores?.[key] ?? fallback)
    if (style === 'handwrite') return <div className="manual-score-item" key={key}><span className="handwrite-score-box" aria-label={`${key}题手写分数框`} /></div>
    return <div className="manual-score-item" key={key}><ManualScoreRail score={score} mode={style} allowHalfScore={allowHalfScore} /></div>
  })}</div>
}

export function AnswerBlockView({ block, subject, layout, seamlessTop = false, seamlessLeft = false, selected, multiSelected = false, locked = false, onSelect, onTitleCommit, onMoveCommit, onResizeCommit, onToggleContent, questionSelection, selectedQuestionNumbers = [], batchSelectionMode = false, onQuestionAction, onUpdateBlock, onInsertAfter, onSplitMerged, onMergeSelected, mergeToolbarOwner = false, canMergeSelected = false, mergeTooltip = '合并：需选择多个题组', onDeleteBlock, onUndo, onRedo, questionAnswer = false, questionContext, objectiveSortMode = 'number-horizontal-option-horizontal', objectiveMerge = true, subjectiveAnswerStyle = 'lines', subjectiveLineHeight = 16, showHeaderDivider = true, subjectiveManualGrading = false, manualScoreStyle = 'handwrite', fillBlankManualGrading = false, allowHalfScore = false, embeddedPart = false, activeMixedPartSelection, activeMixedSelectedQuestionNumbers = [] }: AnswerBlockViewProps) {
  const solutionClickSelection = block.answerVariant === 'solution' && block.questionGroupDraft?.type !== 'comprehensive'
  const [solutionTyping, setSolutionTyping] = useState(false)
  const [hoveredMixedPartId, setHoveredMixedPartId] = useState<string | null>(null)
  const structureLocked = useStructureLock()
  const blockRef = useRef<HTMLDivElement | null>(null)
  const [resizeHeight, setResizeHeight] = useState(block.height)
  const [essayEditing, setEssayEditing] = useState(false)
  const [editingBlankPrefix, setEditingBlankPrefix] = useState<{ number: number; top: number; left: number; value: string } | null>(null)
  const [draftLayout, setDraftLayout] = useState(layout)
  const style = {
    '--block-height': `${resizeHeight}px`,
    '--answer-line-height': `${subjectiveLineHeight}px`,
    left: `${draftLayout.x}%`,
    top: `${draftLayout.y}px`,
    width: `${draftLayout.width}%`,
  } as CSSProperties
  const questionCount = questionNumbers(block.range).length
  const moduleTitle = moduleTitleWithoutQuestionRange(block.title, block.range)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(moduleTitle)
  const [editingForbiddenText, setEditingForbiddenText] = useState(false)
  const [forbiddenTextDraft, setForbiddenTextDraft] = useState(block.contentText || '请勿在此区域作答')
  const [selectedFloatingId, setSelectedFloatingId] = useState<string | null>(null)
  const [forbiddenBoxSize, setForbiddenBoxSize] = useState({ width: block.contentBoxWidth ?? 50, height: block.contentBoxHeight ?? 30 })
  const [settingsPanel, setSettingsPanel] = useState<'answer' | 'subquestion' | 'insert' | null>(null)
  const [inlineAnswerMenu, setInlineAnswerMenu] = useState<number | null>(null)
  const [inlineFillSettingsKey, setInlineFillSettingsKey] = useState<string | null>(null)
  const [inlineNumberMenu, setInlineNumberMenu] = useState<number | null>(null)
  const [settingsQuestion, setSettingsQuestion] = useState<number | null>(null)
  const [questionAnswerPosition, setQuestionAnswerPosition] = useState({ top: 0, left: 8, width: 350 })
  const [settingsBlankTarget, setSettingsBlankTarget] = useState<{ number: number; subIndex?: number } | null>(null)
  const [activeSlotKey, setActiveSlotKey] = useState<string | null>(null)
  const [slotNumberDrafts, setSlotNumberDrafts] = useState<string[]>([])
  const [slotNumberErrors, setSlotNumberErrors] = useState<string[]>([])
  const [activeNumberInput, setActiveNumberInput] = useState<number | null>(null)
  const slotNumberInputs = useRef<Array<HTMLInputElement | null>>([])
  const slotNumberSelections = useRef<Record<number, { start: number; end: number }>>({})
  const answerEditorRef = useRef<HTMLDivElement | null>(null)
  const hoveredLastBlankRef = useRef<{ number: number; subIndex: number } | null>(null)
  const selectedBlankRef = useRef<{ number: number; subIndex: number } | null>(null)
  const [hoveringAnswerArea, setHoveringAnswerArea] = useState(false)
  const answerSelectionRef = useRef<Range | null>(null)
  const [hoveredPreset, setHoveredPreset] = useState<{ number: number; subIndex?: number; top: number; left: number } | null>(null)
  const [activeComprehensiveBlank, setActiveComprehensiveBlank] = useState<{ number: number; subIndex: number; blankIndex: number; top: number; left: number } | null>(null)
  const [hoveredQuestion, setHoveredQuestion] = useState<{ number: number; subIndex: number | null } | null>(null)
  const suppressedHoverQuestion = useRef<string | null>(null)
  const cancelling = useRef(false)

  useEffect(() => {
    if (!editingTitle) setTitleDraft(moduleTitle)
  }, [block.title, editingTitle])

  useEffect(() => {
    if (!editingForbiddenText) setForbiddenTextDraft(block.contentText || '请勿在此区域作答')
  }, [block.contentText, editingForbiddenText])

  useEffect(() => {
    setForbiddenBoxSize({ width: block.contentBoxWidth ?? 50, height: block.contentBoxHeight ?? 30 })
  }, [block.contentBoxWidth, block.contentBoxHeight, block.id])

  useEffect(() => setResizeHeight(block.height), [block.height])
  useEffect(() => setDraftLayout(layout), [layout.x, layout.y, layout.width])
  useEffect(() => {
    setSettingsPanel(null)
    setInlineAnswerMenu(null)
    setInlineNumberMenu(null)
    setSettingsQuestion(null)
    setSettingsBlankTarget(null)
    setActiveSlotKey(null)
    setSelectedFloatingId(null)
  }, [block.id])

  useEffect(() => {
    if (!selectedFloatingId) return
    const clearFloatingSelection = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.floating-content-object, .floating-object-tools, .floating-object-resize, .floating-object-drag')) return
      setSelectedFloatingId(null)
    }
    document.addEventListener('pointerdown', clearFloatingSelection)
    return () => document.removeEventListener('pointerdown', clearFloatingSelection)
  }, [selectedFloatingId])

  useEffect(() => {
    if (activeNumberInput === null) return
    const hideSlotKeyboard = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.slot-number-keyboard')) return
      if (target === slotNumberInputs.current[activeNumberInput]) return
      setActiveNumberInput(null)
    }
    document.addEventListener('pointerdown', hideSlotKeyboard)
    return () => document.removeEventListener('pointerdown', hideSlotKeyboard)
  }, [activeNumberInput])

  useEffect(() => {
    if (inlineAnswerMenu === null && inlineNumberMenu === null && inlineFillSettingsKey === null) return
    const closeMenu = (event: PointerEvent) => {
      if ((event.target as HTMLElement | null)?.closest('.question-answer-action, .question-number-action, .question-fill-settings-action')) return
      setInlineAnswerMenu(null)
      setInlineNumberMenu(null)
      setInlineFillSettingsKey(null)
      if (!blockRef.current?.contains(event.target as Node)) setHoveredQuestion(null)
    }
    document.addEventListener('pointerdown', closeMenu)
    return () => document.removeEventListener('pointerdown', closeMenu)
  }, [inlineAnswerMenu, inlineNumberMenu, inlineFillSettingsKey])

  const openAnswerSettings = () => {
    const counts = block.answerSlotCounts ?? questionNumbers(block.range).map(() => 1)
    setSlotNumberDrafts(counts.map((count, questionIndex) => (
      block.answerSlotLabels?.[questionIndex]?.length ? block.answerSlotLabels[questionIndex] : count > 1 ? circledNumbers.slice(0, count) : block.answerSlotNumbers?.[questionIndex] ?? Array.from({ length: count }, (_, index) => index + 1)
    ).join(',')))
    setSlotNumberErrors(counts.map(() => ''))
    setSettingsPanel('answer')
  }

  const openQuestionSettings = (number: number, panel: 'answer' | 'subquestion', trigger?: HTMLElement) => {
    if (embeddedPart && questionSelection?.number !== number) onQuestionAction?.(number, 'select')
    const root = blockRef.current
    const toolbar = trigger?.closest<HTMLElement>('.question-structure-tools, .question-hover-tools')
    if (root && toolbar) {
      const rootBounds = root.getBoundingClientRect()
      const toolbarBounds = toolbar.getBoundingClientRect()
      const scale = rootBounds.width / root.offsetWidth || 1
      const width = Math.max(310, toolbarBounds.width / scale)
      setQuestionAnswerPosition({
        top: (toolbarBounds.bottom - rootBounds.top) / scale - 1,
        left: (toolbarBounds.left - rootBounds.left) / scale,
        width,
      })
    }
    openAnswerSettings()
    setInlineFillSettingsKey(null)
    setExpandedQuestion(null)
    if (questionSelection?.expandDetails) onQuestionAction?.(undefined, 'collapse-details')
    setInlineAnswerMenu(null)
    setInlineNumberMenu(null)
    setSettingsQuestion(number)
    setSettingsPanel(panel)
  }

  const openInlineNumberSettings = (number: number, subIndex?: number) => {
    openAnswerSettings()
    setInlineFillSettingsKey(null)
    setExpandedQuestion(null)
    const item = block.questionGroupDraft?.items.find((entry) => entry.number === number)
    const targetsBlanks = block.answerVariant === 'fill' || block.questionGroupDraft?.type === 'comprehensive' && subIndex !== undefined && item?.subquestionTypes?.[subIndex] === 'fill'
    setSettingsBlankTarget(targetsBlanks ? { number, subIndex } : null)
    if (targetsBlanks) {
      const questionIndex = questionNumbers(block.range).indexOf(number)
      const blankCount = subIndex === undefined ? item?.blankCount ?? block.answerSlotCounts?.[questionIndex] ?? 1 : item?.subquestionBlankCounts?.[subIndex] ?? 1
      const labels = Array.from({ length: blankCount }, (_, index) => block.answerBlankLabels?.[subIndex === undefined ? `${number}.${index + 1}` : `${number}.${subIndex + 1}.${index + 1}`] ?? circledNumbers[index] ?? String(index + 1))
      setSlotNumberDrafts((drafts) => drafts.map((draft, index) => index === questionIndex ? labels.join(',') : draft))
    }
    setSettingsPanel(null)
    setSettingsQuestion(number)
    setInlineAnswerMenu(null)
    setInlineNumberMenu(number)
  }

  const openSlotSettings = (slotKey: string) => {
    onQuestionAction?.(undefined, 'clear')
    setSettingsPanel(null)
    setActiveSlotKey((current) => current === slotKey ? null : slotKey)
  }

  const commitSlotNumbers = () => {
    const fallbackCounts = block.answerSlotCounts ?? questionNumbers(block.range).map(() => 1)
    const numbers = questionNumbers(block.range)
    if (settingsBlankTarget) {
      const questionIndex = numbers.indexOf(settingsBlankTarget.number)
      const item = block.questionGroupDraft?.items.find((entry) => entry.number === settingsBlankTarget.number)
      const count = settingsBlankTarget.subIndex === undefined ? item?.blankCount ?? fallbackCounts[questionIndex] ?? 1 : item?.subquestionBlankCounts?.[settingsBlankTarget.subIndex] ?? 1
      const labels = splitSlotLabels(slotNumberDrafts[questionIndex] ?? '')
      if (labels.length !== count) {
        setSlotNumberErrors((errors) => errors.map((error, index) => index === questionIndex ? `当前小题有${count}个空，请输入${count}个序号` : error))
        return
      }
      const nextLabels = { ...block.answerBlankLabels }
      labels.forEach((label, index) => {
        const key = settingsBlankTarget.subIndex === undefined ? `${settingsBlankTarget.number}.${index + 1}` : `${settingsBlankTarget.number}.${settingsBlankTarget.subIndex + 1}.${index + 1}`
        nextLabels[key] = label
      })
      onUpdateBlock?.({ answerBlankLabels: nextLabels })
      setActiveNumberInput(null)
      setInlineNumberMenu(null)
      return
    }
    const nextLabels = fallbackCounts.map((_, questionIndex) => splitSlotLabels(slotNumberDrafts[questionIndex] ?? ''))
    const nextErrors = fallbackCounts.map((count, questionIndex) => settingsQuestion !== null && numbers[questionIndex] !== settingsQuestion || nextLabels[questionIndex].length === count ? '' : `${numbers[questionIndex]}题原题只有${count}个空`)
    setSlotNumberErrors(nextErrors)
    const firstError = nextErrors.findIndex(Boolean)
    if (firstError >= 0) {
      setActiveNumberInput(null)
      return
    }
    const nextNumbers = nextLabels.map((labels) => {
      const used = new Set<number>()
      return labels.map((label, index) => {
        let number = slotNumberFromLabel(label, index + 1)
        while (used.has(number) || number < 1 || number > 99) number += 1
        used.add(number)
        return number
      })
    })
    const targetIndex = settingsQuestion === null ? -1 : numbers.indexOf(settingsQuestion)
    onUpdateBlock?.({ answerSlotNumbers: targetIndex < 0 ? nextNumbers : nextNumbers.map((value, index) => index === targetIndex ? value : block.answerSlotNumbers?.[index] ?? Array.from({ length: fallbackCounts[index] }, (_, slotIndex) => slotIndex + 1)), answerSlotLabels: targetIndex < 0 ? nextLabels : nextLabels.map((value, index) => index === targetIndex ? value : block.answerSlotLabels?.[index] ?? []) })
    setActiveNumberInput(null)
    setSettingsPanel(null)
    setInlineNumberMenu(null)
  }

  const rememberSlotSelection = (questionIndex: number, input: HTMLInputElement) => {
    slotNumberInputs.current[questionIndex] = input
    if (input.selectionStart == null || input.selectionEnd == null) return
    slotNumberSelections.current[questionIndex] = { start: input.selectionStart, end: input.selectionEnd }
  }

  const insertSlotLabel = (questionIndex: number, label: string) => {
    let nextCursor = 0
    setSlotNumberDrafts((drafts) => drafts.map((draft, index) => {
      if (index !== questionIndex) return draft
      const input = slotNumberInputs.current[questionIndex]
      const liveSelection = input?.selectionStart != null && input?.selectionEnd != null
        ? { start: input.selectionStart, end: input.selectionEnd }
        : undefined
      const selection = liveSelection ?? slotNumberSelections.current[questionIndex]
      const start = selection ? Math.min(selection.start, draft.length) : draft.length
      const end = selection ? Math.min(selection.end, draft.length) : draft.length
      const before = draft.slice(0, start)
      const after = draft.slice(end)
      const leftSeparator = before && !/[\s,，、]$/.test(before) ? ',' : ''
      const rightSeparator = after && !/^[\s,，、]/.test(after) ? ',' : ''
      nextCursor = before.length + leftSeparator.length + label.length
      return `${before}${leftSeparator}${label}${rightSeparator}${after}`
    }))
    requestAnimationFrame(() => {
      const input = slotNumberInputs.current[questionIndex]
      if (!input) return
      input.focus()
      input.setSelectionRange(nextCursor, nextCursor)
      slotNumberSelections.current[questionIndex] = { start: nextCursor, end: nextCursor }
    })
  }

  const updateSlotSetting = (slotKey: string, patch: Partial<FillSlotSetting>) => {
    const current = block.answerSlotSettings?.[slotKey] ?? { style: (block.responseStyle === 'tian' || block.responseStyle === 'mi' || block.responseStyle === 'four-line' ? block.responseStyle : 'lines') as FillSlotStyle }
    onUpdateBlock?.({
      answerSlotSettings: {
        ...block.answerSlotSettings,
        [slotKey]: { ...current, ...patch },
      },
    })
  }

  const beginComprehensiveBlankResize = (event: React.PointerEvent<HTMLDivElement>, blank: HTMLElement) => {
    if (!onUpdateBlock || locked) return
    event.preventDefault()
    event.stopPropagation()
    const line = blank.querySelector<HTMLElement>('.answer-preset-blank-line')
    const key = blank.dataset.blankKey
    if (!line || !key) return
    const startX = event.clientX
    const startWidth = line.getBoundingClientRect().width
    const root = blockRef.current
    const scale = root ? root.getBoundingClientRect().width / root.offsetWidth : 1
    let width = startWidth / (scale || 1)
    const move = (pointer: PointerEvent) => {
      width = Math.max(16, Math.min(504, startWidth / (scale || 1) + (pointer.clientX - startX) / (scale || 1)))
      line.style.width = `${width}px`
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      onUpdateBlock({
        answerSlotSettings: {
          ...block.answerSlotSettings,
          [key]: { ...(block.answerSlotSettings?.[key] ?? { style: 'lines' }), widthPercent: Number((width / .56).toFixed(1)) },
        },
        ...(block.answerRichText !== undefined ? { answerRichText: answerEditorRef.current?.innerHTML ?? block.answerRichText } : {}),
      })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  const selectComprehensiveBlank = (blank: HTMLElement) => {
    const row = blank.closest<HTMLElement>('[data-answer-preset]')
    const label = row?.querySelector<HTMLElement>('[data-subquestion-index]')
    const root = blockRef.current
    if (!label || !root) return
    const rect = blank.getBoundingClientRect()
    const rootRect = root.getBoundingClientRect()
    const scale = rootRect.width / root.offsetWidth || 1
    setActiveComprehensiveBlank({ number: Number(label.dataset.questionNumber), subIndex: Number(label.dataset.subquestionIndex), blankIndex: Number(blank.dataset.blankIndex), top: (rect.bottom - rootRect.top) / scale + 5, left: Math.max(8, (rect.left - rootRect.left) / scale) })
  }

  const beginMove = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (locked || !onMoveCommit) return
    event.preventDefault()
    event.stopPropagation()
    const container = event.currentTarget.closest('.paper-blocks') as HTMLElement | null
    if (!container) return
    const containerRect = container.getBoundingClientRect()
    const scale = containerRect.width / container.offsetWidth || 1
    const viewport = container.closest('.paper-viewport') as HTMLElement | null
    const blockElement = event.currentTarget.closest('.answer-block') as HTMLElement | null
    if (!blockElement) return
    const blockRect = blockElement.getBoundingClientRect()
    const pointerOffsetX = (event.clientX - blockRect.left) / scale
    const pointerOffsetY = (event.clientY - blockRect.top) / scale
    const startX = event.clientX
    const startY = event.clientY
    const start = draftLayout
    let highlightedTarget: HTMLElement | null = null
    const targetAt = (clientX: number, clientY: number) => document.elementsFromPoint(clientX, clientY)
      .map((element) => element.classList.contains('paper-blocks') ? element : element.closest('.paper-blocks'))
      .find((element): element is HTMLElement => element instanceof HTMLElement) ?? null
    const clearTarget = () => {
      highlightedTarget?.classList.remove('drop-target')
      highlightedTarget = null
    }
    const resolveFreePosition = (target: HTMLElement, clientX: number, clientY: number) => {
      const targetRect = target.getBoundingClientRect()
      const targetScale = targetRect.width / target.offsetWidth || 1
      const width = target.offsetWidth * start.width / 100
      const height = block.height
      const desiredX = Math.max(0, Math.min(target.offsetWidth - width, (clientX - targetRect.left) / targetScale - pointerOffsetX))
      const desiredY = Math.max(0, Math.min(target.offsetHeight - height, (clientY - targetRect.top) / targetScale - pointerOffsetY))
      const gap = 0
      const occupied = [...target.querySelectorAll<HTMLElement>('.answer-block')]
        .filter((element) => element.dataset.blockId !== block.id)
        .map((element) => ({ left: element.offsetLeft, top: element.offsetTop, right: element.offsetLeft + element.offsetWidth, bottom: element.offsetTop + element.offsetHeight }))
      const xCandidates = [desiredX, 0, ...occupied.flatMap((rect) => [rect.right + gap, rect.left - width - gap])]
      const yCandidates = [desiredY, 0, ...occupied.flatMap((rect) => [rect.bottom + gap, rect.top - height - gap])]
      const candidates = xCandidates.flatMap((x) => yCandidates.map((y) => ({
        x: Math.max(0, Math.min(target.offsetWidth - width, x)),
        y: Math.max(0, Math.min(target.offsetHeight - height, y)),
      })))
      const available = candidates.filter((candidate) => occupied.every((rect) => (
        candidate.x + width + gap <= rect.left
        || candidate.x >= rect.right + gap
        || candidate.y + height + gap <= rect.top
        || candidate.y >= rect.bottom + gap
      )))
      available.sort((a, b) => Math.hypot(a.x - desiredX, a.y - desiredY) - Math.hypot(b.x - desiredX, b.y - desiredY))
      return available[0] ? { x: available[0].x / target.offsetWidth * 100, y: available[0].y } : undefined
    }
    const move = (pointerEvent: PointerEvent) => {
      const deltaX = (pointerEvent.clientX - startX) / scale / container.offsetWidth * 100
      const deltaY = (pointerEvent.clientY - startY) / scale
      const x = Math.max(0, Math.min(100 - start.width, start.x + deltaX))
      const y = Math.max(0, Math.min(container.offsetHeight - block.height, start.y + deltaY))
      setDraftLayout({ ...start, x, y })
      if (viewport) {
        const viewportRect = viewport.getBoundingClientRect()
        if (pointerEvent.clientY > viewportRect.bottom - 48) viewport.scrollBy({ top: 24 })
        if (pointerEvent.clientY < viewportRect.top + 48) viewport.scrollBy({ top: -24 })
      }
      const target = targetAt(pointerEvent.clientX, pointerEvent.clientY)
      if (target !== highlightedTarget) {
        clearTarget()
        highlightedTarget = target
        highlightedTarget?.classList.add('drop-target')
      }
    }
    const finish = (pointerEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      const target = targetAt(pointerEvent.clientX, pointerEvent.clientY) ?? container
      const position = resolveFreePosition(target, pointerEvent.clientX, pointerEvent.clientY)
      clearTarget()
      if (!position) {
        setDraftLayout(start)
        return
      }
      const targetPage = Number(target.closest('[data-paper-page]')?.getAttribute('data-paper-page') ?? block.page)
      setDraftLayout({ ...start, ...position })
      onMoveCommit(position.x, position.y, targetPage)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }

  const beginResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (locked || !onResizeCommit) return
    event.preventDefault()
    event.stopPropagation()
    const startY = event.clientY
    const startX = event.clientX
    const startHeight = resizeHeight
    const container = event.currentTarget.closest('.paper-blocks') as HTMLElement | null
    if (!container) return
    const containerRect = container.getBoundingClientRect()
    const scale = containerRect.width / container.offsetWidth || 1
    const move = (pointerEvent: PointerEvent) => {
      const height = Math.max(48, Math.min(620, Math.round(startHeight + (pointerEvent.clientY - startY) / scale)))
      const widthDelta = (pointerEvent.clientX - startX) / scale / container.offsetWidth * 100
      setResizeHeight(height)
      setDraftLayout((current) => ({ ...current, width: Math.max(18, Math.min(100 - current.x, layout.width + widthDelta)) }))
    }
    const finish = (pointerEvent: PointerEvent) => {
      const nextHeight = Math.max(48, Math.min(620, Math.round(startHeight + (pointerEvent.clientY - startY) / scale)))
      const widthDelta = (pointerEvent.clientX - startX) / scale / container.offsetWidth * 100
      const nextWidth = Math.max(18, Math.min(100 - draftLayout.x, layout.width + widthDelta))
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      const proposedWidth = container.offsetWidth * nextWidth / 100
      const proposedLeft = container.offsetWidth * draftLayout.x / 100
      const overlaps = [...container.querySelectorAll<HTMLElement>('.answer-block')]
        .filter((element) => element.dataset.blockId !== block.id)
        .some((element) => !(
          proposedLeft + proposedWidth <= element.offsetLeft
          || proposedLeft >= element.offsetLeft + element.offsetWidth
          || draftLayout.y + nextHeight <= element.offsetTop
          || draftLayout.y >= element.offsetTop + element.offsetHeight
        ))
      if (overlaps) {
        setResizeHeight(block.height)
        setDraftLayout(layout)
        return
      }
      setResizeHeight(nextHeight)
      setDraftLayout((current) => ({ ...current, width: nextWidth }))
      if (nextHeight !== block.height || nextWidth !== layout.width) onResizeCommit(nextHeight, nextWidth)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }

  const beginEssayHeightResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (locked || (!onResizeCommit && !onUpdateBlock)) return
    event.preventDefault()
    event.stopPropagation()
    const startY = event.clientY
    const startHeight = resizeHeight
    const root = blockRef.current
    const scale = root ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1
    const nextHeight = (clientY: number) => Math.max(120, Math.min(1400, Math.round(startHeight + (clientY - startY) / scale)))
    const move = (pointerEvent: PointerEvent) => setResizeHeight(nextHeight(pointerEvent.clientY))
    const finish = (pointerEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      const height = nextHeight(pointerEvent.clientY)
      setResizeHeight(height)
      if (height !== block.height) {
        if (embeddedPart) onUpdateBlock?.({ height })
        else if (onResizeCommit) onResizeCommit(height, layout.width)
        else onUpdateBlock?.({ height })
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
  }

  const beginForbiddenTextResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (locked || !onUpdateBlock) return
    event.preventDefault()
    event.stopPropagation()
    const area = event.currentTarget.closest('.forbidden-area') as HTMLElement | null
    if (!area) return
    const startX = event.clientX
    const startY = event.clientY
    const start = forbiddenBoxSize
    const rect = area.getBoundingClientRect()
    const move = (pointerEvent: PointerEvent) => {
      const width = Math.max(20, Math.min(100, start.width + (pointerEvent.clientX - startX) / rect.width * 100))
      const height = Math.max(24, Math.min(Math.max(24, rect.height - 8), start.height + pointerEvent.clientY - startY))
      setForbiddenBoxSize({ width: Math.round(width), height: Math.round(height) })
    }
    const finish = (pointerEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      const width = Math.round(Math.max(20, Math.min(100, start.width + (pointerEvent.clientX - startX) / rect.width * 100)))
      const height = Math.round(Math.max(24, Math.min(Math.max(24, rect.height - 8), start.height + pointerEvent.clientY - startY)))
      setForbiddenBoxSize({ width, height })
      onUpdateBlock({ contentBoxWidth: width, contentBoxHeight: height })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
  }

  const commitTitle = () => {
    if (!editingTitle) return
    if (cancelling.current) {
      cancelling.current = false
      setTitleDraft(moduleTitle)
      setEditingTitle(false)
      return
    }
    const nextTitle = titleDraft.trim() || moduleTitle
    setEditingTitle(false)
    setTitleDraft(nextTitle)
    if (nextTitle !== block.title) onTitleCommit?.(nextTitle)
  }

  const commitForbiddenText = () => {
    if (!editingForbiddenText) return
    if (cancelling.current) {
      cancelling.current = false
      setForbiddenTextDraft(block.contentText || '请勿在此区域作答')
      setEditingForbiddenText(false)
      return
    }
    const nextText = forbiddenTextDraft.trim() || '请勿在此区域作答'
    setEditingForbiddenText(false)
    setForbiddenTextDraft(nextText)
    if (nextText !== block.contentText) onUpdateBlock?.({ contentText: nextText })
  }

  const insertContent = (key: string) => {
    if (key === 'table' || key === 'formula' || key === 'image') {
      onToggleContent?.(key)
      return
    }
    if (key === 'symbol') {
      onUpdateBlock?.({ contentText: `${block.contentText ?? ''}Ω、√、∠`.trim() })
      return
    }
    onUpdateBlock?.({ responseStyle: key as AnswerBlock['responseStyle'] })
  }

  const rememberAnswerSelection = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount || !answerEditorRef.current?.contains(selection.anchorNode)) return
    answerSelectionRef.current = selection.getRangeAt(0).cloneRange()
  }

  const finishAnswerSelection = () => {
    const editor = answerEditorRef.current
    const selection = window.getSelection()
    if (editor && onQuestionAction && !locked && selection?.rangeCount && !selection.isCollapsed &&
      editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      const range = selection.getRangeAt(0)
      const selectedNumbers = [...editor.querySelectorAll<HTMLElement>('[data-question-number]:not([data-subquestion-index])')]
        .filter((label) => range.intersectsNode(label))
        .map((label) => Number(label.dataset.questionNumber))
        .filter((number) => Number.isFinite(number))
      if (new Set(selectedNumbers).size > 1) {
        suppressQuestionClick.current = true
        onQuestionAction(selectedNumbers[selectedNumbers.length - 1], 'range-select', selectedNumbers[0])
        selection.removeAllRanges()
        window.setTimeout(() => { suppressQuestionClick.current = false }, 350)
        return
      }
    }
    rememberAnswerSelection()
  }

  const restoreAnswerSelection = () => {
    const editor = answerEditorRef.current
    if (!editor) return false
    editor.focus()
    const selection = window.getSelection()
    selection?.removeAllRanges()
    if (answerSelectionRef.current && editor.contains(answerSelectionRef.current.commonAncestorContainer)) selection?.addRange(answerSelectionRef.current)
    return true
  }

  const commitAnswerRichText = () => {
    const editor = answerEditorRef.current
    const html = editor?.innerHTML ?? ''
    const requiredHeight = editor && effectiveSubjectiveStyle === 'blank'
      ? Math.ceil(editor.offsetTop + editor.scrollHeight + 8)
      : block.height
    const snapshot = editor?.cloneNode(true) as HTMLElement | undefined
    snapshot?.querySelectorAll('[data-question-number]').forEach((label) => {
      label.removeAttribute('role')
      label.removeAttribute('tabindex')
      label.removeAttribute('aria-label')
      label.classList.remove('question-number-active')
      label.classList.remove('question-row-batch-selected')
      if (!label.className) label.removeAttribute('class')
    })
    snapshot?.querySelectorAll('[data-manual-fill-score]').forEach((node) => node.remove())
    const cleanHtml = snapshot?.innerHTML ?? html
    const savedHtml = cleanHtml === defaultBlankAnswerHtml(block, subject) && effectiveSubjectiveStyle === 'blank' ? undefined : cleanHtml
    if (savedHtml !== block.answerRichText || requiredHeight > block.height) {
      onUpdateBlock?.({
        answerRichText: savedHtml,
        ...(requiredHeight > block.height ? { height: requiredHeight } : {}),
      })
    }
  }

  const commitInlinePresetScore = (event: React.FocusEvent<HTMLDivElement>) => {
    const input = event.target as HTMLInputElement
    if (!input.matches('.answer-preset-score-input') || !input.validity.valid) return
    const number = Number(input.dataset.scoreNumber)
    const subIndex = input.dataset.scoreSubindex === undefined ? undefined : Number(input.dataset.scoreSubindex)
    const score = input.valueAsNumber
    if (!Number.isFinite(number) || !Number.isFinite(score) || (subIndex !== undefined && !Number.isFinite(subIndex))) return
    input.setAttribute('value', String(score))
    const item = block.questionGroupDraft?.items.find((entry) => entry.number === number)
    const previousScore = subIndex === undefined ? item?.score : item?.subquestionScores?.[subIndex]
    if (previousScore !== score) onQuestionAction?.(number, 'score', score, subIndex)
  }

  const placeBlankCaretAtPointer = (event: React.MouseEvent<HTMLDivElement>) => {
    if (effectiveSubjectiveStyle !== 'blank') return
    const editor = event.currentTarget
    const individualBlank = (event.target as HTMLElement).closest<HTMLElement>('.answer-preset-blank')
    if (individualBlank && !locked) {
      event.stopPropagation()
      selectComprehensiveBlank(individualBlank)
      return
    }
    setActiveComprehensiveBlank(null)
    const blankGroup = (event.target as HTMLElement).closest<HTMLElement>('.answer-preset-fill-blanks')
    if (blankGroup) {
      const label = blankGroup.closest<HTMLElement>('[data-answer-preset]')?.querySelector<HTMLElement>('[data-subquestion-index]')
      selectedBlankRef.current = label ? { number: Number(label.dataset.questionNumber), subIndex: Number(label.dataset.subquestionIndex) } : null
      editor.focus()
      const range = document.createRange()
      range.setStartAfter(blankGroup)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      answerSelectionRef.current = range.cloneRange()
      return
    }
    selectedBlankRef.current = null
    if (editor.querySelector('[data-answer-preset="true"]')) return
    const rect = editor.getBoundingClientRect()
    const lineHeight = Math.max(14, Number.parseFloat(getComputedStyle(editor).lineHeight) || subjectiveLineHeight)
    const targetLine = Math.max(0, Math.floor((event.clientY - rect.top) / lineHeight))
    const targetColumn = Math.max(0, Math.floor((event.clientX - rect.left - 5) / 5.2))
    while (editor.children.length <= targetLine) {
      const line = document.createElement('div')
      line.appendChild(document.createElement('br'))
      editor.appendChild(line)
    }
    const line = editor.children[targetLine] as HTMLElement
    if (!line.textContent && targetColumn > 0) line.textContent = '\u00a0'.repeat(targetColumn)
    const range = document.createRange()
    range.selectNodeContents(line)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    answerSelectionRef.current = range.cloneRange()
  }

  const formatAnswerText = (command: 'bold' | 'italic' | 'underline') => {
    if (!restoreAnswerSelection()) return false
    document.execCommand(command)
    rememberAnswerSelection()
    commitAnswerRichText()
    return true
  }

  const alignAnswerText = (align: 'left' | 'center' | 'right') => {
    if (restoreAnswerSelection()) {
      document.execCommand(align === 'left' ? 'justifyLeft' : align === 'center' ? 'justifyCenter' : 'justifyRight')
      rememberAnswerSelection()
      commitAnswerRichText()
    }
    onUpdateBlock?.({ textAlign: align })
  }

  const insertAnswerText = (text: string) => {
    if (!restoreAnswerSelection()) return false
    document.execCommand('insertText', false, text)
    rememberAnswerSelection()
    commitAnswerRichText()
    return true
  }

  const inheritedSubjectiveStyle = subjectiveAnswerStyle ?? 'lines'
  const isFillAnswerBlock = block.answerVariant === 'fill'
  const effectiveSubjectiveStyle = isFillAnswerBlock
    ? (['lines', 'squares', 'composition', 'tian', 'mi', 'four-line'].includes(block.responseStyle ?? '') ? block.responseStyle! : 'lines')
    : block.answerAreaOverride
      ? (block.responseStyle ?? 'lines')
      : inheritedSubjectiveStyle
  useLayoutEffect(() => {
    const supportsSharedLineHeight = block.answerVariant === 'solution' || block.answerVariant === 'fill'
    if (!supportsSharedLineHeight || effectiveSubjectiveStyle !== 'lines' || !onUpdateBlock) return
    const root = blockRef.current
    const content = root?.querySelector<HTMLElement>(block.answerVariant === 'fill' ? '.short-answer-slots' : '.solution-question-groups')
    if (!root || !content) return
    const requiredHeight = Math.ceil(content.offsetTop + content.scrollHeight + 2)
    if (requiredHeight > block.height + 1) onUpdateBlock({ height: requiredHeight })
  }, [block.answerVariant, block.height, block.lineCount, block.questionLineCounts, block.answerSlotCounts, block.answerSlotSettings, block.preserveAnswerAreaHeight, effectiveSubjectiveStyle, onUpdateBlock, subjectiveLineHeight])
  const mergedQuestionParts = block.mergedParts?.length ? sourceParts(block) : undefined
  const updateQuestionPrefix = (part: AnswerBlock, number: number, value: string) => {
    if (!onUpdateBlock) return
    const questionPrefixes = { ...part.questionPrefixes }
    if (value) questionPrefixes[String(number)] = value
    else delete questionPrefixes[String(number)]
    if (mergedQuestionParts) onUpdateBlock({ mergedParts: mergedQuestionParts.map((source) => source.id === part.id ? { ...source, questionPrefixes } : source) })
    else onUpdateBlock({ questionPrefixes })
  }
  const isSubjectiveAnswerBlock = block.kind === 'short-answer' || block.kind === 'response-area'
  const hasAnswerSettings = isSubjectiveAnswerBlock || block.kind === 'essay'
  const canEditSlotNumbers = isSubjectiveAnswerBlock && (
    isFillAnswerBlock
    || questionNumbers(block.range).length > 1
    || Boolean(block.answerSlotCounts?.some((count) => count > 1))
  )
  const isPlainBlankRegion = block.kind === 'response-area' && block.responseStyle === 'blank' && block.userInserted
  const borderTopVisible = block.borderStyle === 'borderless' ? false : block.borderTopVisible !== false
  const borderBottomVisible = block.borderStyle === 'borderless' ? false : block.borderBottomVisible !== false
  const headerDividerVisible = showHeaderDivider !== false
  const hasEditableBlankStructure = effectiveSubjectiveStyle === 'blank' && !isFillAnswerBlock && isSubjectiveAnswerBlock
  const [structureAnchor, setStructureAnchor] = useState({ top: 0, left: 0 })
  const structureSubTarget = hoveredQuestion?.subIndex ?? questionSelection?.subIndex ?? null
  const structureTarget = hoveredQuestion?.number ?? questionSelection?.number ?? null
  useLayoutEffect(() => {
    if (settingsPanel !== 'answer' || settingsQuestion === null) return
    const root = blockRef.current
    const toolbar = root?.querySelector<HTMLElement>('.question-structure-tools, .question-hover-tools')
    if (!root || !toolbar) return
    const rootBounds = root.getBoundingClientRect()
    const toolbarBounds = toolbar.getBoundingClientRect()
    const scale = rootBounds.width / root.offsetWidth || 1
    const next = {
      top: (toolbarBounds.bottom - rootBounds.top) / scale - 1,
      left: (toolbarBounds.left - rootBounds.left) / scale,
      width: Math.max(310, toolbarBounds.width / scale),
    }
    setQuestionAnswerPosition((current) => Math.abs(current.top - next.top) < .5 && Math.abs(current.left - next.left) < .5 && Math.abs(current.width - next.width) < .5 ? current : next)
  }, [settingsPanel, settingsQuestion, structureTarget, hoveredQuestion?.number])
  const suppressQuestionClick = useRef(false)
  const draggingQuestionRange = useRef(false)
  const [expandedQuestion, setExpandedQuestion] = useState<number | null>(null)
  const [collapsedFillSubquestions, setCollapsedFillSubquestions] = useState<string[]>([])
  const closeQuestionMenus = () => {
    if (questionSelection?.expandDetails) onQuestionAction?.(undefined, 'collapse-details')
    setExpandedQuestion(null)
    setInlineFillSettingsKey(null)
    setInlineAnswerMenu(null)
    setInlineNumberMenu(null)
    setSettingsPanel(null)
  }
  const showQuestionDetails = structureTarget !== null && (expandedQuestion === structureTarget || questionSelection?.expandDetails === true && questionSelection.number === structureTarget)
  const splitQuestion = (number: number) => {
    closeQuestionMenus()
    setExpandedQuestion(number)
    setHoveredPreset(null)
    setHoveredQuestion({ number, subIndex: null })
    onQuestionAction?.(number, 'add-subquestion')
  }
  const structureItem = structureTarget === null ? undefined : editableQuestionGroup(block).items.find((item) => item.number === structureTarget)
  useEffect(() => {
    const root = blockRef.current
    if (!root) return
    questionHitRows(root).forEach((row) => {
      const number = Number(row.dataset.questionRow ?? row.querySelector<HTMLElement>('[data-question-number]')?.dataset.questionNumber ?? row.dataset.questionNumber)
      row.classList.toggle('question-row-batch-selected', selectedQuestionNumbers.includes(number))
      row.classList.toggle('question-row-active', solutionClickSelection && questionSelection?.number === number)
    })
    root.querySelectorAll<HTMLElement>('[data-answer-preset]').forEach((row) => {
      const number = Number(row.querySelector<HTMLElement>('[data-question-number]')?.dataset.questionNumber)
      row.classList.toggle('question-row-batch-selected', selectedQuestionNumbers.includes(number))
    })
  }, [selectedQuestionNumbers, block, solutionClickSelection, questionSelection?.number])
  const selectedSubType = structureSubTarget === null ? undefined : structureItem?.subquestionTypes?.[structureSubTarget]
  const comprehensiveSubquestion = block.questionGroupDraft?.type === 'comprehensive' && structureSubTarget !== null
  const canChangeComprehensiveType = comprehensiveSubquestion && !structureLocked
  const subquestionCount = structureItem?.subquestionCount ?? 0
  const selectedFillSubquestion = comprehensiveSubquestion && selectedSubType === 'fill' || isFillAnswerBlock && subquestionCount > 0 && structureSubTarget !== null
  const inlineFillScore = (isFillAnswerBlock && subquestionCount === 0 && structureSubTarget === null || selectedFillSubquestion)
  const inlineFillScores = inlineFillScore ? selectedFillSubquestion && structureSubTarget !== null
    ? structureItem?.subquestionBlankScores?.[structureSubTarget]
    : structureItem?.blankScores : undefined
  const inlineFillCount = selectedFillSubquestion && structureSubTarget !== null
    ? structureItem?.subquestionBlankCounts?.[structureSubTarget] ?? 1
    : structureItem?.blankCount ?? 1
  const fillSettingsKey = `${structureTarget}:${structureSubTarget ?? ''}`
  const fillSettingsOpen = inlineFillSettingsKey === fillSettingsKey
  const inlinePerBlankScore = inlineFillScores?.length && inlineFillScores.every((score) => score === inlineFillScores[0])
    ? inlineFillScores[0]
    : inlineFillScores?.length ? undefined : (selectedFillSubquestion && structureSubTarget !== null
      ? structureItem?.subquestionScores?.[structureSubTarget] ?? 0 : structureItem?.score ?? 0) / inlineFillCount
  const selectedMultipleQuestion = (block.objectiveMode === 'multiple' || selectedSubType === 'multiple')
  const isChoiceQuestion = block.kind === 'objective' && block.objectiveMode !== 'judge' && block.questionGroupDraft?.type !== 'judge' || selectedSubType === 'single' || selectedSubType === 'multiple'
  const selectedOptionCount = structureSubTarget === null ? structureItem?.optionCount : structureItem?.subquestionOptionCounts?.[structureSubTarget] ?? structureItem?.optionCount
  const fillSlotCount = isFillAnswerBlock && subquestionCount === 0
    ? Math.max(structureItem?.blankCount ?? 1, block.answerSlotCounts?.[questionNumbers(block.range).indexOf(structureTarget ?? -1)] ?? 1)
    : 0
  const hasMultipleFillSlots = fillSlotCount > 1
  const hasQuestionDetailRows = subquestionCount > 0 || hasMultipleFillSlots
  const showQuestionDetailRows = hasQuestionDetailRows && structureSubTarget === null && (!isFillAnswerBlock || subquestionCount > 0)
  const structureSummaryScore = structureSubTarget === null ? structureItem?.score ?? 0 : hasMultipleFillSlots
    ? structureItem?.blankScores?.[structureSubTarget] ?? (structureItem?.score ?? 0) / fillSlotCount
    : structureItem?.subquestionScores?.[structureSubTarget] ?? (structureItem?.score ?? 0) / Math.max(1, subquestionCount)
  const structureHasMore = showQuestionDetailRows || inlineFillScore && inlineFillCount > 1 || canChangeComprehensiveType || selectedMultipleQuestion
  const structureNeedsTotal = structureSubTarget === null && subquestionCount > 0 || inlineFillScore && inlineFillCount > 1
  const editableRows = subquestionCount || hasMultipleFillSlots ? Array.from({ length: subquestionCount || fillSlotCount }, (_, index) => index) : [undefined]


  useLayoutEffect(() => {
    const root = blockRef.current
    if (structureTarget === null || !root) return
    const labels = [...root.querySelectorAll<HTMLElement>(`[data-question-number="${structureTarget}"]`)]
    const anchor = labels.find((label) => label.getClientRects().length && (structureSubTarget === null || Number(label.dataset.subquestionIndex) === structureSubTarget))
    if (!anchor) return
    const paper = root.closest('.answer-paper')
    const rootBounds = root.getBoundingClientRect()
    const bounds = anchor.getBoundingClientRect()
    const scale = rootBounds.width / root.offsetWidth || 1
    const right = paper?.getBoundingClientRect().right ?? rootBounds.right
    const left = Math.min(bounds.left, right - 326 * scale)
    // The fill controls open below the current question. Shift them right so
    // the following row's question number stays available for selection.
    const fillLeft = isFillAnswerBlock ? Math.min(72, Math.max(0, root.offsetWidth - 620)) : 0
    const comprehensive = block.questionGroupDraft?.type === 'comprehensive'
    setStructureAnchor({ top: (bounds.bottom - rootBounds.top) / scale - 2, left: comprehensive ? 8 : Math.max(0, (left - rootBounds.left) / scale + fillLeft) })
  }, [structureTarget, structureSubTarget, block, layout.width, isFillAnswerBlock])
  useEffect(() => {
    const root = blockRef.current
    if (!root || !onQuestionAction) return
    const labels = root.querySelectorAll<HTMLElement>('[data-question-number]')
    labels.forEach((label) => {
      label.classList.toggle('question-number-active', selected && questionSelection?.number === Number(label.dataset.questionNumber) && (questionSelection.subIndex == null || Number(label.dataset.subquestionIndex) === questionSelection.subIndex))
      label.closest('[data-question-row]')?.classList.toggle('question-row-active', label.classList.contains('question-number-active'))
      label.setAttribute('role', 'button')
      label.setAttribute('tabindex', locked ? '-1' : '0')
      label.setAttribute('aria-label', `编辑第${label.dataset.questionNumber}题${label.dataset.subquestionIndex === undefined ? '' : `第${Number(label.dataset.subquestionIndex) + 1}小题`}`)
    })
    root.querySelectorAll<HTMLElement>('.short-answer-slot-row').forEach((row) => {
      const number = Number(row.dataset.questionRow)
      const subIndex = questionSelection?.number === number ? questionSelection.subIndex : undefined
      if (subIndex != null) row.classList.remove('question-row-active')
      row.querySelectorAll<HTMLElement>('.fill-slot-item[data-subquestion-index]').forEach((slot) => {
        const index = Number(slot.dataset.subquestionIndex)
        slot.classList.toggle('question-row-active', selected && questionSelection?.number === number && (subIndex == null || subIndex === index))
        slot.classList.toggle('question-row-toolbar-active', hoveredQuestion?.number === number && hoveredQuestion.subIndex === index)
      })
    })
    if (block.kind === 'objective') root.querySelectorAll<HTMLElement>('.bubble-row[data-question-row]').forEach((row) => {
      const sameQuestion = hoveredQuestion?.number === Number(row.dataset.questionRow)
      const sameSubquestion = hoveredQuestion?.subIndex === (row.dataset.subquestionIndex === undefined ? null : Number(row.dataset.subquestionIndex))
      row.classList.toggle('question-row-toolbar-active', sameQuestion && sameSubquestion)
    })
  }, [selected, questionSelection?.number, questionSelection?.subIndex, hoveredQuestion, block, locked, onQuestionAction])
  const blankAnswerHtml = hasEditableBlankStructure ? (block.answerRichText === undefined ? defaultBlankAnswerHtml(block, subject) : syncComprehensiveBlankControls(joinLegacyBlankAnswerRows(block.answerRichText), block, subject)) : (block.answerRichText ?? '')
  const gradedBlankAnswerHtml = (() => {
    if (!subjectiveManualGrading || manualScoreStyle === 'handwrite' || block.questionGroupDraft?.type !== 'comprehensive') return blankAnswerHtml
    const template = document.createElement('template')
    template.innerHTML = blankAnswerHtml
    template.content.querySelectorAll('[data-manual-fill-score]').forEach((node) => node.remove())
    template.content.querySelectorAll<HTMLElement>('[data-answer-preset]').forEach((row) => {
      const label = row.querySelector<HTMLElement>('[data-subquestion-index]')
      if (!label) return
      const number = Number(label.dataset.questionNumber)
      const subIndex = Number(label.dataset.subquestionIndex)
      const item = block.questionGroupDraft?.items.find((entry) => entry.number === number)
      if (item?.subquestionTypes?.[subIndex] !== 'fill') return
      const blanks = [...row.querySelectorAll<HTMLElement>('[data-blank-key]')]
      const rail = (score: number) => {
        const span = document.createElement('span')
        span.dataset.manualFillScore = 'true'
        span.contentEditable = 'false'
        span.innerHTML = renderToStaticMarkup(<ManualScoreRail score={score} mode={manualScoreStyle} allowHalfScore={allowHalfScore} inline />)
        return span
      }
      if (fillBlankManualGrading) blanks.forEach((blank, index) => blank.append(rail(item.subquestionBlankScores?.[subIndex]?.[index] ?? (item.subquestionScores?.[subIndex] ?? 0) / Math.max(1, blanks.length))))
      if (!fillBlankManualGrading) row.append(rail(item.subquestionScores?.[subIndex] ?? 0))
    })
    return template.innerHTML
  })()
  const hoveredPresetItem = hoveredPreset ? editableQuestionGroup(block).items.find((item) => item.number === hoveredPreset.number) : undefined
  const cannotDeleteHoveredSubquestion = hoveredPreset?.subIndex !== undefined && (hoveredPresetItem?.subquestionCount ?? 0) <= (block.questionGroupDraft?.type === 'comprehensive' ? 2 : 0)
  const hoveredPresetScore = hoveredPreset?.subIndex === undefined ? hoveredPresetItem?.score
    : hoveredPresetItem?.subquestionScores?.[hoveredPreset.subIndex] ?? (hoveredPresetItem?.score ?? 0) / Math.max(1, hoveredPresetItem?.subquestionCount ?? 1)
  const hoveredFill = hoveredPreset && (block.answerVariant === 'fill' && hoveredPreset.subIndex === undefined
    || hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'fill')
  const hoveredBlankScores = hoveredFill ? hoveredPreset.subIndex === undefined
    ? hoveredPresetItem?.blankScores : hoveredPresetItem?.subquestionBlankScores?.[hoveredPreset.subIndex] : undefined
  const hoveredBlankCount = hoveredPreset?.subIndex === undefined ? hoveredPresetItem?.blankCount ?? 1
    : hoveredPresetItem?.subquestionBlankCounts?.[hoveredPreset.subIndex] ?? 1
  const hoveredHasMore = Boolean(hoveredPreset && (hoveredFill && hoveredBlankCount > 1 || hoveredPreset.subIndex === undefined && (hoveredPresetItem?.subquestionCount ?? 0) > 0 || !structureLocked && block.questionGroupDraft?.type === 'comprehensive' && hoveredPreset.subIndex !== undefined || block.objectiveMode === 'multiple' || hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'multiple'))
  const hoveredNeedsTotal = Boolean(hoveredPreset && (hoveredPreset.subIndex === undefined && (hoveredPresetItem?.subquestionCount ?? 0) > 0 || hoveredFill && hoveredBlankCount > 1))
  const hoveredPerBlankScore = hoveredBlankScores?.length && hoveredBlankScores.every((score) => score === hoveredBlankScores[0])
    ? hoveredBlankScores[0] : hoveredBlankScores?.length ? undefined : (hoveredPresetScore ?? 0) / hoveredBlankCount
  const rememberHoveredLastBlank = (element: HTMLElement) => {
    const blankGroup = element.closest<HTMLElement>('.answer-preset-fill-blanks')
    const blankLabel = blankGroup?.closest<HTMLElement>('[data-answer-preset]')?.querySelector<HTMLElement>('[data-subquestion-index]')
    hoveredLastBlankRef.current = blankGroup && blankLabel
      ? { number: Number(blankLabel.dataset.questionNumber), subIndex: Number(blankLabel.dataset.subquestionIndex) }
      : null
  }
  const hoverAnswerPreset = (event: React.MouseEvent<HTMLDivElement>) => {
    if (locked || !hasEditableBlankStructure || !onQuestionAction) return
    if (event.buttons !== 0 || draggingQuestionRange.current || batchSelectionMode || selectedQuestionNumbers.length > 1) {
      setHoveredPreset(null)
      return
    }
    rememberHoveredLastBlank(event.target as HTMLElement)
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-answer-preset]')
    const root = blockRef.current
    if (!row || !root) { setHoveredPreset(null); return }
    const label = row.querySelector<HTMLElement>('[data-subquestion-index]') ?? row.querySelector<HTMLElement>('[data-question-number]')
    const number = Number(label?.dataset.questionNumber)
    if (!Number.isFinite(number)) { setHoveredPreset(null); return }
    const subIndex = label?.dataset.subquestionIndex === undefined ? undefined : Number(label.dataset.subquestionIndex)
    if ((expandedQuestion === number || questionSelection?.expandDetails && questionSelection.number === number) && structureTarget === number) { setHoveredPreset(null); return }
    setHoveredQuestion(null)
    const hoverKey = `${number}:${subIndex ?? ''}`
    if (suppressedHoverQuestion.current && suppressedHoverQuestion.current !== hoverKey) suppressedHoverQuestion.current = null
    if (suppressedHoverQuestion.current === hoverKey) { setHoveredPreset(null); return }
    if (structureTarget !== null && (structureTarget !== number || structureSubTarget !== (subIndex ?? null))) onQuestionAction(undefined, 'clear')
    const bounds = row.getBoundingClientRect()
    const rootBounds = root.getBoundingClientRect()
    const scale = rootBounds.width / root.offsetWidth || 1
    const top = (bounds.top - rootBounds.top) / scale + 26
    const toolbarWidth = block.questionGroupDraft?.type === 'comprehensive' && subIndex !== undefined ? 600 : block.objectiveMode === 'multiple' ? 620 : 330
    const left = Math.max(8, Math.min(root.offsetWidth - toolbarWidth - 8, (bounds.left - rootBounds.left) / scale + 8))
    setHoveredPreset((previous) => previous?.number === number && previous.subIndex === subIndex && previous.top === top && previous.left === left
      ? previous : { number, subIndex, top, left })
  }

  const deleteSelectedBlank = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['Backspace', 'Delete'].includes(event.key) || locked || !onQuestionAction) return
    const selection = window.getSelection()
    const anchor = selection?.anchorNode
    const previous = anchor && anchor.nodeType === Node.ELEMENT_NODE
      ? anchor.childNodes[selection?.anchorOffset ? selection.anchorOffset - 1 : -1]
      : null
    const adjacentBlank = previous instanceof HTMLElement && previous.matches('.answer-preset-fill-blanks') ? previous : null
    const adjacentLabel = adjacentBlank?.closest<HTMLElement>('[data-answer-preset]')?.querySelector<HTMLElement>('[data-subquestion-index]')
    const target = selectedBlankRef.current ?? (adjacentLabel
      ? { number: Number(adjacentLabel.dataset.questionNumber), subIndex: Number(adjacentLabel.dataset.subquestionIndex) }
      : null)
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    const item = block.questionGroupDraft?.items.find((entry) => entry.number === target.number)
    const count = item?.subquestionTypes?.[target.subIndex] === 'fill' ? item.subquestionBlankCounts?.[target.subIndex] ?? 1 : 0
    if (count > 1) onQuestionAction(target.number, 'blank-count', count - 1, target.subIndex)
  }

  return (
    <QuestionScoreEditContext.Provider value={onQuestionAction && !locked ? (scoreKey, score) => {
      const [number, slot] = scoreKey.split('.').map(Number)
      const part = block.mixedGroup ? block.mergedParts?.find((entry) => questionNumbers(entry.range).includes(number)) : undefined
      const group = editableQuestionGroup(part ?? block)
      const item = group.items.find((entry) => entry.number === number)
      const action = group.type === 'fill' && slot && !item?.subquestionCount ? 'slot-score' : 'score'
      onQuestionAction(number, part ? `mixed-part-action:${part.id}:${action}` : action, score, slot ? slot - 1 : undefined)
    } : null}>
    <div
      ref={blockRef}
      className={`answer-block kind-${block.kind} ${block.questionGroupDraft?.type === 'comprehensive' ? 'is-comprehensive-block' : ''} ${isPlainBlankRegion ? 'plain-blank-region' : ''} ${hasEditableBlankStructure ? 'has-editable-blank-structure' : ''} ${seamlessTop ? 'seamless-top' : ''} ${seamlessLeft ? 'seamless-left' : ''} ${block.contentElements?.includes('table') ? 'has-content-table' : ''} ${!borderTopVisible ? 'no-border-top' : ''} ${!borderBottomVisible ? 'no-border-bottom' : ''} ${!headerDividerVisible ? 'no-heading-divider' : ''} ${block.userInserted ? 'user-inserted' : ''} ${selected ? 'selected' : ''} ${multiSelected ? 'multi-selected' : ''}${embeddedPart ? ' embedded-mixed-part' : ''}`}
      data-block-id={block.id}
      data-block-kind={block.kind}
      data-block-range={block.range ?? ''}
      data-block-locked={block.locked ? 'true' : 'false'}
      style={style}
      onMouseMove={(event) => {
        if (block.mixedGroup) return
        const target = event.target as HTMLElement
        if (target.closest('.block-settings-popover')) return
        setHoveringAnswerArea(Boolean(target.closest('.answer-rich-editor, .block-floating-tools')))
        if (target.closest('.question-structure-tools, .question-hover-tools')) return
        const toolbar = blockRef.current?.querySelector<HTMLElement>('.question-structure-tools')
        if (hoveredQuestion && toolbar) {
          const bounds = toolbar.getBoundingClientRect()
          if (event.clientX >= bounds.left - 8 && event.clientX <= bounds.right + 8 && event.clientY >= bounds.top - 12 && event.clientY <= bounds.bottom + 4) return
        }
        const row = target.closest<HTMLElement>('[data-question-row]')
        if (!row && inlineAnswerMenu === null && inlineNumberMenu === null && inlineFillSettingsKey === null) setHoveredQuestion(null)
        const hoveringFillSlot = embeddedPart && Boolean(target.closest('.fill-slot-item'))
        if (event.buttons || locked || batchSelectionMode || !onQuestionAction || target.closest('.answer-rich-editor, input, select, textarea') || target.closest('button') && !hoveringFillSlot) return
        if (!row) return
        if (row.classList.contains('short-answer-slot-row')) {
          const root = blockRef.current
          const scale = root ? root.getBoundingClientRect().width / root.offsetWidth || 1 : 1
          const lastSlotRight = Math.max(...[...row.querySelectorAll<HTMLElement>('.fill-slot-item')].map((slot) => {
            const response = slot.querySelector<HTMLElement>('.slot-response-cells')
            return response ? response.getBoundingClientRect().right + 26 * scale : slot.getBoundingClientRect().right
          }))
          if (Number.isFinite(lastSlotRight)) row.style.setProperty('--fill-highlight-width', `${Math.min(row.offsetWidth, (lastSlotRight - row.getBoundingClientRect().left) / scale + 12)}px`)
        }
        const label = row?.querySelector<HTMLElement>('[data-question-number]') ?? row?.parentElement?.closest<HTMLElement>('[data-question-row]')?.querySelector<HTMLElement>('[data-question-number]')
        const number = Number(row?.dataset.questionRow ?? label?.dataset.questionNumber)
        if (!row || !Number.isFinite(number)) return
        if ((expandedQuestion === number || questionSelection?.expandDetails && questionSelection.number === number) && structureTarget === number) return
        const subIndex = row.dataset.subquestionIndex === undefined ? label?.dataset.subquestionIndex === undefined ? null : Number(label.dataset.subquestionIndex) : Number(row.dataset.subquestionIndex)
        const hoverKey = `${number}:${subIndex ?? ''}`
        if (suppressedHoverQuestion.current && suppressedHoverQuestion.current !== hoverKey) suppressedHoverQuestion.current = null
        if (suppressedHoverQuestion.current === hoverKey) return
        setHoveredQuestion((previous) => previous?.number === number && previous.subIndex === subIndex ? previous : { number, subIndex })
      }}
      onMouseLeave={() => { hoveredLastBlankRef.current = null; setHoveringAnswerArea(false); if (settingsPanel === 'answer' || inlineAnswerMenu !== null || inlineNumberMenu !== null || inlineFillSettingsKey !== null) return; suppressedHoverQuestion.current = null; setHoveredQuestion(null); setHoveredPreset(null); if (!embeddedPart && !solutionClickSelection && !draggingQuestionRange.current && selectedQuestionNumbers.length <= 1 && questionSelection?.number !== undefined && !questionSelection.expandDetails && !batchSelectionMode) onQuestionAction?.(undefined, 'clear') }}
      onPointerDown={(event) => {
        if (block.mixedGroup) return
        const target = event.target as HTMLElement
        if ((solutionClickSelection && solutionTyping || essayEditing) && target.closest('.answer-rich-editor')) return
        if (event.button !== 0 || !onQuestionAction || target.closest('button, input, select, textarea, .question-structure-tools')) return
        const directQuestion = target.closest<HTMLElement>('[data-question-number]')
        if (target.closest('[contenteditable="true"]') && !target.closest('.answer-rich-editor') && !directQuestion) return
        const root = blockRef.current
        if (!root) return
        const grid = target.closest<HTMLElement>('.objective-grid')
        const bodyTop = root.querySelector('.answer-block-heading')?.getBoundingClientRect().bottom ?? root.getBoundingClientRect().top
        const hit = target.closest<HTMLElement>('[data-question-row]') ?? directQuestion ?? grid ?? target.closest<HTMLElement>('.answer-rich-editor') ?? (event.clientY > bodyTop ? root : null)
        if (!hit) return
        const rows = questionHitRows(root)
        const row = hit.matches('[data-question-row], [data-question-number]') ? hit : nearestQuestionRow(rows, event.clientX, event.clientY)
        const startNumber = Number(row?.dataset.questionRow ?? row?.dataset.questionNumber ?? row?.querySelector<HTMLElement>('[data-question-number]')?.dataset.questionNumber)
        if (!row || !Number.isFinite(startNumber)) return
        if (!solutionClickSelection) row.setPointerCapture(event.pointerId)
        const originX = event.clientX
        const originY = event.clientY
        let lastNumber = startNumber
        const move = (pointer: PointerEvent) => {
          if (Math.abs(pointer.clientX - originX) + Math.abs(pointer.clientY - originY) < 5) return
          const bounds = root.getBoundingClientRect()
          if (pointer.clientX < bounds.left - 8 || pointer.clientX > bounds.right + 8 || pointer.clientY < bounds.top - 8 || pointer.clientY > bounds.bottom + 8) return
          const hovered = nearestQuestionRow(questionHitRows(root), pointer.clientX, pointer.clientY)
          if (!hovered || !blockRef.current?.contains(hovered)) return
          const number = Number(hovered.dataset.questionRow ?? hovered.dataset.questionNumber ?? hovered.querySelector<HTMLElement>('[data-question-number]')?.dataset.questionNumber)
          if (!Number.isFinite(number) || number === lastNumber) return
          lastNumber = number
          draggingQuestionRange.current = true
          suppressQuestionClick.current = true
          onQuestionAction(number, 'range-select', startNumber)
        }
        const finish = (pointer: PointerEvent) => {
          move(pointer)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          window.setTimeout(() => { suppressQuestionClick.current = false; draggingQuestionRange.current = false }, 350)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', finish, { once: true })
        window.addEventListener('pointercancel', finish, { once: true })
      }}
      onClick={(event) => {
        if (block.mixedGroup) { onSelect(false); return }
        if (suppressQuestionClick.current) { suppressQuestionClick.current = false; event.preventDefault(); event.stopPropagation(); return }
        const target = event.target as HTMLElement
        if (target.closest('.block-settings-popover, .metis-select-dropdown, [role="listbox"], [role="option"]')) return
        if (solutionClickSelection && !solutionTyping && !target.closest('button, input, select, textarea, .question-structure-tools, .question-hover-tools')) {
          const root = blockRef.current
          const row = root ? nearestQuestionRow(questionHitRows(root), event.clientX, event.clientY) : null
          const label = row?.querySelector<HTMLElement>('[data-question-number]') ?? row
          const number = Number(row?.dataset.questionRow ?? label?.dataset.questionNumber)
          if (row && Number.isFinite(number)) {
            onQuestionAction?.(number, 'select', row.dataset.subquestionIndex === undefined ? label?.dataset.subquestionIndex === undefined ? undefined : Number(label.dataset.subquestionIndex) : Number(row.dataset.subquestionIndex))
            return
          }
        }
        if (solutionClickSelection && solutionTyping && target.closest('.answer-rich-editor')) return
        if (target.closest('.answer-rich-editor[contenteditable="true"]') && (hasEditableBlankStructure || !target.closest('[data-question-number]'))) {
          const preset = target.closest<HTMLElement>('[data-answer-preset]')
          const label = preset?.querySelector<HTMLElement>('[data-subquestion-index]') ?? preset?.querySelector<HTMLElement>('[data-question-number]')
          if (label) suppressedHoverQuestion.current = `${label.dataset.questionNumber}:${label.dataset.subquestionIndex ?? ''}`
          setHoveredQuestion(null)
          setHoveredPreset(null)
          if (questionSelection?.number !== undefined && !batchSelectionMode) onQuestionAction?.(undefined, 'clear')
          return
        }
        const clickGrid = batchSelectionMode ? target.closest<HTMLElement>('.objective-grid') : null
        const clickedRow = target.closest<HTMLElement>('[data-question-row]')
        const question = target.closest<HTMLElement>('[data-question-number]') ?? clickedRow?.querySelector<HTMLElement>('[data-question-number]') ?? clickedRow?.parentElement?.closest<HTMLElement>('[data-question-row]')?.querySelector<HTMLElement>('[data-question-number]') ?? (clickGrid && blockRef.current ? nearestQuestionRow(questionHitRows(blockRef.current), event.clientX, event.clientY)?.querySelector<HTMLElement>('[data-question-number]') : null)
        if (question && onQuestionAction && !locked) {
          setSettingsPanel(null)
          setActiveSlotKey(null)
          const multiAction = event.shiftKey ? 'range-select' : event.metaKey || event.ctrlKey || batchSelectionMode ? 'toggle-select' : undefined
          if (multiAction) {
            event.preventDefault()
            onQuestionAction(Number(question.dataset.questionNumber), multiAction, undefined)
          } else {
            if (embeddedPart) {
              onQuestionAction(Number(question.dataset.questionNumber), 'select', clickedRow?.dataset.subquestionIndex === undefined ? question.dataset.subquestionIndex === undefined ? undefined : Number(question.dataset.subquestionIndex) : Number(clickedRow.dataset.subquestionIndex))
              return
            }
            const number = Number(question.dataset.questionNumber)
            const subIndex = clickedRow?.dataset.subquestionIndex ?? question.dataset.subquestionIndex
            suppressedHoverQuestion.current = null
            setHoveredQuestion({ number, subIndex: subIndex === undefined ? null : Number(subIndex) })
            setHoveredPreset(null)
            onQuestionAction(number, 'select', subIndex === undefined ? undefined : Number(subIndex))
          }
          return
        }
        if (structureTarget !== null) onQuestionAction?.(undefined, 'clear')
        onSelect(event.metaKey || event.ctrlKey || event.shiftKey)
      }}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && (event.target as HTMLElement).matches('[data-question-number]')) { event.preventDefault(); (event.target as HTMLElement).click(); return }
        if (event.key === 'Escape' && structureTarget !== null) onQuestionAction?.(undefined, 'clear')
        if (event.key === 'Enter' && event.target === event.currentTarget) onSelect(false)
      }}
      role="button"
      tabIndex={0}
      aria-label={`编辑${block.title}`}
    >
      {(hoveredQuestion !== null || settingsPanel === 'answer' && settingsQuestion === structureTarget || inlineAnswerMenu !== null && inlineAnswerMenu === structureTarget) && structureTarget !== null && !batchSelectionMode && selectedQuestionNumbers.length <= 1 && onQuestionAction && <div className={`question-structure-tools ${showQuestionDetails && showQuestionDetailRows ? '' : 'is-compact'} ${block.questionGroupDraft?.type === 'comprehensive' ? 'is-comprehensive' : ''} ${comprehensiveSubquestion || selectedMultipleQuestion || isFillAnswerBlock ? 'has-inline-question-settings' : ''}`} style={{ top: structureAnchor.top, left: structureAnchor.left }} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
        <div className="question-structure-toolbar-head">
          <strong>{structureTarget}{structureSubTarget !== null ? `（${structureSubTarget + 1}）` : '.'}</strong>
          {structureHasMore ? <button type="button" className="question-score-summary" aria-expanded={showQuestionDetailRows ? showQuestionDetails : fillSettingsOpen} aria-label={`第${structureTarget}题${structureNeedsTotal ? '共' : ''}${structureSummaryScore}分，展开设置`} title="展开分值与小题设置" onClick={() => {
            setInlineAnswerMenu(null)
            setInlineNumberMenu(null)
            setSettingsPanel(null)
            if (showQuestionDetailRows) setInlineFillSettingsKey(null)
            else setExpandedQuestion(null)
            if (showQuestionDetailRows) {
              if (questionSelection?.expandDetails && questionSelection.number === structureTarget) {
                onQuestionAction?.(undefined, 'collapse-details')
                setExpandedQuestion(null)
              } else setExpandedQuestion((current) => current === structureTarget ? null : structureTarget)
            }
            else setInlineFillSettingsKey((current) => current === fillSettingsKey ? null : fillSettingsKey)
          }}>{structureNeedsTotal && '共'} <b>{structureSummaryScore}</b> 分 <ChevronDown size={13} /></button> : <span className="question-score-summary is-direct" onFocusCapture={closeQuestionMenus}><InlineQuestionNumber value={structureSummaryScore} label={`第${structureTarget}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, inlineFillScore ? 'blank-score' : hasMultipleFillSlots ? 'slot-score' : 'score', score, structureSubTarget ?? undefined)} /></span>}
          {!structureLocked && (inlineFillScore || isFillAnswerBlock && subquestionCount === 0) && <button type="button" className="question-structure-add question-option-action insert-blank-action" aria-label="插入一个空" title="插入一个空" data-tooltip="插入一个空" disabled={inlineFillCount >= 20} onClick={() => { closeQuestionMenus(); setInlineFillSettingsKey(fillSettingsKey); onQuestionAction(structureTarget, 'add-blank', selectedFillSubquestion ? structureSubTarget ?? undefined : undefined) }}><svg width="22" height="20" viewBox="0 0 22 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 12v4h12v-4M16 3v8M12 7h8" /></svg></button>}
          <div className="question-structure-title-actions">
            {<>
              {(inlineFillScore || comprehensiveSubquestion || selectedMultipleQuestion) && !showQuestionDetailRows && <span className="question-fill-settings-action question-fill-settings-anchor">
                {structureHasMore && fillSettingsOpen && <div className={`question-fill-settings-menu ${inlineFillScore ? 'is-fill-score-settings' : ''} ${selectedMultipleQuestion && !comprehensiveSubquestion ? 'is-partial-score-settings' : ''} ${comprehensiveSubquestion && selectedSubType === 'multiple' ? 'is-multiple-choice' : ''}`} role="group" aria-label={inlineFillScore ? '填空与分值设置' : '小题设置'} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
                  {canChangeComprehensiveType && <label>题型<select aria-label={`第${structureTarget}题第${structureSubTarget + 1}小题题型`} value={selectedSubType ?? 'solution'} onChange={(event) => onQuestionAction(structureTarget, `subquestion-type:${event.currentTarget.value}`, undefined, structureSubTarget)}><option value="single">单选题</option><option value="multiple">多选题</option><option value="judge">判断题</option><option value="fill">填空题</option><option value="solution">解答题</option>{selectedSubType === 'essay' && <option value="essay">作文题</option>}</select></label>}
                  {canChangeComprehensiveType && (selectedSubType === 'single' || selectedSubType === 'multiple') && <label><InlineQuestionNumber value={selectedOptionCount ?? 4} label={`第${structureTarget}题第${structureSubTarget + 1}小题选项数`} unit="个选项" min={MIN_CHOICE_OPTIONS} max={MAX_CHOICE_OPTIONS} step={1} alwaysShowStepper onCommit={(count) => onQuestionAction(structureTarget, 'option-count', count, structureSubTarget)} /></label>}
                  {structureLocked && selectedMultipleQuestion && <label>分值 <InlineQuestionNumber value={structureSummaryScore} label={`第${structureTarget}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, 'score', score, structureSubTarget ?? undefined)} /></label>}
                  {selectedMultipleQuestion && <label>少选得 <InlineQuestionNumber value={structureSubTarget === null ? structureItem?.partialScore ?? 0 : structureItem?.subquestionPartialScores?.[structureSubTarget] ?? structureItem?.partialScore ?? 0} label={`第${structureTarget}题少选得分`} unit="分" min={0} max={structureSummaryScore} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, 'partial-score', score, structureSubTarget ?? undefined)} /></label>}
                  {inlineFillScore && <>
                    <div className="question-fill-settings-fields">
                      <label>空数 <InlineQuestionNumber value={inlineFillCount} label={`第${structureTarget}题空数`} unit="个空" min={1} max={20} step={1} alwaysShowStepper onCommit={(count) => onQuestionAction(structureTarget, 'blank-count', count, structureSubTarget ?? undefined)} /></label>
                      {inlineFillCount === 1
                        ? <label>分值 <InlineQuestionNumber value={inlineFillScores?.[0] ?? (selectedFillSubquestion && structureSubTarget !== null ? structureItem?.subquestionScores?.[structureSubTarget] : structureItem?.score)} label={`第${structureTarget}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, 'blank-score', score, structureSubTarget ?? undefined)} /></label>
                        : <label>统一每空 <InlineQuestionNumber value={inlinePerBlankScore} label={`第${structureTarget}题统一每空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, 'blank-score', score, structureSubTarget ?? undefined)} /></label>}
                    </div>
                    {inlineFillCount > 1 && <div className="question-blank-score-list">
                      {Array.from({ length: inlineFillCount }, (_, blankIndex) => <div className="question-blank-score-row" key={blankIndex}>
                        <span>空{circledNumbers[blankIndex] ?? blankIndex + 1}</span>
                        <InlineQuestionNumber value={inlineFillScores?.[blankIndex] ?? (selectedFillSubquestion && structureSubTarget !== null ? structureItem?.subquestionScores?.[structureSubTarget] ?? 0 : structureItem?.score ?? 0) / inlineFillCount} label={`第${structureTarget}题第${blankIndex + 1}空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(structureTarget, selectedFillSubquestion ? `comprehensive-blank-score:${blankIndex}` : 'slot-score', score, selectedFillSubquestion ? structureSubTarget ?? undefined : blankIndex)} />
                        <button type="button" className="question-blank-delete" aria-label={`删除第${structureTarget}题第${blankIndex + 1}空`} title={`删除空${blankIndex + 1}`} onClick={() => onQuestionAction(structureTarget, `delete-blank:${blankIndex}`, undefined, selectedFillSubquestion ? structureSubTarget ?? undefined : undefined)}><Trash2 size={14} /></button>
                      </div>)}
                    </div>}
                  </>}
                  <button type="button" className="question-fill-settings-confirm" onClick={() => setInlineFillSettingsKey(null)}>确定</button>
                </div>}
              </span>}
              {!structureLocked && <button type="button" className="question-structure-add question-option-action" disabled={subquestionCount >= 20} aria-label={subquestionCount > 0 ? '新增小题' : '拆分小题'} data-tooltip={subquestionCount >= 20 ? '最多 20 个小题' : subquestionCount > 0 ? '新增小题' : '拆分小题'} title={subquestionCount >= 20 ? '最多 20 个小题' : subquestionCount > 0 ? '新增小题' : '拆分小题'} onClick={() => splitQuestion(structureTarget)}><Network size={18} /></button>}
              {!structureLocked && isChoiceQuestion && <>
                <button type="button" className="question-structure-add question-option-action" disabled={(selectedOptionCount ?? 4) >= MAX_CHOICE_OPTIONS} aria-label="增加一个选项" data-tooltip="增加一个选项：A–D 变为 A–E" onClick={() => { closeQuestionMenus(); onQuestionAction(structureTarget, 'add-option', structureSubTarget ?? undefined) }}><span className="question-option-action-icon" aria-hidden="true">A＋</span></button>
                <button type="button" className="question-structure-add question-option-action" disabled={(selectedOptionCount ?? 4) <= MIN_CHOICE_OPTIONS} aria-label="减少一个选项" data-tooltip="减少一个选项：A–D 变为 A–C" onClick={() => { closeQuestionMenus(); onQuestionAction(structureTarget, 'remove-option', structureSubTarget ?? undefined) }}><span className="question-option-action-icon" aria-hidden="true">A－</span></button>
              </>}
              {!structureLocked && <button type="button" className="question-structure-add question-option-action" aria-label="插入题目" data-tooltip="插入题目" title="插入题目" onClick={() => { closeQuestionMenus(); onQuestionAction(structureTarget, 'insert-after') }}><Plus size={16} /></button>}

              {hasAnswerSettings && <span className="question-answer-action">
                <button type="button" className="question-structure-add question-option-action" aria-label="作答设置" aria-expanded={(isFillAnswerBlock || selectedFillSubquestion) && inlineAnswerMenu === structureTarget} data-tooltip="设置本题作答区" title="作答设置" onClick={(event) => {
                  if (isFillAnswerBlock || selectedFillSubquestion) {
                    const nextMenu = inlineAnswerMenu === structureTarget ? null : structureTarget
                    closeQuestionMenus()
                    setInlineAnswerMenu(nextMenu)
                  }
                  else openQuestionSettings(structureTarget, 'answer', event.currentTarget)
                }}><Pencil size={16} /><ChevronDown size={12} /></button>
                {(isFillAnswerBlock || selectedFillSubquestion) && inlineAnswerMenu === structureTarget && <div className="question-answer-menu" role="group" aria-label={`第${structureTarget}题作答设置`} onPointerDown={(event) => event.stopPropagation()}>
                  {(selectedFillSubquestion && structureSubTarget !== null
                    ? Array.from({ length: inlineFillCount }, (_, index) => index + 1)
                    : block.answerSlotNumbers?.[questionNumbers(block.range).indexOf(structureTarget)]?.length ? block.answerSlotNumbers[questionNumbers(block.range).indexOf(structureTarget)] : Array.from({ length: Math.max(1, block.answerSlotCounts?.[questionNumbers(block.range).indexOf(structureTarget)] ?? 1) }, (_, index) => index + 1)).map((slot, index) => {
                    const slotKey = selectedFillSubquestion && structureSubTarget !== null ? `${structureTarget}.${structureSubTarget + 1}.${slot}` : `${structureTarget}.${slot}`
                    const slotStyle = block.answerSlotSettings?.[slotKey]?.style ?? effectiveSubjectiveStyle
                    const count = block.answerSlotSettings?.[slotKey]?.count ?? (slotStyle === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(slotStyle) ? 4 : 1)
                    const unit = slotStyle === 'lines' || slotStyle === 'four-line' ? '行' : slotStyle === 'bracket' ? '个' : '格'
                    return <label key={slotKey}>第{index + 1}空<select aria-label={`第${structureTarget}题第${index + 1}空作答样式`} value={slotStyle} onChange={(event) => {
                      const style = event.currentTarget.value as FillSlotStyle
                      updateSlotSetting(slotKey, { style, count: style === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(style) ? 4 : 1 })
                    }}>
                      <option value="lines">作答线</option><option value="bracket">括号</option><option value="squares">方格</option><option value="composition">作文格</option><option value="tian">田字格</option><option value="mi">米字格</option><option value="four-line">四线三格</option>
                    </select><input key={`${slotKey}-${slotStyle}`} type="number" min={1} max={slotStyle === 'composition' ? 200 : 40} step={1} defaultValue={count} aria-label={`第${structureTarget}题第${index + 1}空${unit}数`} onBlur={(event) => {
                      const value = event.currentTarget.valueAsNumber
                      if (Number.isFinite(value)) updateSlotSetting(slotKey, { count: Math.max(1, Math.min(slotStyle === 'composition' ? 200 : 40, Math.round(value))) })
                    }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} /><span>{unit}</span></label>
                  })}
                  <div className="question-answer-menu-actions"><button type="button" className="question-answer-popover-confirm" onClick={() => setInlineAnswerMenu(null)}>确定</button></div>
                </div>}
              </span>}
              {(inlineFillScore || isFillAnswerBlock && subquestionCount === 0) && inlineFillCount > 1 && <span className="question-number-action">
                <button type="button" className="question-structure-add question-option-action" aria-label="修改序号" aria-expanded={inlineNumberMenu === structureTarget} data-tooltip="修改各空序号" title="修改序号" onClick={() => {
                  if (inlineNumberMenu === structureTarget) { setInlineNumberMenu(null); return }
                  openInlineNumberSettings(structureTarget, selectedFillSubquestion ? structureSubTarget ?? undefined : undefined)
                }}><ListOrdered size={16} /></button>
                {inlineNumberMenu === structureTarget && (() => {
                  const questionIndex = questionNumbers(block.range).indexOf(structureTarget)
                  const targetName = settingsBlankTarget?.subIndex === undefined ? `第${structureTarget}题` : `第${structureTarget}题（${settingsBlankTarget.subIndex + 1}）`
                  return <div className="question-number-menu" role="group" aria-label={`${targetName}空序号设置`} onPointerDown={(event) => event.stopPropagation()}>
                    <strong>修改序号</strong>
                    <input value={slotNumberDrafts[questionIndex] ?? ''} aria-label={`${targetName}各空序号`} onFocus={(event) => { setActiveNumberInput(questionIndex); rememberSlotSelection(questionIndex, event.currentTarget) }} onSelect={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onPointerUp={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onClick={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onKeyUp={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onChange={(event) => { rememberSlotSelection(questionIndex, event.currentTarget); setSlotNumberErrors((errors) => errors.map((error, index) => index === questionIndex ? '' : error)); setSlotNumberDrafts((drafts) => drafts.map((draft, index) => index === questionIndex ? event.target.value : draft)) }} onKeyDown={(event) => { if (event.key === 'Enter') commitSlotNumbers() }} />
                    {activeNumberInput === questionIndex && <div className="slot-number-keyboard" role="group" aria-label={`第${structureTarget}题序号键盘`}>
                      {slotKeyboardRows.map((row) => <div className="slot-keyboard-row" key={row.label}>
                        <span>{row.label}</span>
                        <div>{row.values.map((value) => <button type="button" key={value} onMouseDown={(event) => event.preventDefault()} onClick={() => insertSlotLabel(questionIndex, value)}>{value}</button>)}</div>
                      </div>)}
                    </div>}
                    {slotNumberErrors[questionIndex] && <small role="alert">{slotNumberErrors[questionIndex]}</small>}
                    <button type="button" className="question-number-apply" onClick={commitSlotNumbers}>应用</button>
                  </div>
                })()}
              </span>}
              {!structureLocked && <button type="button" className="question-structure-row-delete" disabled={structureSubTarget !== null && subquestionCount <= (block.questionGroupDraft?.type === 'comprehensive' ? 2 : 0)} aria-label={structureSubTarget === null ? `删除第 ${structureTarget} 题` : `删除第 ${structureTarget} 题第 ${structureSubTarget + 1} 小题`} title={structureSubTarget === null ? '删除本题（可撤销）' : '删除本小题（可撤销）'} onClick={() => onQuestionAction(structureTarget, structureSubTarget === null ? 'delete' : 'delete-subquestion', undefined, structureSubTarget ?? undefined)}><Trash2 size={16} /></button>}
            </>}
            <button type="button" aria-label="关闭题目操作" onClick={() => { suppressedHoverQuestion.current = `${structureTarget}:${structureSubTarget ?? ''}`; setExpandedQuestion(null); setHoveredQuestion(null); if (questionSelection?.number !== undefined) onQuestionAction(undefined, 'clear') }}>×</button>
          </div>
        </div>
        {showQuestionDetails && showQuestionDetailRows && <div className="question-structure-rows">
          {hasMultipleFillSlots && <div className="question-structure-fill-summary">
            <InlineQuestionNumber value={fillSlotCount} label={`第${structureTarget}题小题数`} unit="个小题" min={1} max={20} step={1} onCommit={(count) => onQuestionAction(structureTarget, 'blank-count', count)} />
            <InlineQuestionNumber value={structureItem?.score} label={`第${structureTarget}题总分`} unit="分" min={0} max={300} step={0.5} onCommit={(score) => onQuestionAction(structureTarget, 'score', score)} />
          </div>}
          {editableRows.map((index) => {
            const score = index === undefined ? structureItem?.score ?? 0 : hasMultipleFillSlots ? structureItem?.blankScores?.[index] ?? (structureItem?.score ?? 0) / fillSlotCount : structureItem?.subquestionScores?.[index] ?? (structureItem?.score ?? 0) / subquestionCount
            const blanks = index === undefined ? structureItem?.blankCount ?? 1 : structureItem?.subquestionBlankCounts?.[index] ?? 1
            const fillSubquestion = index !== undefined && !hasMultipleFillSlots && (isFillAnswerBlock || block.questionGroupDraft?.type === 'comprehensive' && structureItem?.subquestionTypes?.[index] === 'fill')
            const fillSubKey = `${structureTarget}.${index}`
            const fillSubExpanded = !collapsedFillSubquestions.includes(fillSubKey)
            const rowLabel = index === undefined ? '本题' : `小题（${index + 1}）`
            return <div key={index ?? 'whole'} className={`question-structure-row ${index !== undefined && index === structureSubTarget ? 'is-current' : ''} ${fillSubquestion && blanks > 1 ? 'has-fill-blank-details' : ''}`}>
              {index !== undefined && <strong>（{index + 1}）</strong>}
              <div className="question-structure-toolbar-fields">
                {!structureLocked && index !== undefined && block.questionGroupDraft?.type === 'comprehensive' && <select
                  className="question-structure-part-type"
                  aria-label={`第${structureTarget}题第${index + 1}小题题型`}
                  value={structureItem?.subquestionTypes?.[index] ?? ''}
                  onChange={(event) => onQuestionAction(structureTarget, `subquestion-type:${event.currentTarget.value}`, undefined, index)}
                >
                  <option value="" disabled>选择题型</option>
                  <option value="single">单选题</option>
                  <option value="multiple">多选题</option>
                  <option value="judge">判断题</option>
                  <option value="fill">填空题</option>
                  <option value="solution">解答题</option>
                  {(structureItem?.subquestionTypes?.[index] === 'essay') && <option value="essay">作文题</option>}
                </select>}
                {[
                  ...(fillSubquestion ? [{ title: '空数', value: blanks, action: 'blank-count', unit: '个空', min: 1, max: 20, step: 1 }] : []),
                  ...(index === undefined || fillSubquestion && blanks > 1 ? [] : [{ title: '分值', value: score, action: hasMultipleFillSlots ? 'slot-score' : fillSubquestion ? 'blank-score' : 'score', unit: '分', min: 0, step: 0.5 }]),
                  ...(index !== undefined && (block.objectiveMode === 'multiple' || structureItem?.subquestionTypes?.[index] === 'multiple') ? [{ title: '少选得分', value: structureItem?.subquestionPartialScores?.[index] ?? 0, action: 'partial-score', unit: '分', min: 0, max: score, step: 0.5 }] : []),
                ].map(({ title, value, action, unit, min, max, step }) => <span key={`${structureTarget}-${action}`} className="question-structure-score-field">
                  {action === 'partial-score' && <span>少选得</span>}
                  {action === 'blank-count' && <span>空数</span>}
                  <InlineQuestionNumber
                    value={value}
                    label={`${rowLabel}${title}`}
                    unit={unit}
                    min={min}
                    max={max}
                    step={step}
                    alwaysShowStepper
                    onCommit={(next) => onQuestionAction(structureTarget, action, next, index)}
                  />
                </span>)}
                {fillSubquestion && blanks > 1 && <><span className="question-fill-total-score">共 {score} 分</span><label className="question-uniform-blank-score">统一每空 <InlineQuestionNumber value={structureItem?.subquestionBlankScores?.[index]?.every((value) => value === structureItem.subquestionBlankScores?.[index]?.[0]) ? structureItem.subquestionBlankScores[index][0] : undefined} label={`${rowLabel}统一每空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(value) => onQuestionAction(structureTarget, 'blank-score', value, index)} /></label><button type="button" className="question-fill-expand" aria-expanded={fillSubExpanded} aria-label={`${fillSubExpanded ? '收起' : '展开'}${rowLabel}逐空分值`} onClick={() => setCollapsedFillSubquestions((current) => current.includes(fillSubKey) ? current.filter((key) => key !== fillSubKey) : [...current, fillSubKey])}><ChevronDown size={14} /></button></>}
                {fillSubquestion && blanks > 1 && <button type="button" className="question-structure-add question-option-action" aria-label={`${rowLabel}修改各空序号`} title="修改序号" data-tooltip="修改各空序号" onClick={() => {
                  setHoveredPreset(null)
                  setHoveredQuestion({ number: structureTarget, subIndex: index ?? null })
                  if (questionSelection?.expandDetails) onQuestionAction(undefined, 'collapse-details')
                  openInlineNumberSettings(structureTarget, index)
                }}><ListOrdered size={16} /></button>}
              </div>
              {!structureLocked && index !== undefined && !hasMultipleFillSlots && <button type="button" className="question-structure-row-delete"
                disabled={subquestionCount <= (block.questionGroupDraft?.type === 'comprehensive' ? 2 : 0)}
                aria-label={`删除${rowLabel}`}
                title={block.questionGroupDraft?.type === 'comprehensive' && subquestionCount <= 2 ? '综合题至少保留两道小题' : `删除${rowLabel}`}
                onClick={() => {
                  onQuestionAction(structureTarget, 'delete-subquestion', index)
                }}><Trash2 size={14} /></button>}
              {fillSubquestion && blanks > 1 && fillSubExpanded && <div className="question-blank-score-list question-subquestion-blank-scores" role="group" aria-label={`${rowLabel}逐空分值`}>
                {Array.from({ length: blanks }, (_, blankIndex) => <div className="question-blank-score-row" key={blankIndex}>
                  <span>空{circledNumbers[blankIndex] ?? blankIndex + 1}</span>
                  <InlineQuestionNumber value={structureItem?.subquestionBlankScores?.[index]?.[blankIndex] ?? score / blanks} label={`${rowLabel}第${blankIndex + 1}空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(value) => onQuestionAction(structureTarget, `comprehensive-blank-score:${blankIndex}`, value, index)} />
                </div>)}
              </div>}
            </div>
          })}
        </div>}
        {showQuestionDetails && showQuestionDetailRows && <div className="question-structure-toolbar-footer">
          <button type="button" className="question-structure-confirm" onClick={() => { suppressedHoverQuestion.current = `${structureTarget}:${structureSubTarget ?? ''}`; setExpandedQuestion(null); setHoveredQuestion(null); if (questionSelection?.number !== undefined) onQuestionAction(undefined, 'clear') }}>确定</button>
        </div>}
      </div>}
      {hoveredPreset && !batchSelectionMode && onQuestionAction && !(structureTarget === hoveredPreset.number && structureSubTarget === (hoveredPreset.subIndex ?? null)) && <div className="question-hover-tools" style={{ top: hoveredPreset.top, left: hoveredPreset.left }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} aria-label={`第${hoveredPreset.number}题快捷操作`}>
        <strong className="question-hover-number">{hoveredPreset.number}.{hoveredPreset.subIndex === undefined ? '' : `（${hoveredPreset.subIndex + 1}）`}</strong>
        <span className="question-fill-settings-action">
          {hoveredHasMore ? <button type="button" className="question-score-summary question-fill-settings-trigger" title="展开分值与小题设置" aria-label={`第${hoveredPreset.number}题${hoveredNeedsTotal ? '共' : ''}${hoveredPresetScore ?? 0}分，展开设置`} aria-expanded={inlineFillSettingsKey === `${hoveredPreset.number}:${hoveredPreset.subIndex ?? ''}`} onClick={() => { const key = `${hoveredPreset.number}:${hoveredPreset.subIndex ?? ''}`; setInlineAnswerMenu(null); setInlineNumberMenu(null); setExpandedQuestion(null); setSettingsPanel(null); setInlineFillSettingsKey((current) => current === key ? null : key) }}>{hoveredNeedsTotal && '共'} <b>{hoveredPresetScore ?? 0}</b> 分 <ChevronDown size={13} /></button> : <span className="question-score-summary is-direct" onFocusCapture={closeQuestionMenus}><InlineQuestionNumber value={hoveredPresetScore} label={`第${hoveredPreset.number}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, hoveredFill ? 'blank-score' : 'score', score, hoveredPreset.subIndex)} /></span>}
          {hoveredHasMore && inlineFillSettingsKey === `${hoveredPreset.number}:${hoveredPreset.subIndex ?? ''}` && <div className={`question-fill-settings-menu ${hoveredFill ? 'is-fill' : ''} ${block.questionGroupDraft?.type === 'comprehensive' && hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'multiple' ? 'is-multiple-choice' : ''}`} role="group" aria-label={hoveredFill ? '填空与分值设置' : '小题设置'} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
            {hoveredPreset.subIndex === undefined && (hoveredPresetItem?.subquestionCount ?? 0) > 0 && Array.from({ length: hoveredPresetItem?.subquestionCount ?? 0 }, (_, index) => <label key={index}>小题（{index + 1}）<InlineQuestionNumber value={hoveredPresetItem?.subquestionScores?.[index] ?? 0} label={`第${hoveredPreset.number}题第${index + 1}小题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, 'score', score, index)} /></label>)}
            {!structureLocked && block.questionGroupDraft?.type === 'comprehensive' && hoveredPreset.subIndex !== undefined && <label>题型<select aria-label={`第${hoveredPreset.number}题第${hoveredPreset.subIndex + 1}小题题型`} value={hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] ?? 'solution'} onChange={(event) => onQuestionAction(hoveredPreset.number, `subquestion-type:${event.currentTarget.value}`, undefined, hoveredPreset.subIndex)}><option value="single">单选题</option><option value="multiple">多选题</option><option value="judge">判断题</option><option value="fill">填空题</option><option value="solution">解答题</option></select></label>}
            {!structureLocked && block.questionGroupDraft?.type === 'comprehensive' && hoveredPreset.subIndex !== undefined && (hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'single' || hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'multiple') && <label><InlineQuestionNumber value={hoveredPresetItem?.subquestionOptionCounts?.[hoveredPreset.subIndex] ?? hoveredPresetItem?.optionCount ?? 4} label={`第${hoveredPreset.number}题第${hoveredPreset.subIndex + 1}小题选项数`} unit="个选项" min={MIN_CHOICE_OPTIONS} max={MAX_CHOICE_OPTIONS} step={1} alwaysShowStepper onCommit={(count) => onQuestionAction(hoveredPreset.number, 'option-count', count, hoveredPreset.subIndex)} /></label>}
            {structureLocked && hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'multiple' && <label>分值 <InlineQuestionNumber value={hoveredPresetScore} label={`第${hoveredPreset.number}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, 'score', score, hoveredPreset.subIndex)} /></label>}
            {(block.objectiveMode === 'multiple' || hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'multiple') && <label>少选得 <InlineQuestionNumber value={hoveredPreset.subIndex === undefined ? hoveredPresetItem?.partialScore ?? 0 : hoveredPresetItem?.subquestionPartialScores?.[hoveredPreset.subIndex] ?? hoveredPresetItem?.partialScore ?? 0} label={`第${hoveredPreset.number}题少选得分`} unit="分" min={0} max={hoveredPresetScore} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, 'partial-score', score, hoveredPreset.subIndex)} /></label>}
            {hoveredFill && <><label>空数 <InlineQuestionNumber value={hoveredBlankCount} label={`第${hoveredPreset.number}题空数`} unit="个空" min={1} max={20} step={1} alwaysShowStepper onCommit={(count) => onQuestionAction(hoveredPreset.number, 'blank-count', count, hoveredPreset.subIndex)} /></label>{hoveredBlankCount === 1 ? <label>分值 <InlineQuestionNumber value={hoveredBlankScores?.[0] ?? hoveredPresetScore} label={`第${hoveredPreset.number}题分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, 'blank-score', score, hoveredPreset.subIndex)} /></label> : <><label className="question-hover-uniform-score">统一每空 <InlineQuestionNumber value={hoveredPerBlankScore} label={`第${hoveredPreset.number}题统一每空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, 'blank-score', score, hoveredPreset.subIndex)} /></label><div className="question-blank-score-list">{Array.from({ length: hoveredBlankCount }, (_, blankIndex) => <div className="question-blank-score-row" key={blankIndex}><span>空{circledNumbers[blankIndex] ?? blankIndex + 1}</span><InlineQuestionNumber value={hoveredBlankScores?.[blankIndex] ?? (hoveredPresetScore ?? 0) / hoveredBlankCount} label={`第${hoveredPreset.number}题第${blankIndex + 1}空分值`} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction(hoveredPreset.number, hoveredPreset.subIndex === undefined ? 'slot-score' : `comprehensive-blank-score:${blankIndex}`, score, hoveredPreset.subIndex === undefined ? blankIndex : hoveredPreset.subIndex)} /><button type="button" className="question-blank-delete" title={`删除空${blankIndex + 1}`} aria-label={`删除第${hoveredPreset.number}题第${blankIndex + 1}空`} onClick={() => onQuestionAction(hoveredPreset.number, `delete-blank:${blankIndex}`, undefined, hoveredPreset.subIndex)}><Trash2 size={14} /></button></div>)}</div></>}</>}
            <button type="button" className="question-fill-settings-confirm" onClick={() => setInlineFillSettingsKey(null)}>确定</button>
          </div>}
        </span>
        <>
          {!structureLocked && <button type="button" disabled={(hoveredPresetItem?.subquestionCount ?? 0) >= 20} title={(hoveredPresetItem?.subquestionCount ?? 0) >= 20 ? '最多 20 个小题' : (hoveredPresetItem?.subquestionCount ?? 0) > 0 ? '新增小题' : '拆分小题'} aria-label={(hoveredPresetItem?.subquestionCount ?? 0) > 0 ? '新增小题' : '拆分小题'} onClick={() => splitQuestion(hoveredPreset.number)}><Network size={16} /></button>}
          {!structureLocked && hoveredFill && (hoveredPreset.subIndex !== undefined || !(hoveredPresetItem?.subquestionCount)) && <button type="button" title="插入一个空" aria-label="插入一个空" disabled={hoveredBlankCount >= 20} onClick={() => { closeQuestionMenus(); setHoveredQuestion({ number: hoveredPreset.number, subIndex: hoveredPreset.subIndex ?? null }); setHoveredPreset(null); setInlineFillSettingsKey(`${hoveredPreset.number}:${hoveredPreset.subIndex ?? ''}`); onQuestionAction(hoveredPreset.number, 'add-blank', hoveredPreset.subIndex) }}><svg width="22" height="20" viewBox="0 0 22 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M2 12v4h12v-4M16 3v8M12 7h8" /></svg></button>}
          {!structureLocked && <button type="button" title="插入题目" aria-label="插入题目" onClick={() => { closeQuestionMenus(); onQuestionAction(hoveredPreset.number, 'insert-after') }}><Plus size={16} /></button>}
          {hasAnswerSettings && <button type="button" title="作答设置" aria-label="作答设置" onClick={(event) => {
            if (isFillAnswerBlock || hoveredPreset.subIndex !== undefined && hoveredPresetItem?.subquestionTypes?.[hoveredPreset.subIndex] === 'fill') {
              setHoveredQuestion({ number: hoveredPreset.number, subIndex: hoveredPreset.subIndex ?? null })
              setHoveredPreset(null)
              closeQuestionMenus()
              setInlineAnswerMenu(hoveredPreset.number)
            } else openQuestionSettings(hoveredPreset.number, 'answer', event.currentTarget)
          }}><Pencil size={16} /></button>}
          {hoveredFill && hoveredBlankCount > 1 && <button type="button" title="空序号设置" aria-label="空序号设置" onClick={() => { setHoveredPreset(null); setHoveredQuestion({ number: hoveredPreset.number, subIndex: hoveredPreset.subIndex ?? null }); openInlineNumberSettings(hoveredPreset.number, hoveredPreset.subIndex) }}><ListOrdered size={16} /></button>}
          {!structureLocked && <button type="button" className="danger" disabled={cannotDeleteHoveredSubquestion} title={cannotDeleteHoveredSubquestion ? '综合题至少保留两道小题' : hoveredPreset.subIndex === undefined ? '删除题目' : '删除小题'} aria-label={hoveredPreset.subIndex === undefined ? '删除题目' : '删除小题'} onClick={() => onQuestionAction(hoveredPreset.number, hoveredPreset.subIndex === undefined ? 'delete' : 'delete-subquestion', undefined, hoveredPreset.subIndex)}><Trash2 size={15} /></button>}
        </>
        <button type="button" title="关闭操作" aria-label="关闭操作" onClick={() => setHoveredPreset(null)}>×</button>
      </div>}
      {!embeddedPart && <span className="block-drag-handle" aria-label={`自由拖动${block.title}`} role="button" tabIndex={0} onPointerDown={beginMove}><GripVertical size={13} /></span>}
      {selected && (block.kind === 'essay' ? essayEditing : solutionClickSelection ? solutionTyping : hoveringAnswerArea && structureTarget === null) && (block.kind !== 'objective' || block.mergedParts?.length) && (
        <div className="block-floating-tools" onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setHoveringAnswerArea(true)} onClick={(event) => event.stopPropagation()}>
          {block.kind !== 'objective' && onToggleContent && <>
            <button type="button" onClick={() => onUpdateBlock?.({ fontSize: block.fontSize === 'small' ? 'medium' : block.fontSize === 'medium' ? 'large' : 'small' })}>字号：{block.fontSize === 'large' ? '大' : block.fontSize === 'small' ? '小' : '中'}</button>
            <button type="button" onClick={() => onUpdateBlock?.({ lineSpacing: block.lineSpacing === 'compact' ? 'normal' : block.lineSpacing === 'normal' ? 'loose' : 'compact' })}>行距：{block.lineSpacing === 'loose' ? '宽' : block.lineSpacing === 'compact' ? '窄' : '标准'}</button>
            <button type="button" aria-pressed={block.textBold} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!formatAnswerText('bold')) onUpdateBlock?.({ textBold: !block.textBold }) }} title="粗体"><Bold size={12} /></button>
            <button type="button" aria-pressed={block.textItalic} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!formatAnswerText('italic')) onUpdateBlock?.({ textItalic: !block.textItalic }) }} title="斜体"><Italic size={12} /></button>
            <button type="button" aria-pressed={block.textUnderline} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!formatAnswerText('underline')) onUpdateBlock?.({ textUnderline: !block.textUnderline }) }} title="下划线"><Underline size={12} /></button>
            <button type="button" aria-label="插入图片" onClick={() => onToggleContent('image')} title="图片"><Image size={13} /></button>
            <button type="button" aria-label="插入表格" onClick={() => onToggleContent('table')} title="表格"><Table2 size={13} /></button>
            <button type="button" aria-label="插入公式" aria-pressed={block.contentElements?.includes('formula')} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!insertAnswerText('√（　）')) onToggleContent('formula') }} title="公式"><Sigma size={13} /></button>
            <button type="button" aria-label="插入符号" onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!insertAnswerText('Ω、√、∠')) insertContent('symbol') }} title="符号"><Omega size={13} /></button>
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => alignAnswerText('left')} title="左对齐"><AlignLeft size={12} /></button>
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => alignAnswerText('center')} title="居中"><AlignCenter size={12} /></button>
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => alignAnswerText('right')} title="右对齐"><AlignRight size={12} /></button>
          </>}
        </div>
      )}
      {!embeddedPart && (onInsertAfter || onUpdateBlock || mergeToolbarOwner) && (!multiSelected || mergeToolbarOwner) && (
        <div className={`block-module-tools${multiSelected ? ' multi-merge-tools' : ''}`} style={structureTarget !== null ? { display: 'none' } : undefined} onClick={(event) => event.stopPropagation()}>
          {(selected || mergeToolbarOwner) && <button type="button" aria-disabled={!canMergeSelected} aria-label="合并题组" data-tooltip={mergeTooltip} onClick={() => { if (canMergeSelected) onMergeSelected?.() }}><Combine size={16} /></button>}
          {!multiSelected && <>{block.mergedParts?.length && onSplitMerged ? <button type="button" aria-label="分割题组" data-tooltip="分割题组" onClick={(event) => { event.stopPropagation(); onSplitMerged() }}><Scissors size={16} /></button> : null}
          {hasAnswerSettings && <button type="button" aria-label="批量作答设置" data-tooltip="批量作答设置" aria-expanded={settingsPanel === 'answer'} onClick={() => { setActiveSlotKey(null); setSettingsQuestion(null); openAnswerSettings() }}><SlidersHorizontal size={16} /></button>}
          {onInsertAfter && <button type="button" aria-label="插入内容" data-tooltip="插入内容" aria-expanded={settingsPanel === 'insert'} onClick={() => setSettingsPanel('insert')}><Plus size={16} /></button>}
          {onUpdateBlock && isQuestionBlockKind(block.kind) && !block.mixedGroup && <button type="button" className="bonus-group-action" aria-pressed={block.questionGroupType === 'bonus'} aria-label={block.questionGroupType === 'bonus' ? '取消附加题' : '设为附加题'} data-tooltip={block.questionGroupType === 'bonus' ? '取消附加题' : '设为附加题'} onClick={() => {
            const groupType = block.questionGroupType === 'bonus' ? 'normal' : 'bonus'
            onUpdateBlock({ questionGroupType: groupType, questionGroupDraft: block.questionGroupDraft ? { ...block.questionGroupDraft, groupType } : undefined })
          }}><span className="bonus-group-icon" aria-hidden="true">附</span></button>}
          {onUpdateBlock && <>
            {!structureLocked && onDeleteBlock && <button type="button" className="danger" aria-label="删除题组" data-tooltip="删除题组（可撤销）" onClick={onDeleteBlock}><Trash2 size={16} /></button>}
          </>}
          </>}
        </div>
      )}
      {settingsPanel === 'answer' && hasAnswerSettings ? <div className={`block-settings-popover answer-settings-popover${settingsQuestion === null ? ' block-module-popover' : ''}${settingsQuestion !== null && (isSubjectiveAnswerBlock || block.kind === 'essay') ? ' question-answer-popover' : ''}`} style={settingsQuestion !== null && (isSubjectiveAnswerBlock || block.kind === 'essay') ? questionAnswerPosition : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        {settingsQuestion !== null && (isSubjectiveAnswerBlock || block.kind === 'essay') ? null : <div className="block-settings-title"><strong>{settingsQuestion === null ? '批量作答设置' : `第${settingsQuestion}题作答设置`}</strong><button type="button" onClick={() => setSettingsPanel(null)}>完成</button></div>}
        {settingsQuestion !== null && isFillAnswerBlock ? <>
          {(block.answerSlotNumbers?.[questionNumbers(block.range).indexOf(settingsQuestion)]?.length ? block.answerSlotNumbers[questionNumbers(block.range).indexOf(settingsQuestion)] : Array.from({ length: Math.max(1, block.answerSlotCounts?.[questionNumbers(block.range).indexOf(settingsQuestion)] ?? 1) }, (_, index) => index + 1)).map((slot, index) => {
            const slotKey = `${settingsQuestion}.${slot}`
            return <div className="block-settings-row" key={slotKey}>
              <span>第{index + 1}空</span>
              <MetisSelect size="small" aria-label={`第${settingsQuestion}题第${index + 1}空作答样式`} value={block.answerSlotSettings?.[slotKey]?.style ?? effectiveSubjectiveStyle} options={[
                { value: 'lines', label: '作答线' }, { value: 'bracket', label: '括号' }, { value: 'squares', label: '方格' },
                { value: 'composition', label: '作文格' }, { value: 'tian', label: '田字格' }, { value: 'mi', label: '米字格' }, { value: 'four-line', label: '四线三格' },
              ]} onChange={(value) => updateSlotSetting(slotKey, { style: value as FillSlotStyle })} />
            </div>
          })}
        </> : settingsQuestion !== null && block.kind === 'essay' ? <>
          <div className="question-answer-controls">
            <span>作答样式</span>
            <select className="answer-style-select" aria-label={`第${settingsQuestion}题作答样式`} value={block.responseStyle === 'grid' ? 'grid' : block.responseStyle === 'lines' ? 'lines' : 'blank'} onChange={(event) => {
              const responseStyle = event.currentTarget.value as AnswerBlock['responseStyle']
              const wordCount = block.wordCount ?? 600
              onUpdateBlock?.({ responseStyle, ...(responseStyle === 'grid' ? { wordCount, height: compositionBlockHeight(compositionRowsForWords(wordCount), 72) } : {}) })
            }}><option value="blank">空白</option><option value="lines">作答线</option><option value="grid">作文格</option></select>
            {block.responseStyle === 'lines' && <MetisInputNumber size="small" min={1} max={40} value={block.lineCount ?? 10} addonAfter="行" aria-label={`第${settingsQuestion}题作答线行数`} onChange={(value) => {
              const lineCount = Math.max(1, Math.round(selectNumber(value, block.lineCount ?? 10)))
              onUpdateBlock?.({ lineCount, height: essayLinesBlockHeight(lineCount) })
            }} />}
            {block.responseStyle === 'grid' && <select className="word-count-native-select" value={block.wordCount ?? 600} aria-label={`第${settingsQuestion}题作文字数`} onChange={(event) => { const wordCount = selectNumber(event.currentTarget.value, block.wordCount ?? 600); onUpdateBlock?.({ wordCount, height: compositionBlockHeight(compositionRowsForWords(wordCount), 72) }) }}>{[200, 400, 600, 800, 1000, 1200].map((value) => <option key={value} value={value}>{value} 字</option>)}</select>}
          </div>
          <div className="question-answer-actions"><button type="button" className="question-answer-popover-confirm" onClick={() => setSettingsPanel(null)}>确定</button></div>
        </> : settingsQuestion !== null && isSubjectiveAnswerBlock ? <>
          <div className="question-answer-controls">
            <span>作答样式</span>
            <select className="answer-style-select" aria-label={`第${settingsQuestion}题作答样式`} value={block.questionResponseStyles?.[String(settingsQuestion)] ?? (effectiveSubjectiveStyle === 'blank' ? 'blank' : effectiveSubjectiveStyle === 'grid' ? 'grid' : 'lines')} onChange={(event) => {
              const style = event.currentTarget.value as 'blank' | 'lines' | 'grid'
              const questionResponseStyles = Object.fromEntries(questionNumbers(block.range).map((number) => [String(number), block.questionResponseStyles?.[String(number)] ?? (effectiveSubjectiveStyle === 'grid' ? 'grid' : effectiveSubjectiveStyle === 'blank' ? 'blank' : 'lines')]))
              questionResponseStyles[String(settingsQuestion)] = style
              onUpdateBlock?.({
                answerAreaOverride: true,
                responseStyle: 'lines',
                questionResponseStyles,
                ...(hasOnlyGeneratedAnswerContent(block.answerRichText) ? { answerRichText: undefined } : {}),
              })
            }}><option value="blank">空白</option><option value="lines">作答线</option><option value="grid">作文格</option></select>
            {(block.questionResponseStyles?.[String(settingsQuestion)] ?? effectiveSubjectiveStyle) === 'lines' && <MetisInputNumber size="small" min={1} max={40} value={block.questionLineCounts?.[String(settingsQuestion)] ?? block.lineCount ?? 4} addonAfter="行" aria-label={`第${settingsQuestion}题作答线行数`} onChange={(value) => onUpdateBlock?.({ questionLineCounts: { ...block.questionLineCounts, [String(settingsQuestion)]: Math.max(1, Math.round(selectNumber(value, block.lineCount ?? 4))) } })} />}
            {(block.questionResponseStyles?.[String(settingsQuestion)] ?? effectiveSubjectiveStyle) === 'grid' && <select className="word-count-native-select" value={block.wordCount ?? 400} aria-label={`第${settingsQuestion}题作文字数`} onChange={(event) => onUpdateBlock?.({ wordCount: selectNumber(event.currentTarget.value, block.wordCount ?? 400) })}>{[200, 400, 600, 800, 1000, 1200].map((value) => <option key={value} value={value}>{value} 字</option>)}</select>}
          </div>
          <div className="question-answer-actions"><button type="button" className="question-answer-popover-confirm" onClick={() => setSettingsPanel(null)}>确定</button></div>
        </> : block.kind === 'essay' ? <>
          <div className="block-settings-row">
            <span>全部空</span>
            <select className="answer-style-select" aria-label="作文题作答样式" value={block.responseStyle === 'grid' ? 'grid' : block.responseStyle === 'lines' ? 'lines' : 'blank'} onChange={(event) => {
              const responseStyle = event.currentTarget.value as AnswerBlock['responseStyle']
              if (responseStyle !== 'grid') {
                onUpdateBlock?.({ responseStyle })
                return
              }
              const wordCount = block.wordCount ?? 600
              onUpdateBlock?.({ responseStyle, wordCount, height: compositionBlockHeight(compositionRowsForWords(wordCount), 72) })
            }}><option value="blank">空白</option><option value="lines">作答线</option><option value="grid">作文格</option></select>
          </div>
          {block.responseStyle === 'grid' && <div className="block-settings-row">
            <span>字数</span>
            <select className="word-count-native-select" value={block.wordCount ?? 600} aria-label="作文字数" onChange={(event) => {
              const wordCount = selectNumber(event.target.value, block.wordCount ?? 600)
              onUpdateBlock?.({ wordCount, ...(block.responseStyle === 'grid' ? { height: compositionBlockHeight(compositionRowsForWords(wordCount), 72) } : {}) })
            }}>
              {[200, 400, 600, 800, 1000, 1200].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>}
        </> : <>
          <div className="block-settings-row">
            <span>作答样式</span>
            {isFillAnswerBlock ? <MetisSelect
            size="small"
            value={effectiveSubjectiveStyle}
            options={[
              { value: 'lines', label: '作答线' },
              { value: 'bracket', label: '括号' },
              { value: 'squares', label: '方格' },
              { value: 'composition', label: '作文格' },
              { value: 'tian', label: '田字格' },
              { value: 'mi', label: '米字格' },
              { value: 'four-line', label: '四线三格' },
            ]}
            onChange={(value) => onUpdateBlock?.({ answerAreaOverride: true, responseStyle: value as AnswerBlock['responseStyle'] })}
            /> : <select
              className="answer-style-select"
              aria-label="批量作答样式"
              value={effectiveSubjectiveStyle === 'blank' ? 'blank' : effectiveSubjectiveStyle === 'grid' ? 'grid' : 'lines'}
              onChange={(event) => {
                const responseStyle = event.currentTarget.value as AnswerBlock['responseStyle']
                if (responseStyle !== 'grid') {
                  const numbers = questionNumbers(block.range)
                  const linesPerQuestion = Math.max(1, Math.floor((block.height - 30 - Math.max(0, numbers.length - 1) * 6) / Math.max(1, numbers.length) / subjectiveLineHeight))
                  onUpdateBlock?.({
                    answerAreaOverride: true,
                    preserveAnswerAreaHeight: true,
                    responseStyle,
                    ...(responseStyle === 'lines' ? {
                      lineCount: linesPerQuestion,
                      ...(block.answerVariant === 'solution' && numbers.length ? { questionLineCounts: Object.fromEntries(numbers.map((number) => [String(number), linesPerQuestion])) } : {}),
                    } : {}),
                  })
                  return
                }
                const wordCount = block.wordCount ?? 400
                const questionCount = Math.max(1, questionNumbers(block.range).length)
                const reservedHeight = 68 + Math.max(0, questionCount - 1) * 14
                onUpdateBlock?.({ answerAreaOverride: true, responseStyle, wordCount, height: compositionBlockHeight(compositionRowsForWords(wordCount), reservedHeight) })
              }}
            ><option value="blank">空白</option><option value="lines">作答线</option><option value="grid">作文格</option></select>}
          </div>
          {effectiveSubjectiveStyle === 'lines' && <div className="block-settings-row">
            <span>作答线</span>
            <MetisInputNumber size="small" min={1} max={40} value={block.lineCount ?? 4} addonAfter="行" aria-label="作答线行数" onChange={(value) => {
              const lineCount = Math.max(1, Math.round(selectNumber(value, block.lineCount ?? 4)))
              const numbers = questionNumbers(block.range)
              const requiredHeight = 52 + Math.max(1, numbers.length) * (lineCount * subjectiveLineHeight + 18)
              onUpdateBlock?.({
                answerAreaOverride: true,
                preserveAnswerAreaHeight: false,
                lineCount,
                height: Math.max(block.height, requiredHeight),
                ...(block.answerVariant === 'solution' && numbers.length
                  ? { questionLineCounts: Object.fromEntries(numbers.map((number) => [String(number), lineCount])) }
                  : {}),
              })
            }} />
          </div>}
          {effectiveSubjectiveStyle === 'grid' && <div className="block-settings-row">
            <span>字数</span>
            <select
              className="word-count-native-select"
              value={block.wordCount ?? 400}
              aria-label="作文字数"
              onChange={(event) => {
                const wordCount = selectNumber(event.target.value, block.wordCount ?? 400)
                const questionCount = Math.max(1, questionNumbers(block.range).length)
                const reservedHeight = 68 + Math.max(0, questionCount - 1) * 14
                onUpdateBlock?.({ answerAreaOverride: true, wordCount, height: compositionBlockHeight(compositionRowsForWords(wordCount), reservedHeight) })
              }}
            >
              {[200, 400, 600, 800, 1000, 1200].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>}
          {block.answerAreaOverride && <button type="button" className="follow-card-action" onClick={() => onUpdateBlock?.({ answerAreaOverride: false })}>恢复跟随整卡</button>}
        </>}
      </div> : null}
      {settingsPanel === 'subquestion' && canEditSlotNumbers ? <div className={`block-settings-popover ${activeNumberInput !== null ? 'has-slot-keyboard' : ''}`} onClick={(event) => event.stopPropagation()}>
        <div className="block-settings-title"><strong>题号设置</strong></div>
        <div className="slot-number-section standalone">
          {questionNumbers(block.range).map((number, questionIndex) => settingsQuestion !== null && number !== settingsQuestion ? null : <div className={`slot-number-editor ${slotNumberErrors[questionIndex] ? 'has-error' : ''}`} key={number}>
            <label className="slot-number-config-row">
              <span>{number}题</span>
              <MetisInput size="small" value={slotNumberDrafts[questionIndex] ?? ''} placeholder="如 （1）,（2） 或 自定义" aria-label={`${number}题小题序号`} onFocus={(event) => { setActiveNumberInput(questionIndex); rememberSlotSelection(questionIndex, event.currentTarget) }} onBlur={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onSelect={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onPointerUp={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onClick={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onKeyUp={(event) => rememberSlotSelection(questionIndex, event.currentTarget)} onChange={(event) => { rememberSlotSelection(questionIndex, event.currentTarget); setSlotNumberErrors((errors) => errors.map((error, index) => index === questionIndex ? '' : error)); setSlotNumberDrafts((drafts) => drafts.map((draft, index) => index === questionIndex ? event.target.value : draft)) }} onKeyDown={(event) => { if (event.key === 'Enter') commitSlotNumbers() }} />
            </label>
            {slotNumberErrors[questionIndex] ? <span className="slot-number-error" role="alert">{slotNumberErrors[questionIndex]}</span> : null}
            {activeNumberInput === questionIndex ? <div className="slot-number-keyboard" role="group" aria-label={`${number}题序号键盘`}>
              {slotKeyboardRows.map((row) => <div className="slot-keyboard-row" key={row.label}>
                <span>{row.label}</span>
                <div>{row.values.map((value) => <button type="button" key={value} onMouseDown={(event) => event.preventDefault()} onClick={() => insertSlotLabel(questionIndex, value)}>{value}</button>)}</div>
              </div>)}
            </div> : null}
          </div>)}
          <button type="button" className="primary" onClick={commitSlotNumbers}>完成</button>
        </div>
      </div> : null}
      {settingsPanel === 'insert' ? <div className="module-insert-menu block-module-popover" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => { onInsertAfter?.('section-title', undefined, 'before'); setSettingsPanel(null) }}>标题</button>
        <button type="button" onClick={() => { onInsertAfter?.('response-area', 'blank', 'after'); setSettingsPanel(null) }}>空白区</button>
        <button type="button" onClick={() => { onInsertAfter?.('forbidden', undefined, 'after'); setSettingsPanel(null) }}>禁答区</button>
      </div> : null}
      {!embeddedPart && block.kind !== 'forbidden' && !isPlainBlankRegion && <span className="answer-block-heading">
        {block.questionGroupType === 'bonus' && <small className="bonus-group-label">附加题</small>}
        {editingTitle && onTitleCommit ? (
          <input
            className="block-title-input"
            autoFocus
            maxLength={32}
            value={titleDraft}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={commitTitle}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') {
                cancelling.current = true
                setTitleDraft(moduleTitle)
                event.currentTarget.blur()
              }
            }}
            aria-label="编辑模块标题"
          />
        ) : onTitleCommit && !locked ? (
          <button
            type="button"
            className="block-title-edit"
            title="点击编辑名称；按住 Ctrl 或 Command 点击可多选题组"
            onClick={(event) => {
              event.stopPropagation()
              if (event.metaKey || event.ctrlKey || event.shiftKey) { onSelect(true); return }
              cancelling.current = false
              setEditingTitle(true)
            }}
          >
            <strong>{moduleTitle}</strong><Pencil size={10} />
          </button>
        ) : <strong>{moduleTitle}</strong>}
        {block.showQuestionCount && questionCount > 0 && <small>共 {questionCount} 题</small>}
        {block.showScore && block.score !== undefined && <small>共 {block.score} 分</small>}
        {locked && <span><LockKeyhole size={11} /> 已锁定</span>}
      </span>}

      {block.contentText && !['notice', 'forbidden'].includes(block.kind) && <p className={`block-custom-text text-${block.fontSize ?? 'medium'} spacing-${block.lineSpacing ?? 'normal'}`} style={{ fontWeight: block.textBold ? 700 : undefined, fontStyle: block.textItalic ? 'italic' : undefined, textDecoration: block.textUnderline ? 'underline' : undefined, textAlign: block.textAlign ?? 'left' }}>{block.textScript === 'sub' ? <sub>{block.contentText}</sub> : block.textScript === 'super' ? <sup>{block.contentText}</sup> : block.contentText}</p>}
      {questionAnswer && isQuestionBlockKind(block.kind) && (
        <div className="question-stem-preview"><b>原卷题目</b><span>{questionContext || block.title}{block.range ? ` · ${block.range}` : ''}</span></div>
      )}
      <RichElements elements={block.contentElements} />
      <ScoreBox block={block} enabled={subjectiveManualGrading && hasAnswerSettings && !isFillAnswerBlock && (manualScoreStyle !== 'handwrite' || effectiveSubjectiveStyle === 'blank')} style={manualScoreStyle} allowHalfScore={allowHalfScore} />
      {!mergedQuestionParts && block.kind === 'objective' && <ObjectiveGrid block={block} subject={subject} sortMode={objectiveSortMode} merged={objectiveMerge} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(block, number, value) : undefined} />}
      {mergedQuestionParts && <div className="merged-subjective-parts">
        {mergedQuestionParts.map((part) => {
          const partStyle = part.answerAreaOverride ? (part.responseStyle ?? 'lines') : inheritedSubjectiveStyle
          const activePart = Boolean(block.mixedGroup && !locked && activeMixedPartSelection?.id === part.id)
          const editingPart = activePart || Boolean(block.mixedGroup && !locked && hoveredMixedPartId === part.id)
          return <section key={part.id} className={`merged-subjective-part${block.mixedGroup && !locked ? ' mixed-part-edit-target' : ''}${activePart ? ' mixed-part-selected' : ''}`} data-part-id={part.id} onMouseEnter={block.mixedGroup && !locked ? () => setHoveredMixedPartId(part.id) : undefined} onMouseLeave={block.mixedGroup && !locked ? () => setHoveredMixedPartId((current) => current === part.id ? null : current) : undefined} onPointerDown={block.mixedGroup ? (event) => event.stopPropagation() : undefined} onClick={block.mixedGroup && !locked ? (event) => { event.stopPropagation(); if (!activePart) onQuestionAction?.(questionNumbers(part.range)[0], `mixed-part-select:${part.id}`) } : undefined}>
            {block.mixedGroup && !locked && <span className="mixed-part-edit-hint" aria-hidden="true">{part.title} · 点击编辑</span>}
            {editingPart && <AnswerBlockView block={part} subject={subject} layout={{ x: 0, y: 0, width: 100 }} selected={activePart} locked={locked} onSelect={() => onQuestionAction?.(questionNumbers(part.range)[0], `mixed-part-select:${part.id}`)} questionSelection={activePart ? activeMixedPartSelection : undefined} selectedQuestionNumbers={activePart ? activeMixedSelectedQuestionNumbers : []} batchSelectionMode={batchSelectionMode} onQuestionAction={(number, action, value, subIndex) => onQuestionAction?.(number, `mixed-part-action:${part.id}:${action}`, value, subIndex)} onUpdateBlock={(patch) => { const parts = mergedQuestionParts.map((source) => source.id === part.id ? { ...source, ...patch } : source); onUpdateBlock?.({ mergedParts: parts, height: block.height + ((patch.height ?? part.height) - part.height), score: parts.reduce((sum, source) => sum + (source.score ?? 0), 0) }) }} onToggleContent={(element) => { const patch: Partial<AnswerBlock> = element === 'image' || element === 'table' ? { floatingObjects: [...(part.floatingObjects ?? []), element === 'table' ? { id: `table-${Date.now()}`, kind: 'table', x: 28, y: 42, width: 44, height: 92, rows: 3, columns: 4, squareCells: false, cells: Array(12).fill('') } : { id: `image-${Date.now()}`, kind: 'image', x: 32, y: 42, width: 36, height: 88 }] } : { contentElements: (part.contentElements ?? []).includes(element) ? (part.contentElements ?? []).filter((item) => item !== element) : [...(part.contentElements ?? []), element] }; const parts = mergedQuestionParts.map((source) => source.id === part.id ? { ...source, ...patch } : source); onUpdateBlock?.({ mergedParts: parts }) }} onUndo={onUndo} onRedo={onRedo} questionAnswer={questionAnswer} objectiveSortMode={objectiveSortMode} objectiveMerge={objectiveMerge} subjectiveAnswerStyle={subjectiveAnswerStyle} subjectiveLineHeight={subjectiveLineHeight} showHeaderDivider={showHeaderDivider} subjectiveManualGrading={subjectiveManualGrading} manualScoreStyle={manualScoreStyle} fillBlankManualGrading={fillBlankManualGrading} allowHalfScore={allowHalfScore} embeddedPart />}
            {!editingPart && <>
            {part.kind === 'objective' && <ObjectiveGrid block={part} subject={subject} sortMode={objectiveSortMode} merged={objectiveMerge} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(part, number, value) : undefined} />}
            {part.kind === 'mixed' && <div className="mixed-area"><ObjectiveGrid block={part} subject={subject} compact sortMode={objectiveSortMode} merged={objectiveMerge} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(part, number, value) : undefined} /><ShortAnswerContent block={{ ...part, responseStyle: partStyle }} subject={subject} inlineSlashScoreStyle={subjectiveManualGrading && (part.answerVariant === 'fill' || part.questionGroupDraft?.type === 'comprehensive') && manualScoreStyle !== 'handwrite' ? manualScoreStyle : undefined} fillBlankManualGrading={fillBlankManualGrading} allowHalfScore={allowHalfScore} fillModule={partStyle === 'lines'} lineHeight={subjectiveLineHeight} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(part, number, value) : undefined} /></div>}
            {part.kind === 'short-answer' && <ShortAnswerContent block={{ ...part, responseStyle: partStyle }} subject={subject} inlineSlashScoreStyle={subjectiveManualGrading && (part.answerVariant === 'fill' || part.questionGroupDraft?.type === 'comprehensive') && manualScoreStyle !== 'handwrite' ? manualScoreStyle : undefined} fillBlankManualGrading={fillBlankManualGrading} allowHalfScore={allowHalfScore} fillModule={partStyle === 'lines'} lineHeight={subjectiveLineHeight} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(part, number, value) : undefined} />}
            {part.kind === 'essay' && <div className="essay-area merged-essay-area" data-question-row={questionNumbers(part.range)[0]}>
              {questionNumbers(part.range).map((number, index) => <div key={number} className="subjective-question-label" data-question-row={number}>
                <b data-question-number={number}><QuestionPrefix value={part.questionPrefixes?.[String(number)]} number={number} numberText={`${number}.`} onCommit={onUpdateBlock && !locked ? (questionNumber, value) => updateQuestionPrefix(part, questionNumber, value) : undefined} /></b><QuestionScore block={part} scoreKey={String(number)} />
                {Array.from({ length: part.answerSlotCounts?.[index] ?? 0 }, (_, subIndex) => <span key={subIndex} data-question-number={number} data-subquestion-index={subIndex}>（{subIndex + 1}）<QuestionScore block={part} scoreKey={`${number}.${subIndex + 1}`} /></span>)}
              </div>)}
              {part.responseStyle === 'grid'
                ? <GridPaper rows={compositionRowsForWords(part.wordCount ?? 600)} cells={part.wordCount ?? 600} />
                : part.responseStyle === 'lines' ? <RuledLines dashed={part.lineStyle === 'dashed'} count={part.lineCount ?? 10} /> : <div className="blank-response-area" />}
            </div>}
            {part.kind === 'drawing' && <div className="drawing-area">作图区</div>}
            {part.kind === 'table' && <RichElements elements={['table']} />}
            </>}
          </section>
        })}
      </div>}
      {!mergedQuestionParts && block.kind === 'short-answer' && <ShortAnswerContent block={{ ...block, responseStyle: effectiveSubjectiveStyle }} subject={subject} fillModule={effectiveSubjectiveStyle === 'lines'} lineHeight={subjectiveLineHeight} activeSlotKey={activeSlotKey} onSlotClick={isFillAnswerBlock ? openSlotSettings : undefined} onSlotSettingChange={isFillAnswerBlock ? updateSlotSetting : undefined} showInlineHandwriteScore={subjectiveManualGrading && manualScoreStyle === 'handwrite' && (isFillAnswerBlock || effectiveSubjectiveStyle === 'lines')} inlineSlashScoreStyle={(isFillAnswerBlock || block.questionGroupDraft?.type === 'comprehensive') && subjectiveManualGrading && manualScoreStyle !== 'handwrite' ? manualScoreStyle : undefined} fillBlankManualGrading={fillBlankManualGrading} allowHalfScore={allowHalfScore} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(block, number, value) : undefined} />}
      {!mergedQuestionParts && block.kind === 'mixed' && (
        <div className="mixed-area">
          {(() => {
            const numbers = questionNumbers(block.range)
            const splitAt = Math.max(1, Math.ceil(numbers.length / 2))
            const objectiveRange = formatQuestionRange(numbers.slice(0, splitAt))
            const subjectiveRange = formatQuestionRange(numbers.slice(splitAt))
            return (
              <>
                <section><b>客观小题 {objectiveRange}</b><ObjectiveGrid block={{ ...block, range: objectiveRange }} subject={subject} compact sortMode={objectiveSortMode} merged={objectiveMerge} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(block, number, value) : undefined} /></section>
                <section><b>主观小题 {subjectiveRange || objectiveRange}</b><ShortAnswerContent block={{ ...block, range: subjectiveRange || objectiveRange, responseStyle: subjectiveAnswerStyle, lineCount: Math.min(4, block.lineCount ?? 4) }} subject={subject} fillModule={subjectiveAnswerStyle === 'lines'} lineHeight={subjectiveLineHeight} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(block, number, value) : undefined} /></section>
              </>
            )
          })()}
        </div>
      )}
      {!mergedQuestionParts && block.kind === 'essay' && (
        <div className={`essay-area ${block.writingLayout === 'separate' ? 'essay-separated' : ''}`} data-question-row={questionNumbers(block.range)[0]} onDoubleClick={!locked ? (event) => {
          event.stopPropagation()
          onSelect(false)
          setEssayEditing(true)
          requestAnimationFrame(() => {
            const editor = answerEditorRef.current
            if (!editor) return
            editor.focus()
            const range = document.createRange()
            range.selectNodeContents(editor)
            range.collapse(false)
            const selection = window.getSelection()
            selection?.removeAllRanges()
            selection?.addRange(range)
          })
        } : undefined}>
          {questionNumbers(block.range).map((number, index) => <div key={number} className="subjective-question-label" data-question-row={number}>
            <b data-question-number={number}><QuestionPrefix value={block.questionPrefixes?.[String(number)]} number={number} numberText={`${number}.`} onCommit={onUpdateBlock && !locked ? (questionNumber, value) => updateQuestionPrefix(block, questionNumber, value) : undefined} /></b><QuestionScore block={block} scoreKey={String(number)} />
            {Array.from({ length: block.answerSlotCounts?.[index] ?? 0 }, (_, subIndex) => <span key={subIndex} data-question-number={number} data-subquestion-index={subIndex}>（{subIndex + 1}）<QuestionScore block={block} scoreKey={`${number}.${subIndex + 1}`} /></span>)}
          </div>)}
          {block.hint && <p className={`text-${block.fontSize ?? 'medium'} spacing-${block.lineSpacing ?? 'normal'}`} style={{ fontWeight: block.textBold ? 700 : undefined, fontStyle: block.textItalic ? 'italic' : undefined, textDecoration: block.textUnderline ? 'underline' : undefined, textAlign: block.textAlign ?? 'left' }}>{block.hint}</p>}
          {!!block.leadingBlankLines && <div className="essay-leading-space" style={{ height: `${block.leadingBlankLines * 14}px` }} aria-label={`作文前空 ${block.leadingBlankLines} 行`} />}
          {block.responseStyle !== 'grid' && block.responseStyle !== 'lines' ? <div className="blank-response-area" /> : block.responseStyle === 'grid' ? <GridPaper rows={compositionRowsForWords(block.wordCount ?? 600)} cells={block.wordCount ?? 600} /> : block.writingLayout === 'separate' ? (
            <div className="essay-choice-areas">
              <section><b>选项 A 作答区</b><RuledLines dashed={block.lineStyle === 'dashed'} count={Math.max(4, Math.floor((block.lineCount ?? 12) / 2))} /></section>
              <section><b>选项 B 作答区</b><RuledLines dashed={block.lineStyle === 'dashed'} count={Math.max(4, Math.floor((block.lineCount ?? 12) / 2))} /></section>
            </div>
          ) : <RuledLines dashed={block.lineStyle === 'dashed'} count={block.lineCount ?? 10} />}
        </div>
      )}
      {block.kind === 'essay' && <div ref={answerEditorRef} className={`answer-rich-editor essay-rich-editor${essayEditing ? ' is-editing' : ' is-readonly'}`} contentEditable={essayEditing && !locked} suppressContentEditableWarning aria-label="作文题作答区文字" onBlur={() => { if (essayEditing) { commitAnswerRichText(); setEssayEditing(false) } }} onKeyUp={rememberAnswerSelection} onMouseUp={rememberAnswerSelection} dangerouslySetInnerHTML={{ __html: block.answerRichText ?? '' }} />}
      {block.kind === 'essay' && selected && !locked && (onResizeCommit || onUpdateBlock) && <button type="button" className="essay-height-resize-handle" aria-label="拖动调整作文题高度" title="上下拖动调整作文题高度" onPointerDown={beginEssayHeightResize} onClick={(event) => event.stopPropagation()} />}
      {block.kind === 'forbidden' && <div className={`forbidden-area align-${block.textAlign ?? 'center'}`}>
        <div
          className="forbidden-text-box"
          style={{
            width: `${forbiddenBoxSize.width}%`,
            minHeight: `${forbiddenBoxSize.height}px`,
            justifySelf: block.textAlign === 'left' ? 'start' : block.textAlign === 'right' ? 'end' : 'center',
          }}
        >
        {editingForbiddenText ? (
          <MetisInput
            className="forbidden-text-input"
            autoFocus
            maxLength={40}
            value={forbiddenTextDraft}
            aria-label="编辑禁答区文字"
            style={{ textAlign: block.textAlign ?? 'center' }}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setForbiddenTextDraft(event.target.value)}
            onBlur={commitForbiddenText}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') {
                cancelling.current = true
                setForbiddenTextDraft(block.contentText || '请勿在此区域作答')
                event.currentTarget.blur()
              }
            }}
          />
        ) : (
          <button
            type="button"
            className={`forbidden-text-edit text-${block.fontSize ?? 'medium'} spacing-${block.lineSpacing ?? 'normal'}`}
            style={{
              fontWeight: block.textBold ? 700 : undefined,
              fontStyle: block.textItalic ? 'italic' : undefined,
              textDecoration: block.textUnderline ? 'underline' : undefined,
              textAlign: block.textAlign ?? 'center',
            }}
            aria-label="修改禁答区文字"
            onClick={(event) => {
              event.stopPropagation()
              cancelling.current = false
              setEditingForbiddenText(true)
            }}
          >
            <span>{block.contentText || '请勿在此区域作答'}</span>
            {selected && !locked && <Pencil size={10} />}
          </button>
        )}
          {selected && !locked && <button type="button" className="forbidden-text-resize-handle" aria-label="调整禁答区文本框宽度和高度" onPointerDown={beginForbiddenTextResize} onClick={(event) => event.stopPropagation()} />}
        </div>
      </div>}
      {block.kind === 'drawing' && <div className="drawing-area"><span>作图区</span><i /><i /></div>}
      {block.kind === 'table' && (
        <div className="table-area">{Array.from({ length: 8 }, (_, index) => <span key={index} />)}</div>
      )}
      {block.kind === 'notice' && <div className="notice-area">{block.contentText || '请在指定区域内作答，超出边框的答案无效。'}</div>}
      {block.kind === 'response-area' && (isPlainBlankRegion
        ? <div className="blank-response-area" aria-label="空白区域" />
        : <ShortAnswerContent block={{ ...block, responseStyle: effectiveSubjectiveStyle }} subject={subject} fillModule={effectiveSubjectiveStyle === 'lines'} lineHeight={subjectiveLineHeight} onPrefixChange={onUpdateBlock && !locked ? (number, value) => updateQuestionPrefix(block, number, value) : undefined} />)}
      {(selected || block.answerRichText || effectiveSubjectiveStyle === 'blank') && (effectiveSubjectiveStyle === 'lines' || effectiveSubjectiveStyle === 'blank') && !isFillAnswerBlock && (block.kind === 'short-answer' || block.kind === 'response-area') && <div ref={selected || effectiveSubjectiveStyle === 'blank' ? answerEditorRef : undefined} className={`answer-rich-editor style-${effectiveSubjectiveStyle} ${selected || effectiveSubjectiveStyle === 'blank' ? 'is-editing' : 'is-readonly'}`} style={{ textAlign: block.textAlign ?? 'left' }} contentEditable={(selected || effectiveSubjectiveStyle === 'blank') && !locked && (!solutionClickSelection || solutionTyping)} onDoubleClickCapture={hasEditableBlankStructure && !locked && onUpdateBlock ? (event) => {
        const label = (event.target as HTMLElement).closest<HTMLElement>('b[data-question-number]:not([data-subquestion-index])')
        const root = blockRef.current
        if (!label || !root) return
        event.preventDefault()
        event.stopPropagation()
        const number = Number(label.dataset.questionNumber)
        const bounds = label.getBoundingClientRect()
        const rootBounds = root.getBoundingClientRect()
        const scale = rootBounds.width / root.offsetWidth || 1
        setEditingBlankPrefix({ number, top: (bounds.top - rootBounds.top) / scale, left: (bounds.left - rootBounds.left) / scale, value: block.questionPrefixes?.[String(number)] ?? '' })
      } : undefined} onDoubleClick={solutionClickSelection && !locked ? (event) => {
        event.preventDefault()
        event.stopPropagation()
        const editor = event.currentTarget
        const target = event.target as HTMLElement
        const clientX = event.clientX
        const clientY = event.clientY
        setSolutionTyping(true)
        setHoveredQuestion(null)
        setHoveredPreset(null)
        requestAnimationFrame(() => {
          editor.focus()
          const row = target.closest<HTMLElement>('[data-answer-preset]')
          const range = document.createRange()
          if (row) {
            range.selectNodeContents(row)
            range.collapse(false)
          } else {
            const caretDocument = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }
            const caret = caretDocument.caretRangeFromPoint?.(clientX, clientY)
            if (caret && editor.contains(caret.startContainer) && !(caret.startContainer.parentElement?.closest('[contenteditable="false"]'))) {
              range.setStart(caret.startContainer, caret.startOffset)
              range.collapse(true)
            } else {
              range.selectNodeContents(editor)
              range.collapse(false)
            }
          }
          const selection = window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(range)
          answerSelectionRef.current = range.cloneRange()
        })
      } : undefined} suppressContentEditableWarning aria-label={effectiveSubjectiveStyle === 'blank' ? '在空白作答区任意位置输入内容' : '在作答线上输入内容'} onPointerDown={selected || effectiveSubjectiveStyle === 'blank' ? (event) => { rememberHoveredLastBlank(event.target as HTMLElement); if ((event.target as HTMLElement).closest('.answer-preset-fill-blanks')) { const blank = (event.target as HTMLElement).closest<HTMLElement>('.answer-preset-blank'); if (blank && (event.target as HTMLElement).closest('.answer-preset-blank-handle')) beginComprehensiveBlankResize(event, blank); else { event.preventDefault(); if (blank && !locked) selectComprehensiveBlank(blank) }; return }; if (!selected) onSelect(false) } : undefined} onClick={(!solutionClickSelection || solutionTyping) && (selected || effectiveSubjectiveStyle === 'blank') ? placeBlankCaretAtPointer : undefined} onMouseMove={selected || effectiveSubjectiveStyle === 'blank' ? hoverAnswerPreset : undefined} onMouseOver={selected || effectiveSubjectiveStyle === 'blank' ? (event) => rememberHoveredLastBlank(event.target as HTMLElement) : undefined} onMouseLeave={() => { hoveredLastBlankRef.current = null; setHoveringAnswerArea(false) }} onMouseUp={selected || effectiveSubjectiveStyle === 'blank' ? finishAnswerSelection : undefined} onKeyDownCapture={selected || effectiveSubjectiveStyle === 'blank' ? deleteSelectedBlank : undefined} onKeyUp={selected || effectiveSubjectiveStyle === 'blank' ? rememberAnswerSelection : undefined} onBlurCapture={commitInlinePresetScore} onInput={selected || effectiveSubjectiveStyle === 'blank' ? (event) => {
        selectedBlankRef.current = null
        rememberAnswerSelection()
        // Keep the browser-owned DOM and selection untouched while typing.
        // Persisting on every keystroke causes React to replace innerHTML and
        // moves the caret back to the beginning of the answer area.
      } : undefined} onBlur={selected || effectiveSubjectiveStyle === 'blank' ? () => { selectedBlankRef.current = null; commitAnswerRichText(); setSolutionTyping(false) } : undefined} dangerouslySetInnerHTML={{ __html: gradedBlankAnswerHtml }} />}
      {editingBlankPrefix && <span className="question-prefix-overlay" style={{ top: editingBlankPrefix.top, left: editingBlankPrefix.left }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}><input autoFocus aria-label={`第${editingBlankPrefix.number}题题号前文字`} value={editingBlankPrefix.value} style={{ width: `${Math.max(40, Math.min(240, (editingBlankPrefix.value.length + 2) * 9))}px` }} onChange={(event) => setEditingBlankPrefix((current) => current ? { ...current, value: event.target.value } : null)} onBlur={() => { updateQuestionPrefix(block, editingBlankPrefix.number, editingBlankPrefix.value.trim()); setEditingBlankPrefix(null) }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} /><b>{editingBlankPrefix.number}.</b></span>}
      {activeComprehensiveBlank && !locked && block.questionGroupDraft?.type === 'comprehensive' && <div className="comprehensive-blank-editor" style={{ top: activeComprehensiveBlank.top, left: activeComprehensiveBlank.left }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <span>第{activeComprehensiveBlank.number}题（{activeComprehensiveBlank.subIndex + 1}）第{activeComprehensiveBlank.blankIndex + 1}空</span>
        <InlineQuestionNumber value={block.questionGroupDraft.items.find((item) => item.number === activeComprehensiveBlank.number)?.subquestionBlankScores?.[activeComprehensiveBlank.subIndex]?.[activeComprehensiveBlank.blankIndex] ?? 0} label="该空分值" unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(score) => onQuestionAction?.(activeComprehensiveBlank.number, `comprehensive-blank-score:${activeComprehensiveBlank.blankIndex}`, score, activeComprehensiveBlank.subIndex)} />
        <button type="button" aria-label="关闭逐空设置" onClick={() => setActiveComprehensiveBlank(null)}>×</button>
      </div>}
      {!!block.floatingObjects?.length && <FloatingContentObjects objects={block.floatingObjects} selectedId={selectedFloatingId} locked={locked} onSelect={setSelectedFloatingId} onChange={(floatingObjects) => onUpdateBlock?.({ floatingObjects })} />}
    </div>
    </QuestionScoreEditContext.Provider>
  )
}

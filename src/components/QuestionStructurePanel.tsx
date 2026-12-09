import { useStructureLock } from '../features/answer-sheet/structureLock'
import { InlineQuestionNumber } from './InlineQuestionNumber'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MetisButton, MetisCheckbox } from '@yuanfudao/metis-web-component'
import { ListChecks, Pencil, Plus, Trash2, X } from 'lucide-react'
import { MAX_CHOICE_OPTIONS, MIN_CHOICE_OPTIONS, type QuestionBatchPatch, type GroupQuestionSelection, type QuestionItemPatch } from '../features/answer-sheet/directQuestionEdit'
import type { QuestionGroupDraft, QuestionGroupType } from '../features/answer-sheet/types'

export interface QuestionStructurePanelProps {
  draft: QuestionGroupDraft
  focusedQuestion?: GroupQuestionSelection
  onSetSelectedScores?: (selection: GroupQuestionSelection[], score: number) => void
  onSetSelectedOptionCounts?: (selection: GroupQuestionSelection[], optionCount: number) => void
  onSetBlankScore?: (number: number, blankIndex: number, score: number, subIndex?: number) => void
  onApplyBatch: (patch: QuestionBatchPatch) => void
  onUpdateGroupQuestion: (target: GroupQuestionSelection, patch: QuestionItemPatch) => void
  onAddGroupSubparts: (numbers: number[], count: number) => boolean
  onDeleteGroupQuestionSelection: (selection: GroupQuestionSelection[]) => boolean
  onAddGroupQuestion?: () => boolean
  onResizeGroup: (count: number) => boolean
  onLocateQuestion?: (number: number) => void
  hideHeading?: boolean
  workspaceSelection?: GroupQuestionSelection[]
  onWorkspaceSelectionChange?: (selection: GroupQuestionSelection[]) => void
  onBatchModeChange?: (active: boolean) => void
  maxQuestionCount?: number
  subject: string
  onUpdateSubquestionType: (selection: readonly GroupQuestionSelection[], type: PartType) => void
}

const partTypeLabels = { single: '单选题', multiple: '多选题', judge: '判断题', fill: '填空题', solution: '解答题', essay: '作文题' }
type PartType = Exclude<QuestionGroupType, 'comprehensive'>

function PartTypeSelect({ label, placeholder, value, allowEssay, onChange }: {
  label: string
  placeholder: string
  value?: PartType
  allowEssay: boolean
  onChange: (type: PartType) => void
}) {
  const options = (Object.keys(partTypeLabels) as PartType[]).filter((type) => type !== 'essay' || allowEssay)
  return <select className="group-part-type" aria-label={label} value={value ?? ''} onChange={(event) => {
    const next = event.currentTarget.value
    const selected = options.find((type) => type === next)
    if (selected) onChange(selected)
  }}>
    <option value="" disabled>{placeholder}</option>
    {options.map((type) => <option key={type} value={type}>{partTypeLabels[type]}</option>)}
  </select>
}

const isChoice = (type: string) => type === 'single' || type === 'multiple'

function sharedValue(values: number[]) {
  return values.length && values.every((value) => value === values[0]) ? values[0] : undefined
}

function QuestionBatchSettings({ draft, onApplyBatch }: Pick<QuestionStructurePanelProps, 'draft' | 'onApplyBatch'>) {
  const structureLocked = useStructureLock()
  const [changes, setChanges] = useState<QuestionBatchPatch>({})
  const original: QuestionBatchPatch = {
    score: sharedValue(draft.items.map((item) => item.score)),
    optionCount: sharedValue(draft.items.flatMap((item) => item.subquestionCount
      ? Array.from({ length: item.subquestionCount }, (_, index) => item.subquestionOptionCounts?.[index] ?? item.optionCount)
      : [item.optionCount])),
    blankCount: sharedValue(draft.items.flatMap((item) => item.subquestionCount
      ? Array.from({ length: item.subquestionCount }, (_, index) => item.subquestionBlankCounts?.[index] ?? 1)
      : [item.blankCount])),
    blankScore: sharedValue(draft.items.flatMap((item) => item.subquestionCount
      ? Array.from({ length: item.subquestionCount }, (_, index) => {
        const count = item.subquestionBlankCounts?.[index] ?? 1
        const score = item.subquestionScores?.[index] ?? item.score / item.subquestionCount
        return item.subquestionBlankScores?.[index] ?? Array(count).fill(Number((score / count).toFixed(2)))
      }).flat()
      : item.blankScores ?? Array(item.blankCount).fill(Number((item.score / Math.max(1, item.blankCount)).toFixed(2))))),
    partialScore: sharedValue(draft.items.flatMap((item) => item.subquestionCount
      ? Array.from({ length: item.subquestionCount }, (_, index) => item.subquestionPartialScores?.[index] ?? item.partialScore ?? 0)
      : [item.partialScore ?? 0])),
  }
  const updateField = (field: keyof QuestionBatchPatch, value: number) => {
    setChanges((current) => {
      const next = { ...current }
      if (value === original[field]) delete next[field]
      else next[field] = value
      return next
    })
  }
  const fieldValue = (field: keyof QuestionBatchPatch) => changes[field] ?? original[field]
  const isDirty = Object.keys(changes).length > 0

  const apply = () => {
    onApplyBatch(changes)
    setChanges({})
  }

  return <section className="question-structure-section" aria-label="题组批量设置">
    <div className="question-structure-section-head">
      <strong>题组批量设置</strong>
      <small>仅当前题组</small>
    </div>
    <div className="question-batch-inline-rows">
      {([
        { field: 'score', label: '每题分值', unit: '分', min: 0, max: 300, step: 0.5 } as const,
        ...(!structureLocked && isChoice(draft.type) ? [{ field: 'optionCount', label: '每题选项数', unit: '个选项', min: MIN_CHOICE_OPTIONS, max: MAX_CHOICE_OPTIONS, step: 1 } as const] : []),
        ...(draft.type === 'multiple' ? [{ field: 'partialScore', label: '少选得分', unit: '分', min: 0, max: 300, step: 0.5 } as const] : []),
        ...(draft.type === 'fill' ? [
          { field: 'blankCount', label: '每题空数', unit: '个空', min: 1, max: 12, step: 1 } as const,
          { field: 'blankScore', label: '每空分值', unit: '分', min: 0, max: 300, step: 0.5 } as const,
        ] : []),
      ] as const).map(({ field, ...input }) => <div className="question-batch-inline-row" key={field}>
        <span>{input.label}</span>
        <InlineQuestionNumber {...input} value={fieldValue(field)} onCommit={(value) => updateField(field, value)} />
      </div>)}
    </div>
    <div className="question-structure-actions">
      <MetisButton type="primary" size="s" disabled={!isDirty} onClick={apply}>应用到本组</MetisButton>
    </div>
  </section>
}

function QuestionGroupSelectionSettings({ draft, focusedQuestion, onUpdateGroupQuestion, onAddGroupSubparts, onDeleteGroupQuestionSelection, onAddGroupQuestion, onLocateQuestion, subject, onUpdateSubquestionType, onApplyBatch, hideHeading, workspaceSelection, onWorkspaceSelectionChange, onSetSelectedScores, onSetSelectedOptionCounts, onSetBlankScore, onBatchModeChange }: QuestionStructurePanelProps) {
  const structureLocked = useStructureLock()
  const [scoreValue, setScoreValue] = useState('')
  const [optionValue, setOptionValue] = useState('')
  const footerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!focusedQuestion) return
    const selector = `[data-question-number="${focusedQuestion.number}"][data-subquestion-index="${focusedQuestion.subIndex ?? 'whole'}"]`
    listRef.current?.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [focusedQuestion?.number, focusedQuestion?.subIndex])
  const scrollToNewQuestion = useRef(false)
  useLayoutEffect(() => {
    if (!scrollToNewQuestion.current) return
    scrollToNewQuestion.current = false
    footerRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [draft.questionCount])

  const [localBatchMode, setLocalBatchMode] = useState(false)
  const workspaceBatchMode = workspaceSelection !== undefined
  const batchMode = workspaceBatchMode || localBatchMode
  const [localSelection, setLocalSelection] = useState<GroupQuestionSelection[]>([])
  const selected = workspaceSelection ?? localSelection
  const setSelected = onWorkspaceSelectionChange ?? setLocalSelection
  const [pending, setPending] = useState<'delete'>()
  const [rowToDelete, setRowToDelete] = useState<GroupQuestionSelection>()
  const [addQuantity, setAddQuantity] = useState('')
  const targets = selected.filter(({ number, subIndex }) => draft.items.some((item) => item.number === number && (subIndex === undefined || subIndex < item.subquestionCount)))
  const canEditOptions = !structureLocked && isChoice(draft.type)
  const canSetBatchType = !structureLocked && draft.type === 'comprehensive' && targets.some(({ number, subIndex }) =>
    subIndex !== undefined || draft.items.some((item) => item.number === number && item.subquestionCount > 0))
  const count = targets.length
  const commonSelectedScore = sharedValue(targets.map(({ number, subIndex }) => {
    const item = draft.items.find((entry) => entry.number === number)
    return subIndex === undefined ? item?.score ?? 0 : item?.subquestionScores?.[subIndex] ?? 0
  }))
  const commonSelectedOptionCount = canEditOptions ? sharedValue(targets.map(({ number, subIndex }) => {
    const item = draft.items.find((entry) => entry.number === number)
    return subIndex === undefined ? item?.optionCount ?? 4 : item?.subquestionOptionCounts?.[subIndex] ?? item?.optionCount ?? 4
  })) : undefined
  const parentNumbers = [...new Set(targets.map((target) => target.number))]
  const batchItems = draft.items.filter((item) => parentNumbers.includes(item.number))
  const addLimit = Math.min(20, ...batchItems.map((item) => 20 - item.subquestionCount))
  const selectableItems = draft.items
  const allSelected = count > 0 && targets.filter((target) => target.subIndex === undefined).length === selectableItems.length
  const deletion = rowToDelete ? [rowToDelete] : targets
  const parentCount = deletion.filter((target) => target.subIndex === undefined).length
  const childCount = deletion.length - parentCount
  const selectedLabel = [parentCount > 0 ? `${parentCount} 道题` : '', childCount > 0 ? `${childCount} 个小题` : ''].filter(Boolean).join('和')
  const isSelected = ({ number, subIndex }: GroupQuestionSelection) => targets.some((target) => target.number === number && target.subIndex === subIndex)
  const close = () => { setPending(undefined); setRowToDelete(undefined) }

  useEffect(() => {
    if (!batchMode || !targets.length || structureLocked) return
    const deleteSelectedQuestions = (event: KeyboardEvent) => {
      if (!['Delete', 'Backspace'].includes(event.key) || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const active = document.activeElement as HTMLElement | null
      if (active?.isContentEditable || active?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      event.preventDefault()
      if (onDeleteGroupQuestionSelection(targets)) {
        setSelected([])
        close()
      }
    }
    document.addEventListener('keydown', deleteSelectedQuestions)
    return () => document.removeEventListener('keydown', deleteSelectedQuestions)
  }, [batchMode, targets, structureLocked, onDeleteGroupQuestionSelection, setSelected])

  const toggle = (target: GroupQuestionSelection, checked: boolean) => {
    close()
    const remaining = selected.filter((entry) => entry.number !== target.number || (
        target.subIndex !== undefined && entry.subIndex !== undefined && entry.subIndex !== target.subIndex
      ))
    setSelected(checked ? [...remaining, target] : remaining)
  }

  const toggleBatchMode = () => {
    close()
    setSelected([])
    setScoreValue('')
    setOptionValue('')
    setAddQuantity('')
    if (onBatchModeChange) {
      onBatchModeChange(!batchMode)
      setLocalBatchMode(false)
    } else setLocalBatchMode((active) => workspaceBatchMode ? false : !active)
  }

  const commitSelectedScore = (input: string) => {
    const score = Number(input)
    if (!count || !input || !Number.isFinite(score) || score < 0 || score > 300) return
    if (onSetSelectedScores) onSetSelectedScores(targets, score)
    else targets.forEach((target) => onUpdateGroupQuestion(target, { score }))
    setScoreValue('')
  }

  const commitSelectedOptionCount = (input: string) => {
    const optionCount = Number(input)
    if (!canEditOptions || !count || !Number.isInteger(optionCount) || optionCount < MIN_CHOICE_OPTIONS || optionCount > MAX_CHOICE_OPTIONS) return
    if (onSetSelectedOptionCounts) onSetSelectedOptionCounts(targets, optionCount)
    else targets.forEach((target) => onUpdateGroupQuestion(target, { optionCount }))
    setOptionValue('')
  }

  const commitAddQuantity = (input: string) => {
    const quantity = Number(input)
    if (!count || !input || !Number.isInteger(quantity) || quantity < 1 || quantity > addLimit) return
    if (onAddGroupSubparts(parentNumbers, quantity)) setAddQuantity('')
  }

  const renderDeleteForm = () => <div className="solution-selection-confirm">
      <span role="status">{rowToDelete ? (rowToDelete.subIndex === undefined ? `删除第 ${rowToDelete.number} 题？` : `删除第 ${rowToDelete.number} 题（${rowToDelete.subIndex + 1}）？`) : `删除所选 ${selectedLabel}？`}</span>
      <div>
        <MetisButton type="borderless" size="s" onClick={close}>取消</MetisButton>
        <MetisButton type="primary" size="s" disabled={!deletion.length} onClick={() => {
          if (onDeleteGroupQuestionSelection(deletion)) {
            setSelected([])
            close()
          }
        }}>确认删除</MetisButton>
      </div>
    </div>

  return <section className={`solution-batch ${batchMode ? 'is-batch-mode' : 'is-reading-mode'}`} aria-label="题目列表">
    {batchMode ? <div className={`solution-batch-select-all ${canSetBatchType ? 'has-batch-type' : ''}`}>
      {workspaceBatchMode && <strong className="canvas-batch-count">已选 {count} 题</strong>}
      <MetisCheckbox checked={allSelected} disabled={!selectableItems.length} indeterminate={count > 0 && !allSelected} onChange={(event) => {
        close()
        setSelected(event.target.checked ? selectableItems.map((item) => ({ number: item.number })) : [])
      }}>{workspaceBatchMode ? '全选本组' : '全选'}</MetisCheckbox>
      <div className="solution-selection-tools" aria-label="所选题目操作">
        <label className={`solution-inline-score ${count ? '' : 'is-disabled'}`}>每题 <input type="number" min={0} max={300} step={0.5} disabled={!count} value={scoreValue} placeholder={commonSelectedScore === undefined ? 'N' : String(commonSelectedScore)} aria-label="所选题目每题分值" title="输入分值，按回车或点击空白处应用" onChange={(event) => setScoreValue(event.currentTarget.value)} onBlur={(event) => commitSelectedScore(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } else if (event.key === 'Escape') { event.currentTarget.value = ''; setScoreValue(''); event.currentTarget.blur() } }} /> 分</label>
        {canEditOptions && <label className={`solution-inline-score ${count ? '' : 'is-disabled'}`}>每题 <input type="number" min={MIN_CHOICE_OPTIONS} max={MAX_CHOICE_OPTIONS} step={1} disabled={!count} value={optionValue} placeholder={commonSelectedOptionCount === undefined ? 'N' : String(commonSelectedOptionCount)} aria-label="所选题目每题选项数" title="输入选项数，按回车或点击空白处应用" onChange={(event) => setOptionValue(event.currentTarget.value)} onBlur={(event) => commitSelectedOptionCount(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } else if (event.key === 'Escape') { event.currentTarget.value = ''; setOptionValue(''); event.currentTarget.blur() } }} /> 个选项</label>}
        {!structureLocked && <label className={`solution-inline-score solution-inline-subparts ${count && addLimit >= 1 ? '' : 'is-disabled'}`}>每题 <input type="number" min={1} max={addLimit} step={1} disabled={!count || addLimit < 1} value={addQuantity} placeholder="N" aria-label="所选题目每题增加的小题数量" title="输入数量，按回车或点击空白处添加" onChange={(event) => setAddQuantity(event.currentTarget.value)} onBlur={(event) => commitAddQuantity(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } else if (event.key === 'Escape') { event.currentTarget.value = ''; setAddQuantity(''); event.currentTarget.blur() } }} /> 个小题</label>}
        {canSetBatchType && <PartTypeSelect label="设置所选小题的题型" placeholder="设置题型" allowEssay={subject === '语文'} onChange={(type) => {
          close()
          onUpdateSubquestionType(targets, type)
        }} />}
        {!structureLocked && <button type="button" className="solution-selection-delete" disabled={count === 0} onClick={() => { setRowToDelete(undefined); setPending('delete') }}><Trash2 size={13} /> 删除</button>}
      </div>
      <button type="button" className="solution-batch-toggle" onClick={toggleBatchMode}>完成</button>
    </div> : !hideHeading && <div className="solution-batch-entry">
      <button type="button" className="solution-batch-toggle" onClick={toggleBatchMode}><ListChecks size={14} /> 批量操作</button>
      <span className="solution-batch-edit-hint"><Pencil size={11} aria-hidden="true" /> 点击紫色数字可修改</span>
    </div>}
    {pending === 'delete' && !rowToDelete && renderDeleteForm()}
    <div className="solution-batch-list" ref={listRef}>
      {draft.items.map((item) => <div key={item.number}>
        {[undefined, ...Array.from({ length: item.subquestionCount }, (_, index) => index)].map((subIndex) => {
          const target = { number: item.number, subIndex }
          const label = subIndex === undefined ? `第 ${item.number} 题` : `第 ${item.number} 题（${subIndex + 1}）`
          const score = subIndex === undefined ? item.score : item.subquestionScores?.[subIndex] ?? item.score / item.subquestionCount
          const hasChildren = subIndex === undefined && item.subquestionCount > 0
          const isChild = subIndex !== undefined
          const hasPartialScore = !hasChildren && draft.type === 'multiple'
          const options = (isChild ? item.subquestionOptionCounts?.[subIndex] : undefined) ?? item.optionCount
          const partialScore = (isChild ? item.subquestionPartialScores?.[subIndex] : undefined) ?? item.partialScore ?? 0
          const blanks = isChild ? item.subquestionBlankCounts?.[subIndex] ?? 1 : Math.max(1, item.blankCount)
          const blankScores = isChild ? item.subquestionBlankScores?.[subIndex] : item.blankScores
          const perBlank = blankScores?.length ? sharedValue(blankScores) : Number((score / blanks).toFixed(2))
          const partType = isChild ? item.subquestionTypes?.[subIndex] : undefined
          return <Fragment key={subIndex ?? 'parent'}><div data-question-number={item.number} data-subquestion-index={subIndex ?? 'whole'} className={`solution-batch-question ${subIndex === undefined ? '' : 'is-subpart'} ${isSelected(target) ? 'is-checked' : ''} ${focusedQuestion?.number === item.number && focusedQuestion.subIndex === subIndex ? 'is-focused' : ''}`}>
            {batchMode && <MetisCheckbox checked={isSelected(target)} aria-label={`选择${label}`}
              indeterminate={subIndex === undefined && targets.some((entry) => entry.number === item.number && entry.subIndex !== undefined)}
              onChange={(event) => toggle(target, event.target.checked)} />}
            {subIndex === undefined
              ? onLocateQuestion
                ? <button type="button" onClick={() => onLocateQuestion(item.number)} title="在卡面定位">{item.number}.</button>
                : <span className="group-question-number">{item.number}.</span>
              : <span>（{subIndex + 1}）</span>}
            <div className="solution-batch-row-content">
            <div className="solution-batch-question-meta">
              {!hasChildren && isChoice(draft.type) && <span className="group-question-detail">
                <InlineQuestionNumber label={`${label}选项数`} value={options} unit="个选项" min={MIN_CHOICE_OPTIONS} max={MAX_CHOICE_OPTIONS} step={1}
                  onCommit={(optionCount) => onUpdateGroupQuestion(target, { optionCount })} />，
              </span>}
              {hasPartialScore && <span className="group-question-partial">
                <span>少选得</span>
                <InlineQuestionNumber label={`${label}少选得分`} value={partialScore} unit="分" min={0} max={score} step={0.5}
                  onCommit={(value) => onUpdateGroupQuestion(target, { partialScore: value })} />，
              </span>}
              {!hasChildren && draft.type === 'fill' && <>
                <span className="group-question-detail">
                  <InlineQuestionNumber label={`${label}空数`} value={blanks} unit="个空" min={1} max={20} step={1}
                    onCommit={(blankCount) => onUpdateGroupQuestion(target, { blankCount })} />，
                </span>
                <span className="group-question-detail">
                  <InlineQuestionNumber label={`${label}每空分值`} value={perBlank} placeholder="每空分值不统一" unit="分/空" min={0} max={300} step={0.5}
                    onCommit={(blankScore) => onUpdateGroupQuestion(target, { blankScore })} />，
                </span>
              </>}
              {isChild && draft.type === 'comprehensive' && <span className="group-question-detail">
                {structureLocked ? partType && partTypeLabels[partType] : <PartTypeSelect label={`${label}题型`} placeholder="选择题型" value={partType} allowEssay={subject === '语文' || partType === 'essay'}
                  onChange={(type) => onUpdateSubquestionType([target], type)} />}，
              </span>}
              {isChild && draft.type === 'comprehensive' && (partType === 'single' || partType === 'multiple') && <span className="group-question-detail">
                <InlineQuestionNumber label={`${label}选项数`} value={options} unit="个选项" min={MIN_CHOICE_OPTIONS} max={MAX_CHOICE_OPTIONS} step={1}
                  onCommit={(optionCount) => onUpdateGroupQuestion(target, { optionCount })} />，
              </span>}
              {isChild && draft.type === 'comprehensive' && partType === 'fill' && <span className="group-question-detail">
                <InlineQuestionNumber label={`${label}空数`} value={blanks} unit="个空" min={1} max={20} step={1}
                  onCommit={(blankCount) => onUpdateGroupQuestion(target, { blankCount })} />，
              </span>}
              <span className="group-question-score">
                {subIndex === undefined && <span>共</span>}
                <InlineQuestionNumber label={`${label}分值`} value={score} unit="分" min={0} max={300} step={0.5}
                  onCommit={(value) => onUpdateGroupQuestion(target, { score: value })} />
              </span>
            </div>
            {onSetBlankScore && !hasChildren && blanks > 1 && (draft.type === 'fill' || partType === 'fill') && <div className="question-blank-score-list" role="group" aria-label={`${label}逐空分值`}>
              {Array.from({ length: blanks }, (_, blankIndex) => <label className="question-blank-score-row" key={blankIndex}>
                <span>空{blankIndex + 1}</span>
                <InlineQuestionNumber label={`${label}第${blankIndex + 1}空分值`} value={blankScores?.[blankIndex] ?? score / blanks} unit="分" min={0} max={300} step={0.5} alwaysShowStepper onCommit={(value) => onSetBlankScore(item.number, blankIndex, value, subIndex)} />
              </label>)}
            </div>}
            {!workspaceBatchMode && <div className="solution-row-actions">
              {!isChild && <button type="button" className="solution-row-add" aria-label={`为${label}添加小题`} title="添加小题"
                disabled={item.subquestionCount >= 20} onClick={() => {
                  if (onAddGroupSubparts([item.number], 1)) close()
                }}><Plus size={15} /></button>}
              <button type="button" className="solution-row-delete" aria-label={`删除${label}`} title={`删除${label}`} disabled={isChild && draft.type === 'comprehensive' && item.subquestionCount <= 2} onClick={() => {
                setRowToDelete(target)
                setPending('delete')
              }}><Trash2 size={14} /></button>
            </div>}
          </div>
          </div>
          {pending === 'delete' && rowToDelete?.number === item.number && rowToDelete.subIndex === subIndex && renderDeleteForm()}
          </Fragment>
        })}
      </div>)}
    </div>
    {onAddGroupQuestion && <div className="solution-batch-footer" ref={footerRef}>
      <MetisButton type="borderless" size="s" icon={<Plus size={14} />} onClick={() => {
        scrollToNewQuestion.current = onAddGroupQuestion()
      }}>新增一题</MetisButton>
    </div>}
    {batchMode && !workspaceBatchMode && (isChoice(draft.type) || draft.type === 'fill') && <details className="question-type-batch">
      <summary>批量设置{structureLocked ? '分值' : draft.type === 'fill' ? '空数与分值' : '选项'}</summary>
      <QuestionBatchSettings draft={draft} onApplyBatch={onApplyBatch} />
    </details>}
  </section>
}

export function QuestionStructurePanel(props: QuestionStructurePanelProps) {
  const { draft } = props
  const [pendingCount, setPendingCount] = useState<number>()
  const structureLocked = useStructureLock()

  return <div className="question-structure-panel config-questions-view solution-structure-panel">
    {!props.hideHeading && <header className="question-structure-heading">
      <div className="question-structure-heading-line">
        <strong title={draft.title}>{draft.title}</strong>
        <div className="question-structure-summary solution-structure-summary">
        共 {structureLocked ? `${draft.questionCount} 道题` : <InlineQuestionNumber label="本组题量" value={draft.questionCount} unit="道题" min={1} max={props.maxQuestionCount ?? 300} step={1} onCommit={(count) => {
          if (count < draft.questionCount) setPendingCount(count)
          else props.onResizeGroup(count)
        }} />}，共 {draft.totalScore} 分
        </div>
      </div>
      {pendingCount !== undefined && <div className="solution-selection-confirm">
        <span>题量改为 {pendingCount} 道，将删除本组最后 {draft.questionCount - pendingCount} 道题。</span>
        <div>
          <MetisButton type="borderless" size="s" onClick={() => setPendingCount(undefined)}>取消</MetisButton>
          <MetisButton type="primary" size="s" onClick={() => {
            if (props.onResizeGroup(pendingCount)) setPendingCount(undefined)
          }}>确认调整</MetisButton>
        </div>
      </div>}
    </header>}
    <QuestionGroupSelectionSettings {...props} />
  </div>
}

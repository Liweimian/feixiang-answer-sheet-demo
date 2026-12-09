import { createLibraryDraft } from '../features/answer-sheet/libraryDraft'
import { QuestionTypeLibrary } from '../components/QuestionTypeLibrary'
import { StructureLockContext, questionOptionsSignature, questionStructureSignature } from '../features/answer-sheet/structureLock'
import { refreshBlankAnswerHtml } from '../components/AnswerBlockView'
import { reflowEditedAnswerBlocks } from '../features/answer-sheet/pageLayout'
import { canEditQuestionGroup, editableQuestionGroup, appendSubquestion, appendQuestionOption, removeQuestionOption, appendQuestionBlank, applyQuestionBatch, updateQuestionItem, removeQuestionSubpart, removeQuestionItem, appendGroupQuestion, addGroupQuestionSubparts, deleteGroupQuestionSelection, setGroupSubquestionType, distributeHalfPointScore } from '../features/answer-sheet/directQuestionEdit'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MetisMessage } from '@yuanfudao/metis-web-component'
import { SourcePaperPreviewDialog } from '../components/SourcePaperPreviewDialog'
import { defaultAnswerSheetDocument } from '../data/answerSheetTemplates'
import { cloneHeaderLayout, instantiateHeaderTemplate } from '../data/headerTemplates'
import { rulePacks } from '../data/mockPaper'
import { autoFixBlocks, buildPreflightChecks } from '../features/answer-sheet/preflight'
import { downloadAnswerSheetPdf } from '../features/answer-sheet/downloadPdf'
import { downloadAnnotatedAnswerSheet } from '../features/answer-sheet/export'
import {
  consolidateBlocks,
  mergeModulesByCategory,
  mergeObjectiveModules,
  mergeSelectedBlocks,
  mergeWithNext,
  moveBlock as moveBlockOperation,
  renumberQuestionBlocks,
  reorderBlock,
  splitBlock,
  splitMergedBlock,
  splitMergedModulesByCategory,
  sourceParts,
} from '../features/answer-sheet/operations'
import type {
  AnswerBlock,
  AnswerBlockKind,
  AnswerSheetDocument,
  AnswerSheetSettings,
  ContentElement,
  DraftSnapshot,
  HeaderLayout,
  HeaderPreset,
  HeaderTemplateId,
  PublishedVersion,
  QuestionGroupDraft,
  QuestionGroupType,
} from '../features/answer-sheet/types'
import { isAnswerableBlock, isQuestionBlockKind } from '../features/answer-sheet/types'
import { answerSheetService } from '../services/answerSheetService'
import { EditorToolbar } from '../components/EditorToolbar'
import { PaperPage } from '../components/AnswerSheetCanvas'
import { EditorWorkbench } from '../components/EditorWorkbench'
import { ReviewAnnotations } from '../review/ReviewAnnotations'
import { ReviewSidebar, type ReviewSelection } from '../review/ReviewSidebar'
import { PreflightDialog } from '../components/PreflightDialog'
import { BatchQuestionGroupDialog } from '../components/BatchQuestionGroupDialog'
import { QuestionGroupDialog } from '../components/QuestionGroupDialog'
import { ObjectiveAnswerDialog, type AnswerDialogValue } from '../components/ObjectiveAnswerDialog'
import { OriginalPaperReference } from '../components/OriginalPaperReference'
import { formatQuestionRange, questionNumbers } from '../features/answer-sheet/range'
import { createEntityId } from '../features/answer-sheet/ids'

function cloneDefaultDocument(): AnswerSheetDocument {
  return {
    ...defaultAnswerSheetDocument,
    mode: 'smart',
    paper: {
      ...defaultAnswerSheetDocument.paper,
      sections: defaultAnswerSheetDocument.paper.sections.map((section) => ({ ...section })),
    },
    blocks: defaultAnswerSheetDocument.blocks.map((block) => ({ ...block, locked: false, answerSlotCounts: block.answerSlotCounts ? [...block.answerSlotCounts] : undefined, answerSlotNumbers: block.answerSlotNumbers?.map((numbers) => [...numbers]), answerSlotLabels: block.answerSlotLabels?.map((labels) => [...labels]), answerSlotNumberStyles: block.answerSlotNumberStyles ? [...block.answerSlotNumberStyles] : undefined, answerSlotSettings: block.answerSlotSettings ? structuredClone(block.answerSlotSettings) : undefined, questionScores: block.questionScores ? { ...block.questionScores } : undefined, contentElements: block.contentElements ? [...block.contentElements] : undefined, floatingObjects: block.floatingObjects ? structuredClone(block.floatingObjects) : undefined })),
    settings: {
      ...defaultAnswerSheetDocument.settings,
      identityFields: ['学号', '姓名', '班级'],
      candidateNumberType: '学号',
      candidateNumberLayouts: [],
    },
    header: instantiateHeaderTemplate('daily-quiz'),
  }
}

function normalizeHeaderIdentity(document: AnswerSheetDocument): AnswerSheetDocument {
  if (document.header.preset !== 'quiz') return document
  return {
    ...document,
    settings: {
      ...document.settings,
      identityFields: ['学号', '姓名', '班级'],
      candidateNumberType: '学号',
      candidateNumberLayouts: [],
    },
  }
}

function totalQuestionScore(blocks: AnswerBlock[]): number {
  return blocks.reduce((total, block) => total + (isQuestionBlockKind(block.kind) ? block.score ?? 0 : 0), 0)
}

function remapAnswerQuestionNumbers(html: string | undefined, numberMap: Map<number, number>) {
  if (!html || !numberMap.size || typeof globalThis.document === 'undefined') return html
  const template = globalThis.document.createElement('template')
  template.innerHTML = html
  let changed = false
  for (const element of template.content.querySelectorAll<HTMLElement>('[data-question-number], [data-score-number], [data-blank-key]')) {
    for (const attribute of ['data-question-number', 'data-score-number', 'data-blank-key']) {
      const oldValue = element.getAttribute(attribute)
      if (!oldValue) continue
      const [number, ...suffix] = oldValue.split('.')
      const nextNumber = numberMap.get(Number(number))
      if (nextNumber === undefined || nextNumber === Number(number)) continue
      element.setAttribute(attribute, [nextNumber, ...suffix].join('.'))
      if (attribute === 'data-question-number' && !element.hasAttribute('data-subquestion-index') && element.textContent?.trim() === `${number}.`) {
        element.textContent = `${nextNumber}.`
      }
      if (attribute === 'data-score-number') {
        const label = element.getAttribute('aria-label')
        if (label) element.setAttribute('aria-label', label.replace(`第${number}题`, `第${nextNumber}题`))
      }
      changed = true
    }
  }
  return changed ? template.innerHTML : html
}

function repairAnswerQuestionNumbers(block: AnswerBlock): AnswerBlock {
  if (!block.answerRichText) return block
  const template = globalThis.document.createElement('template')
  template.innerHTML = block.answerRichText
  const displayed = [...template.content.querySelectorAll<HTMLElement>('[data-question-number]:not([data-subquestion-index])')]
    .map((element) => Number(element.dataset.questionNumber))
    .filter((number) => Number.isInteger(number))
  const target = questionNumbers(block.range)
  if (displayed.length !== target.length) return block
  const answerRichText = remapAnswerQuestionNumbers(block.answerRichText, new Map(displayed.map((number, index) => [number, target[index]])))
  return answerRichText === block.answerRichText ? block : { ...block, answerRichText }
}

function normalizeMixedGroups(document: AnswerSheetDocument): AnswerSheetDocument {
  let changed = false
  const blocks = document.blocks.map((block) => {
    if (!block.mixedGroup || !block.mergedParts?.length) return block
    const parts = sourceParts(block).map(repairAnswerQuestionNumbers)
    const hasDuplicateParts = parts.length !== block.mergedParts.length
    const parentSharesPartId = parts.some((part) => part.id === block.id)
    const repairedAnswers = parts.some((part, index) => part !== block.mergedParts?.[index])
    if (!hasDuplicateParts && !parentSharesPartId && !repairedAnswers) return block
    changed = true
    const duplicateHeight = Math.max(0, block.mergedParts.reduce((sum, part) => sum + part.height, 0) - parts.reduce((sum, part) => sum + part.height, 0))
    return {
      ...block,
      id: parentSharesPartId ? createEntityId('mixed') : block.id,
      mergedParts: parts,
      range: formatQuestionRange(parts.flatMap((part) => questionNumbers(part.range))),
      score: Math.round(parts.reduce((sum, part) => sum + (part.score ?? 0), 0) * 100) / 100,
      height: Math.max(100, block.height - duplicateHeight),
    }
  })
  return changed ? { ...document, blocks, paper: { ...document.paper, score: totalQuestionScore(blocks) } } : document
}

function shiftQuestionNumbers(blocks: AnswerBlock[], after: number, amount = 1): AnswerBlock[] {
  const shiftKeys = <T,>(entries?: Record<string, T>) => entries && Object.fromEntries(Object.entries(entries).map(([key, value]) => {
    const [number, ...suffix] = key.split('.')
    const parsed = Number(number)
    return [Number.isInteger(parsed) && parsed > after ? [parsed + amount, ...suffix].join('.') : key, value]
  }))
  return blocks.map((block) => {
    if (!isQuestionBlockKind(block.kind)) return block
    const numbers = questionNumbers(block.range)
    if (!numbers.some((number) => number > after)) return block
    const draft = block.questionGroupDraft && structuredClone(block.questionGroupDraft)
    if (draft) {
      draft.items = draft.items.map((item) => ({ ...item, number: item.number > after ? item.number + amount : item.number }))
      draft.startNumber = draft.items[0]?.number ?? draft.startNumber
    }
    return {
      ...block,
      range: formatQuestionRange(numbers.map((number) => number > after ? number + amount : number)),
      questionGroupDraft: draft,
      questionScores: shiftKeys(block.questionScores),
      partialCreditScores: shiftKeys(block.partialCreditScores),
      objectiveAnswers: shiftKeys(block.objectiveAnswers),
      referenceAnswers: shiftKeys(block.referenceAnswers),
      questionLineCounts: shiftKeys(block.questionLineCounts),
      answerSlotSettings: shiftKeys(block.answerSlotSettings),
      questionPrefixes: shiftKeys(block.questionPrefixes),
      answerRichText: remapAnswerQuestionNumbers(block.answerRichText, new Map(numbers.filter((number) => number > after).map((number) => [number, number + amount]))),
      mergedParts: block.mergedParts ? shiftQuestionNumbers(block.mergedParts, after, amount) : undefined,
    }
  })
}

interface AnswerSheetStudioPageProps {
  initialDocument?: AnswerSheetDocument
  uploadedSourceFile?: File
  onAssociateSource?: (file: File) => void
  onBack?: () => void
  backLabel?: string
}

export function AnswerSheetStudioPage({ initialDocument, uploadedSourceFile, onAssociateSource, onBack, backLabel = '返回首页' }: AnswerSheetStudioPageProps) {
  const [document, setDocument] = useState<AnswerSheetDocument>(() => normalizeMixedGroups(normalizeHeaderIdentity(initialDocument ? structuredClone(initialDocument) : cloneDefaultDocument())))
  const documentRef = useRef(document)
  documentRef.current = document
  useEffect(() => {
    const repaired = normalizeMixedGroups(documentRef.current)
    if (repaired !== documentRef.current) {
      documentRef.current = repaired
      setDocument(repaired)
    }
  }, [document])
  const [history, setHistory] = useState<AnswerSheetDocument[]>([])
  const [future, setFuture] = useState<AnswerSheetDocument[]>([])
  const [questionGroupBatchResult, setQuestionGroupBatchResult] = useState<{ id: string; after: AnswerSheetDocument; removedCount?: number }>()
  const [deletedQuestion, setDeletedQuestion] = useState<{ id: string; number: number; after: AnswerSheetDocument }>()
  const [structure, setStructure] = useState<{ id: string; number?: number; subIndex?: number; expandDetails?: boolean }>()
  const [canvasQuestionSelection, setCanvasQuestionSelection] = useState<number[]>([])
  const [canvasBatchMode, setCanvasBatchMode] = useState(false)
  const [selectedBlockId, setSelectedBlockId] = useState('')
  const [activePage, setActivePage] = useState(1)
  const [draftVersion, setDraftVersion] = useState(1)
  const [published, setPublished] = useState<PublishedVersion>()
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState('刚刚')
  const [preflightOpen, setPreflightOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const studioRef = useRef<HTMLDivElement>(null)
  const [reviewMode, setReviewMode] = useState(() => new URLSearchParams(window.location.search).get('mode') === 'review')
  const [reviewSelection, setReviewSelection] = useState<ReviewSelection>()
  const [reviewSettingsOpen, setReviewSettingsOpen] = useState(false)
  const [reviewTargetFound, setReviewTargetFound] = useState(true)
  const downloadingRef = useRef(false)
  const [downloading, setDownloading] = useState(false)
  const [printDocument, setPrintDocument] = useState<AnswerSheetDocument>()
  const [questionGroupOpen, setQuestionGroupOpen] = useState(false)
  const [batchGroupOpen, setBatchGroupOpen] = useState(false)
  const [questionGroupType, setQuestionGroupType] = useState<QuestionGroupType>('single')
  const [objectiveAnswerOpen, setObjectiveAnswerOpen] = useState(false)
  const [originalPaperOpen, setOriginalPaperOpen] = useState(false)
  const [uploadedSourceOpen, setUploadedSourceOpen] = useState(false)
  const associateSourceInputRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<number>()

  useEffect(() => {
    const clearPrintSnapshot = () => setPrintDocument(undefined)
    window.addEventListener('afterprint', clearPrintSnapshot)
    return () => window.removeEventListener('afterprint', clearPrintSnapshot)
  }, [])

  const { paper, blocks, settings, mode, rulePackId, pageCount } = document
  const fromPaper = Boolean(settings.linkedPaperId)
  const rulePack = rulePacks.find((pack) => pack.id === rulePackId) ?? rulePacks[0]
  const checks = useMemo(
    () => buildPreflightChecks(paper, blocks, mode, rulePack, pageCount, settings, document.header),
    [blocks, document.header, mode, pageCount, paper, rulePack, settings],
  )

  const ensureNextDraft = () => {
    let version = draftVersion
    if (published && draftVersion <= published.version) {
      version = published.version + 1
      setDraftVersion(version)
      MetisMessage.info(`已创建 V${version} 草稿，V${published.version} 印刷版不受影响`)
    }
    return version
  }

  const scheduleSave = (snapshot: DraftSnapshot, version = draftVersion) => {
    setSaving(true)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(async () => {
      const result = await answerSheetService.saveDraft(snapshot, version)
      setSavedAt(result.savedAt)
      setSaving(false)
    }, 700)
  }

  const syncSelection = (snapshot: AnswerSheetDocument, preferredId = selectedBlockId) => {
    const nextPage = Math.min(Math.max(1, activePage), snapshot.pageCount)
    const preferred = snapshot.blocks.find((block) => block.id === preferredId)
    const fallback = snapshot.blocks.find((block) => block.page === nextPage) ?? snapshot.blocks[0]
    setActivePage(preferred?.page ?? nextPage)
    setSelectedBlockId(preferredId ? preferred?.id ?? fallback?.id ?? '' : '')
  }

  const commitDocument = (nextDocument: AnswerSheetDocument) => {
    if (fromPaper && questionStructureSignature(nextDocument) !== questionStructureSignature(documentRef.current)) {
      MetisMessage.info('试卷已确定题目及小题数量，不能新增或删除')
      return false
    }
    if (fromPaper && nextDocument.blocks !== documentRef.current.blocks && questionOptionsSignature(nextDocument) !== questionOptionsSignature(documentRef.current)) {
      MetisMessage.info('试卷已确定选项，答题卡可调整分值')
      return false
    }
    const version = ensureNextDraft()
    setHistory((items) => [...items.slice(-9), documentRef.current])
    setFuture([])
    documentRef.current = nextDocument
    setDocument(nextDocument)
    syncSelection(nextDocument)
    scheduleSave(nextDocument, version)
    return true
  }

  const commitBlocks = (nextBlocks: AnswerBlock[]) => {
    commitDocument({ ...document, blocks: nextBlocks })
  }

  const moveBlock = (id: string, direction: -1 | 1) => {
    const next = moveBlockOperation(blocks, id, direction)
    if (next === blocks) return
    commitBlocks(next)
  }

  const dragBlock = (dragId: string, targetId: string) => {
    const next = reorderBlock(blocks, dragId, targetId)
    if (next === blocks) return
    commitBlocks(next)
    const moved = next.find((block) => block.id === dragId)
    if (moved) {
      setSelectedBlockId(dragId)
      setActivePage(moved.page)
    }
  }

  const renumberBlocks = (start: number) => {
    const next = renumberQuestionBlocks(blocks, start)
    if (next === blocks) {
      MetisMessage.info('请先为题目区域设置有效题号')
      return
    }
    commitBlocks(next)
    MetisMessage.success(`已从第 ${Math.max(1, Math.floor(start || 1))} 题起连续编号`)
  }

  const splitSelected = () => {
    const next = splitBlock(blocks, selectedBlockId)
    if (next === blocks) {
      MetisMessage.info('至少包含 2 道题的未锁定题块才可分割')
      return
    }
    commitBlocks(next)
    MetisMessage.success('题块已分割，题号与分值按题数分配')
  }

  const mergeSelected = () => {
    const next = mergeWithNext(blocks, selectedBlockId)
    if (next === blocks) {
      MetisMessage.info('请选择同页且同类型的相邻题块进行合并')
      return
    }
    commitBlocks(next)
    MetisMessage.success('相邻题块已合并')
  }

  const consolidate = (kind: 'objective' | 'subjective') => {
    const next = consolidateBlocks(blocks, kind)
    if (next === blocks) {
      MetisMessage.info(kind === 'objective' ? '客观题已经集中排列' : '主观题已经集中排列')
      return
    }
    commitBlocks(next)
    MetisMessage.success(kind === 'objective' ? '已按页集中客观题' : '已按页集中主观题')
  }

  const mergeObjectiveBlocks = () => {
    const next = mergeObjectiveModules(blocks)
    if (next === blocks) {
      MetisMessage.info('当前每页只有一个可合并的客观题模块')
      return
    }
    commitBlocks(next)
    const merged = next.find((block) => block.kind === 'objective' && block.page === activePage)
    if (merged) setSelectedBlockId(merged.id)
    MetisMessage.success('已按页合并客观题模块，题号与分值已合并')
  }

  const addBlock = (kind: AnswerBlockKind) => {
    const labels: Record<AnswerBlockKind, string> = {
      objective: '新增客观题填涂区',
      'short-answer': '新增短答区域',
      essay: '新增作文 / 综合题区',
      mixed: '新增混合题区域',
      forbidden: '禁答区',
      drawing: '新增作图区',
      table: '新增表格区',
      notice: '作答说明',
      'response-area': '新增作答组件',
      'section-title': '标题',
    }
    const nextBlock: AnswerBlock = {
      id: `${kind}-${Date.now()}`,
      page: activePage,
      title: labels[kind],
      kind,
      height: kind === 'forbidden' ? 56 : kind === 'essay' ? 260 : kind === 'mixed' ? 180 : kind === 'drawing' || kind === 'table' ? 140 : 104,
      lineCount: kind === 'short-answer' || kind === 'mixed' ? 4 : kind === 'essay' ? 12 : undefined,
      optionCount: kind === 'objective' || kind === 'mixed' ? 4 : undefined,
      itemsPerColumn: kind === 'objective' || kind === 'mixed' ? 11 : undefined,
      objectiveLayout: kind === 'objective' || kind === 'mixed' ? 'horizontal' : undefined,
      lineStyle: kind === 'short-answer' || kind === 'essay' || kind === 'mixed' ? 'solid' : undefined,
      responseStyle: kind === 'essay' ? 'lines' : kind === 'short-answer' || kind === 'mixed' ? 'lines' : undefined,
      showScore: false,
      showQuestionCount: false,
      showScoreBox: false,
      contentElements: [],
      contentText: kind === 'forbidden' ? '请勿在此区域作答' : undefined,
      locked: false,
    }
    const next = [...blocks]
    const pageIndices = next.reduce<number[]>((indices, block, index) => {
      if (block.page === activePage) indices.push(index)
      return indices
    }, [])
    const insertAt = pageIndices.length ? pageIndices[pageIndices.length - 1] + 1 : next.length
    next.splice(insertAt, 0, nextBlock)
    commitBlocks(next)
    setSelectedBlockId(nextBlock.id)
  }

  const buildQuestionGroup = (draft: QuestionGroupDraft, sourceBlocks: AnswerBlock[], editingId = '') => {
    const editingBlock = editingId ? sourceBlocks.find((block) => block.id === editingId) : undefined
    const kind: AnswerBlockKind = ['single', 'multiple', 'judge'].includes(draft.type) ? 'objective' : draft.type === 'essay' ? 'essay' : 'short-answer'
    const blockHeight = kind === 'objective' ? Math.max(112, Math.ceil(draft.questionCount / 4) * 26 + 54) : draft.type === 'essay' ? paper.subject === '英语' ? 360 : 620 : draft.type === 'solution' ? 220 : draft.type === 'comprehensive' ? Math.max(200, 34 + draft.items.reduce((sum, item) => sum + Math.max(1, item.subquestionCount) * 32 + 12, 0)) : Math.max(150, 34 + draft.questionCount * 28)
    const inheritedSubjectiveStyle = draft.type === 'solution' || draft.type === 'comprehensive' ? settings.subjectiveAnswerStyle : undefined
    const inheritedLinesPerQuestion = Math.max(1, Math.floor((blockHeight - 30 - Math.max(0, draft.questionCount - 1) * 6) / Math.max(1, draft.questionCount) / settings.subjectiveLineHeight))
    let targetPage = editingBlock?.page ?? Math.max(activePage, ...sourceBlocks.map((block) => block.page))
    const pageBottom = (page: number) => sourceBlocks.filter((block) => block.page === page && block.id !== editingId).reduce((bottom, block) => Math.max(bottom, (block.canvasY ?? 0) + block.height), 0)
    let nextY = editingBlock?.canvasY ?? pageBottom(targetPage)
    const paperElement = window.document.querySelector<HTMLElement>('.paper-stack .answer-paper')
    const contentElement = paperElement?.querySelector<HTMLElement>('.paper-blocks')
    const paperHeight = paperElement ? parseFloat(getComputedStyle(paperElement).minHeight) : settings.paperSize === 'A3' ? 620 : settings.paperSize === '16K' ? 665 : settings.paperSize === '8K' ? 925 : 996
    const firstPageCapacity = paperHeight - (contentElement?.offsetTop ?? 240) - 40
    const pageCapacity = (page: number) => page === 1 ? firstPageCapacity : paperHeight - 70
    if (!editingBlock && nextY > 0 && nextY + blockHeight > pageCapacity(targetPage)) {
      targetPage += 1
      nextY = pageBottom(targetPage)
    }
    const fillSlotCounts = draft.type === 'fill' ? draft.items.map((item) => item.subquestionCount > 0 ? (item.subquestionBlankCounts ?? []).reduce((sum, count) => sum + count, 0) : item.blankCount) : undefined
    const fillSlotLabels = draft.type === 'fill' ? draft.items.map((item) => item.subquestionCount > 0 ? (item.subquestionBlankCounts ?? []).flatMap((count, subIndex) => Array.from({ length: count }, (_, blankIndex) => blankIndex === 0 ? `（${subIndex + 1}）` : '')) : Array.from({ length: item.blankCount }, () => '')) : undefined
    const fillSlotEntries = draft.type === 'fill' ? draft.items.flatMap((item) => {
      if (item.subquestionCount > 0) {
        let slotIndex = 0
        return (item.subquestionBlankCounts ?? []).flatMap((count, subIndex) => Array.from({ length: count }, (_, blankIndex) => {
          slotIndex += 1
          return { key: `${item.number}.${slotIndex}`, score: item.subquestionBlankScores?.[subIndex]?.[blankIndex] ?? 0, style: item.subquestionFillStyles?.[subIndex] ?? item.fillStyle }
        }))
      }
      return Array.from({ length: item.blankCount }, (_, blankIndex) => ({ key: `${item.number}.${blankIndex + 1}`, score: item.blankScores?.[blankIndex] ?? distributeHalfPointScore(item.score, item.blankCount)[blankIndex], style: item.fillStyle }))
    }) : []
    const nextBlock: AnswerBlock = {
      id: editingBlock?.id ?? createEntityId('group'),
      page: targetPage,
      title: draft.title,
      range: formatQuestionRange(draft.items.map((item) => item.number)),
      score: draft.totalScore,
      kind,
      height: blockHeight,
      canvasX: editingBlock?.canvasX ?? 0,
      canvasY: editingBlock?.canvasY ?? nextY,
      canvasWidth: editingBlock?.canvasWidth ?? 100,
      lineCount: kind === 'objective' ? undefined : draft.type === 'solution' || draft.type === 'comprehensive' ? (inheritedSubjectiveStyle === 'lines' ? inheritedLinesPerQuestion : 1) : draft.type === 'essay' ? paper.subject === '英语' ? 16 : 20 : 3,
      questionLineCounts: draft.type === 'solution' ? Object.fromEntries(draft.items.map((item) => [String(item.number), inheritedSubjectiveStyle === 'lines' ? inheritedLinesPerQuestion : item.lineCount])) : undefined,
      answerSlotCounts: draft.type === 'fill' ? fillSlotCounts : draft.type === 'solution' || draft.type === 'essay' || draft.type === 'comprehensive' || kind === 'objective' && draft.items.some((item) => item.subquestionCount > 0) ? draft.items.map((item) => item.subquestionCount) : undefined,
      answerSlotLabels: draft.type === 'fill' ? fillSlotLabels : undefined,
      answerSlotSettings: draft.type === 'fill' ? Object.fromEntries(fillSlotEntries.map((slot) => [slot.key, { style: slot.style, count: slot.style === 'composition' ? 40 : ['tian', 'mi', 'squares'].includes(slot.style) ? 4 : undefined }])) : undefined,
      answerVariant: draft.type === 'fill' ? 'fill' : draft.type === 'solution' || draft.type === 'essay' || draft.type === 'comprehensive' ? 'solution' : undefined,
      optionCount: kind === 'objective' ? (draft.type === 'judge' ? 2 : Math.max(...draft.items.map((item) => item.optionCount), draft.optionCount, ...draft.items.flatMap((item) => item.subquestionOptionCounts ?? []))) : undefined,
      objectiveMode: draft.type === 'single' || draft.type === 'multiple' || draft.type === 'judge' ? draft.type : undefined,
      itemsPerColumn: kind === 'objective' ? Math.min(10, draft.questionCount) : undefined,
      objectiveLayout: kind === 'objective' ? 'horizontal' : undefined,
      responseStyle: draft.type === 'essay' ? paper.subject === '英语' ? 'lines' : 'grid' : draft.type === 'solution' || draft.type === 'comprehensive' ? inheritedSubjectiveStyle : kind === 'short-answer' ? 'lines' : undefined,
      answerAreaOverride: draft.type === 'solution' || draft.type === 'comprehensive' ? false : undefined,
      preserveAnswerAreaHeight: draft.type === 'solution' || draft.type === 'comprehensive' ? true : undefined,
      wordCount: draft.type === 'essay' ? paper.subject === '英语' ? 120 : 400 : undefined,
      showScore: true,
      showQuestionCount: true,
      showUnitScore: true,
      showScoreBox: false,
      objectiveAnswers: kind === 'objective' ? (editingBlock?.objectiveAnswers ?? Object.fromEntries(draft.items.filter((item) => item.answer).map((item) => [String(item.number), [...new Set(item.answer.split(''))]]))) : undefined,
      referenceAnswers: editingBlock?.referenceAnswers,
      questionScores: Object.fromEntries(draft.type === 'fill' ? fillSlotEntries.map((slot) => [slot.key, slot.score]) : draft.items.flatMap((item) => item.subquestionCount > 0 ? Array.from({ length: item.subquestionCount }, (_, index) => [`${item.number}.${index + 1}`, item.subquestionScores?.[index] ?? distributeHalfPointScore(item.score, item.subquestionCount)[index]]) : [[String(item.number), item.score]])),
      partialCreditScores: draft.type === 'multiple' ? Object.fromEntries(draft.items.flatMap((item) => item.subquestionCount > 0 ? Array.from({ length: item.subquestionCount }, (_, index) => [`${item.number}.${index + 1}`, item.subquestionPartialScores?.[index] ?? item.partialScore ?? 0]) : [[String(item.number), item.partialScore ?? 0]])) : undefined,
      questionGroupType: draft.groupType,
      questionGroupDraft: structuredClone(draft),
      contentElements: [],
      locked: false,
      userInserted: true,
    }
    return nextBlock
  }

  const addQuestionGroup = (draft: QuestionGroupDraft) => {
    const nextBlock = buildQuestionGroup(draft, blocks)
    const nextBlocks = [...blocks, nextBlock]
    commitDocument({ ...document, blocks: nextBlocks, pageCount: Math.max(document.pageCount, ...nextBlocks.map((block) => block.page)), paper: { ...paper, score: totalQuestionScore(nextBlocks) } })
    setSelectedBlockId(nextBlock.id)
    setQuestionGroupOpen(false)
    MetisMessage.success(`已添加“${draft.title}”`)
  }

  const mixedPart = (type: QuestionGroupType, start: number, count: number, sourceBlocks: AnswerBlock[]) => {
    const draft = createLibraryDraft(type, start)
    draft.items = Array.from({ length: count }, (_, index) => ({ ...draft.items[0], number: start + index }))
    draft.questionCount = count
    draft.totalScore = draft.items.reduce((sum, item) => sum + item.score, 0)
    const part = buildQuestionGroup(draft, sourceBlocks)
    return { ...part, answerAreaOverride: true }
  }

  const addMixedGroup = () => {
    const start = Math.max(0, ...blocks.flatMap((block) => questionNumbers(block.range))) + 1
    const fill = { ...mixedPart('fill', start, 1, blocks), answerSlotSettings: { [`${start}.1`]: { style: 'tian' as const, count: 16 } } }
    const choice = { ...mixedPart('single', start + 1, 4, [...blocks, fill]), page: fill.page, canvasY: (fill.canvasY ?? 0) + fill.height }
    const solution = { ...mixedPart('solution', start + 5, 2, [...blocks, fill, choice]), page: fill.page, canvasY: (choice.canvasY ?? 0) + choice.height }
    const merged = mergeSelectedBlocks([...blocks, fill, choice, solution], [fill.id, choice.id, solution.id])
    const mixedId = createEntityId('mixed')
    const nextBlocks = merged.map((block) => block.id === fill.id ? { ...block, id: mixedId, kind: 'mixed' as const, title: '基础·运用', mixedGroup: true } : block)
    commitBlocks(nextBlocks)
    setSelectedBlockId(mixedId)
    setActivePage(fill.page)
    MetisMessage.success('已添加混合题组；选中后点击左侧题型可继续加入')
  }

  const addLibraryType = (type: QuestionGroupType) => {
    const target = blocks.find((block) => block.id === selectedBlockId && block.mixedGroup)
    if (!target) {
      addQuestionGroup(createLibraryDraft(type, Math.max(0, ...blocks.flatMap((block) => questionNumbers(block.range))) + 1))
      return
    }
    const end = Math.max(0, ...questionNumbers(target.range))
    const count = createLibraryDraft(type, end + 1).questionCount
    const shifted = shiftQuestionNumbers(blocks, end, count)
    const updatedTarget = shifted.find((block) => block.id === target.id)!
    const part = mixedPart(type, end + 1, count, shifted)
    const merged = mergeSelectedBlocks([...shifted, { ...part, page: updatedTarget.page, canvasY: (updatedTarget.canvasY ?? 0) + updatedTarget.height }], [target.id, part.id])
    const nextBlocks = merged.map((block) => block.id === target.id ? { ...block, kind: 'mixed' as const, title: target.title, mixedGroup: true } : block)
    commitBlocks(nextBlocks)
    setSelectedBlockId(target.id)
    MetisMessage.success(`已将${part.title}加入“${target.title}”`)
  }

  const applyStructure = (current: AnswerBlock, draft: QuestionGroupDraft, previous: QuestionGroupDraft, deletedNumber?: number, removedSubIndex?: number, editedNumber?: number, solutionBatch = false, bulkRemovedParts?: ReadonlyMap<number, readonly number[]>, sourceBlocks = blocks) => {
    if (draft === previous) return false
    const mixedParent = sourceBlocks.find((block) => block.mixedGroup && block.mergedParts?.some((part) => part.id === current.id))
    if (fromPaper && JSON.stringify(draft.items.map((item) => [item.number, item.subquestionCount]).sort((a, b) => a[0] - b[0])) !== JSON.stringify(previous.items.map((item) => [item.number, item.subquestionCount]).sort((a, b) => a[0] - b[0]))) {
      MetisMessage.info('试卷已确定题目及小题数量，不能新增或删除')
      return false
    }
    const numbers = new Set(draft.items.map((item) => item.number))
    const previousNumbers = new Set(previous.items.map((item) => item.number))
    const occupied = new Set([
      ...sourceBlocks.filter((block) => block.id !== current.id && block.id !== mixedParent?.id).flatMap((block) => questionNumbers(block.range)),
      ...(mixedParent?.mergedParts ?? []).filter((part) => part.id !== current.id).flatMap((part) => questionNumbers(part.range)),
    ])
    if ([...numbers].some((number) => !previousNumbers.has(number) && occupied.has(number))) {
      MetisMessage.info('新增题号与其他题组重复，请先调整题号')
      return false
    }
    const removedParts = bulkRemovedParts ?? (removedSubIndex !== undefined && editedNumber !== undefined
      ? new Map([[editedNumber, [removedSubIndex]]]) : undefined)
    const rebuilt = buildQuestionGroup(draft, sourceBlocks, current.id)
    const retained = <T,>(answers?: Record<string, T>) => answers && Object.fromEntries(
      Object.entries(answers).filter(([key]) => numbers.has(Number(key.split('.')[0]))),
    )
    const retainedReferences = retained(current.referenceAnswers)
    const referenceAnswers = retainedReferences && removedParts ? Object.fromEntries(Object.entries(retainedReferences).flatMap(([key, answer]) => {
      const [number, slot] = key.split('.')
      const indexes = removedParts.get(Number(number))
      if (!slot || !indexes?.length) return [[key, answer]]
      const index = Number(slot) - 1
      if (indexes.includes(index)) return []
      return [[`${number}.${index + 1 - indexes.filter((removed) => removed < index).length}`, answer]]
    })) : retainedReferences
    const rowCount = (group: QuestionGroupDraft) => group.items.reduce((sum, item) => sum + Math.max(1, item.subquestionCount), 0)
    const addedRows = Math.max(0, rowCount(draft) - rowCount(previous))
    const resized = addedRows > 0 || draft.items.length !== previous.items.length || draft.items.some((item, index) => item.subquestionCount !== previous.items[index]?.subquestionCount || item.blankCount !== previous.items[index]?.blankCount || String(item.subquestionBlankCounts) !== String(previous.items[index]?.subquestionBlankCounts))
    const rowHeight = current.kind === 'objective' ? 18 : Math.max(22, settings.subjectiveLineHeight + 6)
    const next: AnswerBlock = {
      ...current,
      range: rebuilt.range,
      score: rebuilt.score,
      questionGroupDraft: draft,
      questionScores: rebuilt.questionScores,
      partialCreditScores: rebuilt.partialCreditScores,
      answerVariant: rebuilt.answerVariant,
      answerSlotCounts: rebuilt.answerSlotCounts,
      answerSlotLabels: rebuilt.answerSlotLabels ?? current.answerSlotLabels,
      answerSlotSettings: rebuilt.answerSlotSettings ? { ...rebuilt.answerSlotSettings, ...retained(current.answerSlotSettings) } : current.answerSlotSettings,
      answerSlotNumbers: resized ? undefined : current.answerSlotNumbers,
      questionLineCounts: current.questionLineCounts ?? rebuilt.questionLineCounts,
      optionCount: rebuilt.optionCount,
      objectiveAnswers: retained(current.objectiveAnswers),
      referenceAnswers,
      height: resized ? Math.max(current.height + addedRows * rowHeight, rebuilt.height) : current.height,
    }
    const usesBlankAnswer = current.kind === 'short-answer' && draft.type !== 'fill'
      && (current.answerAreaOverride ? current.responseStyle : settings.subjectiveAnswerStyle) === 'blank'
    if (usesBlankAnswer) {
      next.answerRichText = refreshBlankAnswerHtml(current, next, removedParts, paper.subject)
      const printedRows = draft.items.reduce((count, item) => count + Math.max(1, item.subquestionCount), 0)
      const priorRows = previous.items.reduce((count, item) => count + Math.max(1, item.subquestionCount), 0)
      if (printedRows > priorRows) next.height = Math.max(next.height, 35 + printedRows * 52)
    }
    let nextBlocks = mixedParent ? sourceBlocks.flatMap((block) => {
      if (block.id !== mixedParent.id) return block
      const uniqueParts = sourceParts(block)
      const parts = uniqueParts.flatMap((part) => part.id !== current.id ? [part] : draft.items.length ? [next] : [])
      if (!parts.length) return []
      const duplicateHeight = Math.max(0, (block.mergedParts ?? []).reduce((sum, part) => sum + part.height, 0) - uniqueParts.reduce((sum, part) => sum + part.height, 0))
      return [{
        ...block,
        mergedParts: parts,
        range: formatQuestionRange(parts.flatMap((part) => questionNumbers(part.range))),
        score: Math.round(parts.reduce((sum, part) => sum + (part.score ?? 0), 0) * 100) / 100,
        height: Math.max(100, block.height - duplicateHeight + (draft.items.length ? next.height : 0) - current.height),
      }]
    }) : draft.items.length ? sourceBlocks.map((block) => block.id === current.id ? next : block) : sourceBlocks.filter((block) => block.id !== current.id)
    if (next.height > current.height) {
      const firstPaper = window.document.querySelector<HTMLElement>('.paper-stack .answer-paper')
      const body = firstPaper?.querySelector<HTMLElement>('.paper-blocks')
      const paperHeight = firstPaper ? parseFloat(getComputedStyle(firstPaper).minHeight) : 996
      const capacity = (page: number) => page === 1 ? paperHeight - (body?.offsetTop ?? 240) - 40 : paperHeight - 70
      if (!mixedParent && next.height > capacity(2)) {
        MetisMessage.info('当前题组超过一页可用空间，请分成多个题组')
        return false
      }
      nextBlocks = reflowEditedAnswerBlocks(nextBlocks, mixedParent?.page ?? current.page, settings.frontColumns, capacity)
    }
    const nextDocument = { ...document, blocks: nextBlocks, pageCount: Math.max(document.pageCount, ...nextBlocks.map((block) => block.page)), paper: { ...paper, score: totalQuestionScore(nextBlocks) } }
    if (!commitDocument(nextDocument)) return false
    if (solutionBatch && !draft.items.length) setQuestionGroupBatchResult({ id: current.id, after: nextDocument, removedCount: previous.items.length })
    if (!draft.items.length) setSelectedBlockId(mixedParent && nextBlocks.some((block) => block.id === mixedParent.id) ? mixedParent.id : '')
    if (deletedNumber !== undefined) {
      setDeletedQuestion({ id: current.id, number: deletedNumber, after: nextDocument })
      setStructure(undefined)
      return true
    }
    setStructure((selection) => {
      if (selection?.id !== current.id) return selection
      if (!draft.items.length) return undefined
      const item = draft.items.find((entry) => entry.number === selection.number)
      if (!item) return { id: current.id }
      return selection.subIndex !== undefined && selection.subIndex >= item.subquestionCount ? { id: current.id, number: item.number } : selection
    })
    return true
  }

  const resizeQuestionGroup = (block: AnswerBlock, draft: QuestionGroupDraft, count: number) => {
    if (!Number.isInteger(count) || count < 1 || count > 300) {
      MetisMessage.info('题量须在 1–300 道之间')
      return false
    }
    if (count < draft.items.length) {
      const removed = draft.items.slice(count).map((item) => item.number)
      return applyStructure(block, deleteGroupQuestionSelection(draft, removed.map((number) => ({ number }))), draft, undefined, undefined, undefined, true)
    }
    const parent = blocks.find((entry) => entry.mixedGroup && entry.mergedParts?.some((part) => part.id === block.id))
    if (parent && count > draft.items.length) {
      const end = Math.max(...draft.items.map((item) => item.number))
      const amount = count - draft.items.length
      const shifted = shiftQuestionNumbers(blocks, end, amount)
      const shiftedPart = shifted.find((entry) => entry.id === parent.id)?.mergedParts?.find((part) => part.id === block.id)
      if (!shiftedPart) return false
      let next = editableQuestionGroup(shiftedPart)
      for (let index = 1; index <= amount; index += 1) next = appendGroupQuestion(next, end + index)
      return applyStructure(shiftedPart, next, draft, undefined, undefined, undefined, true, undefined, shifted)
    }
    const occupied = new Set(blocks.flatMap((entry) => questionNumbers(entry.range)))
    let number = Math.max(...draft.items.map((item) => item.number)) + 1
    let next = draft
    while (next.items.length < count) {
      while (occupied.has(number)) number += 1
      if (number > 999) {
        MetisMessage.info('已达到题号上限')
        return false
      }
      next = appendGroupQuestion(next, number)
      number += 1
    }
    return applyStructure(block, next, draft, undefined, undefined, undefined, true)
  }

  const handleQuestionAction = (id: string, number: number | undefined, action: string, value?: number, editedSubIndex?: number) => {
    if (action.startsWith('mixed-part-action:')) {
      const payload = action.slice('mixed-part-action:'.length)
      const separator = payload.indexOf(':')
      if (separator < 0) return
      const partId = payload.slice(0, separator)
      const partAction = payload.slice(separator + 1)
      handleQuestionAction(partId, number, partAction, value, editedSubIndex)
      return
    }
    if (action.startsWith('mixed-part-select:')) {
      const partId = action.slice('mixed-part-select:'.length)
      const parent = blocks.find((block) => block.id === id && block.mixedGroup)
      const part = parent?.mergedParts?.find((entry) => entry.id === partId)
      if (!part) return
      setSelectedBlockId(parent!.id)
      setActivePage(parent!.page)
      setStructure({ id: part.id, number: questionNumbers(part.range)[0] })
      setCanvasQuestionSelection([])
      setCanvasBatchMode(false)
      return
    }
    const current = blocks.flatMap((block) => block.mixedGroup ? sourceParts(block) : []).find((part) => part.id === id)
      ?? blocks.find((block) => block.id === id)
    const parent = blocks.find((block) => block.mixedGroup && block.mergedParts?.some((part) => part.id === id))
    if (!current || !canEditQuestionGroup(current)) return
    if (fromPaper && (['insert-after', 'delete', 'delete-subquestion', 'add-subquestion', 'add-option', 'remove-option', 'option-count'].includes(action) || action.startsWith('subquestion-type:'))) return
    if (action === 'clear') {
      setStructure({ id })
      setCanvasQuestionSelection([])
      setCanvasBatchMode(false)
      return
    }
    if (action === 'collapse-details') {
      setStructure((selection) => selection?.id === id ? { ...selection, expandDetails: false } : selection)
      return
    }
    if (number !== undefined && (action === 'range-select' || action === 'toggle-select')) {
      const numbers = editableQuestionGroup(current).items.map((item) => item.number)
      const anchor = structure?.id === id && structure.number !== undefined ? structure.number : number
      const start = numbers.indexOf(action === 'range-select' && value !== undefined ? value : anchor)
      const end = numbers.indexOf(number)
      if (end < 0) return
      const range = start < 0 ? [number] : numbers.slice(Math.min(start, end), Math.max(start, end) + 1)
      setCanvasQuestionSelection((selected) => action === 'toggle-select'
        ? selected.includes(number) ? selected.filter((item) => item !== number) : [...selected, number]
        : range)
      if (action === 'range-select') setCanvasBatchMode(true)
      setSelectedBlockId(parent?.id ?? id)
      setStructure({ id, number })
      return
    }
    if (action === 'select' || action === 'edit') {
      setCanvasQuestionSelection(number === undefined ? [] : [number])
      setSelectedBlockId(parent?.id ?? id)
      setActivePage(parent?.page ?? current.page)
      setStructure({ id, number, subIndex: action === 'select' ? value : undefined })
      return
    }
    if (number === undefined) return
    const draft = editableQuestionGroup(current)
    if (action.startsWith('subquestion-type:') && editedSubIndex !== undefined && draft.type === 'comprehensive') {
      const type = action.slice('subquestion-type:'.length)
      if (type === 'single' || type === 'multiple' || type === 'judge' || type === 'fill' || type === 'solution' || type === 'essay') {
        applyStructure(current, setGroupSubquestionType(draft, [{ number, subIndex: editedSubIndex }], type), draft)
      }
      return
    }
    if (action === 'slot-score' && value !== undefined && editedSubIndex !== undefined && draft.type === 'fill') {
      const next = structuredClone(draft)
      const item = next.items.find((entry) => entry.number === number)
      if (!item || editedSubIndex < 0 || editedSubIndex >= item.blankCount) return
      const scores = item.blankScores?.length === item.blankCount ? [...item.blankScores]
        : distributeHalfPointScore(item.score, item.blankCount)
      scores[editedSubIndex] = value
      item.blankScores = scores
      item.score = Math.round(scores.reduce((sum, score) => sum + score, 0) * 100) / 100
      next.totalScore = Math.round(next.items.reduce((sum, entry) => sum + entry.score, 0) * 100) / 100
      applyStructure(current, next, draft)
      return
    }
    if (action.startsWith('comprehensive-blank-score:') && value !== undefined && editedSubIndex !== undefined && (draft.type === 'comprehensive' || draft.type === 'fill')) {
      const blankIndex = Number(action.split(':')[1])
      const next = structuredClone(draft)
      const item = next.items.find((entry) => entry.number === number)
      const blankCount = item?.subquestionBlankCounts?.[editedSubIndex] ?? 0
      if (!item || draft.type === 'comprehensive' && item.subquestionTypes?.[editedSubIndex] !== 'fill' || !Number.isInteger(blankIndex) || blankIndex < 0 || blankIndex >= blankCount) return
      const prior = item.subquestionBlankScores?.[editedSubIndex]
      const scores = prior?.length === blankCount ? [...prior] : distributeHalfPointScore(item.subquestionScores?.[editedSubIndex] ?? 0, blankCount)
      scores[blankIndex] = Math.round(Math.max(0, value) * 100) / 100
      item.subquestionBlankScores = Array.from({ length: item.subquestionCount }, (_, index) => index === editedSubIndex ? scores : item.subquestionBlankScores?.[index] ?? [item.subquestionScores?.[index] ?? 0])
      item.subquestionScores = Array.from({ length: item.subquestionCount }, (_, index) => index === editedSubIndex ? Math.round(scores.reduce((sum, score) => sum + score, 0) * 100) / 100 : item.subquestionScores?.[index] ?? 0)
      item.score = Math.round(item.subquestionScores.reduce((sum, score) => sum + score, 0) * 100) / 100
      next.totalScore = Math.round(next.items.reduce((sum, entry) => sum + entry.score, 0) * 100) / 100
      applyStructure(current, next, draft)
      return
    }
    if (action.startsWith('delete-blank:')) {
      const blankIndex = Number(action.split(':')[1])
      const item = draft.items.find((entry) => entry.number === number)
      const comprehensive = draft.type === 'comprehensive' && editedSubIndex !== undefined && item?.subquestionTypes?.[editedSubIndex] === 'fill'
      const count = comprehensive ? item?.subquestionBlankCounts?.[editedSubIndex!] ?? 0 : draft.type === 'fill' ? item?.blankCount ?? 0 : 0
      if (!item || !Number.isInteger(blankIndex) || blankIndex < 0 || blankIndex >= count || count <= 1) return
      const next = structuredClone(draft)
      const changed = next.items.find((entry) => entry.number === number)!
      if (comprehensive) {
        const subIndex = editedSubIndex!
        const scores = changed.subquestionBlankScores?.[subIndex]?.length === count ? [...changed.subquestionBlankScores[subIndex]] : distributeHalfPointScore(changed.subquestionScores?.[subIndex] ?? 0, count)
        scores.splice(blankIndex, 1)
        changed.subquestionBlankCounts![subIndex] = count - 1
        changed.subquestionBlankScores = Array.from({ length: changed.subquestionCount }, (_, index) => index === subIndex ? scores : changed.subquestionBlankScores?.[index] ?? [changed.subquestionScores?.[index] ?? 0])
        changed.subquestionScores = Array.from({ length: changed.subquestionCount }, (_, index) => index === subIndex ? Math.round(scores.reduce((sum, score) => sum + score, 0) * 100) / 100 : changed.subquestionScores?.[index] ?? 0)
        changed.score = Math.round(changed.subquestionScores.reduce((sum, score) => sum + score, 0) * 100) / 100
      } else {
        const scores = changed.blankScores?.length === count ? [...changed.blankScores] : distributeHalfPointScore(changed.score, count)
        scores.splice(blankIndex, 1)
        changed.blankCount = count - 1
        changed.blankScores = scores
        changed.score = Math.round(scores.reduce((sum, score) => sum + score, 0) * 100) / 100
      }
      next.totalScore = Math.round(next.items.reduce((sum, entry) => sum + entry.score, 0) * 100) / 100
      const prefix = comprehensive ? `${number}.${editedSubIndex! + 1}.` : `${number}.`
      const shiftKeys = <T,>(source?: Record<string, T>) => source && Object.fromEntries(Object.entries(source).flatMap(([key, entry]) => {
        if (!key.startsWith(prefix)) return [[key, entry]]
        const index = Number(key.slice(prefix.length)) - 1
        if (!Number.isInteger(index) || index < blankIndex) return [[key, entry]]
        if (index === blankIndex) return []
        return [[`${prefix}${index}`, entry]]
      }))
      applyStructure({ ...current, answerBlankLabels: shiftKeys(current.answerBlankLabels), answerSlotSettings: comprehensive ? current.answerSlotSettings : shiftKeys(current.answerSlotSettings) }, next, draft)
      return
    }
    if (action === 'insert-after') {
      if (draft.items.length >= 300 || Math.max(...blocks.flatMap((block) => questionNumbers(block.range))) >= 999) {
        MetisMessage.info('已达到题量或题号上限')
        return
      }
      const source = draft.items.find((item) => item.number === number)
      if (!source) return
      const shiftedBlocks = shiftQuestionNumbers(blocks, number)
      const shiftedCurrent = shiftedBlocks.flatMap((block) => block.mixedGroup ? sourceParts(block) : []).find((part) => part.id === id)
        ?? shiftedBlocks.find((block) => block.id === id)
      if (!shiftedCurrent) return
      const shiftedDraft = editableQuestionGroup(shiftedCurrent)
      const sourceIndex = shiftedDraft.items.findIndex((item) => item.number === number)
      const defaultScore = draft.items.find((item) => item.subquestionCount === 0)?.score
        ?? Math.max(1, Math.round(source.score / Math.max(1, source.subquestionCount) * 2) / 2)
      const inserted = {
        ...structuredClone(source), number: number + 1, answer: '', score: defaultScore,
        subquestionCount: draft.type === 'comprehensive' ? 2 : 0,
        subquestionScores: draft.type === 'comprehensive' ? distributeHalfPointScore(defaultScore, 2) : undefined,
        subquestionOptionCounts: undefined,
        subquestionPartialScores: undefined, subquestionBlankCounts: undefined,
        subquestionBlankScores: undefined, subquestionFillStyles: undefined,
        subquestionTypes: draft.type === 'comprehensive' ? ['fill', 'solution'] as Array<'fill' | 'solution'> : undefined,
      }
      shiftedDraft.items.splice(sourceIndex + 1, 0, inserted)
      shiftedDraft.questionCount = shiftedDraft.items.length
      shiftedDraft.totalScore = Math.round(shiftedDraft.items.reduce((sum, item) => sum + item.score, 0) * 100) / 100
      applyStructure(shiftedCurrent, shiftedDraft, draft, undefined, undefined, undefined, false, undefined, shiftedBlocks)
      return
    }
    const subIndex = editedSubIndex ?? (structure?.id === id && structure.number === number ? structure.subIndex : undefined)
    const removedSubIndex = action === 'delete-subquestion' ? editedSubIndex ?? value : undefined
    const next = action === 'add-option' ? appendQuestionOption(draft, number, value)
      : action === 'remove-option' ? removeQuestionOption(draft, number, value)
      : action === 'add-blank' ? appendQuestionBlank(draft, number, value)
      : action === 'add-subquestion' ? appendSubquestion(draft, number)
      : action === 'delete-subquestion' && removedSubIndex !== undefined ? removeQuestionSubpart(draft, number, removedSubIndex)
      : action === 'delete' ? removeQuestionItem(draft, number)
      : action === 'score' && value !== undefined ? updateQuestionItem(draft, number, { score: value }, subIndex)
      : action === 'blank-score' && value !== undefined ? updateQuestionItem(draft, number, { blankScore: value }, subIndex)
      : action === 'option-count' && value !== undefined ? updateQuestionItem(draft, number, { optionCount: value }, subIndex)
      : action === 'partial-score' && value !== undefined ? updateQuestionItem(draft, number, { partialScore: value }, subIndex)
      : action === 'blank-count' && value !== undefined ? updateQuestionItem(draft, number, { blankCount: value }, subIndex)
      : draft
    const applied = applyStructure(current, next, draft, action === 'delete' ? number : undefined, removedSubIndex, number)
    if (applied && action === 'add-subquestion') {
      setSelectedBlockId(parent?.id ?? id)
      setStructure({ id, number, expandDetails: true })
    }
  }

  const addBatchQuestionGroups = (drafts: QuestionGroupDraft[]) => {
    const nextBlocks = [...blocks]
    drafts.forEach((draft) => nextBlocks.push(buildQuestionGroup(draft, nextBlocks)))
    commitDocument({ ...document, blocks: nextBlocks, pageCount: Math.max(document.pageCount, ...nextBlocks.map((block) => block.page)), paper: { ...paper, score: totalQuestionScore(nextBlocks) } })
    setSelectedBlockId(nextBlocks[nextBlocks.length - 1].id)
    setBatchGroupOpen(false)
    MetisMessage.success(`已添加 ${drafts.length} 个题组`)
  }

  const saveAnswers = (answers: Record<string, AnswerDialogValue>) => {
    commitBlocks(blocks.map((block) => isAnswerableBlock(block) ? { ...block, objectiveAnswers: answers[block.id]?.objectiveAnswers ?? block.objectiveAnswers, referenceAnswers: answers[block.id]?.referenceAnswers ?? block.referenceAnswers } : block))
    setObjectiveAnswerOpen(false)
    MetisMessage.success('答案已保存')
  }

  const structureBlock = blocks.find((block) => block.id === selectedBlockId && block.mixedGroup)?.mergedParts?.find((part) => part.id === structure?.id && !part.locked)
    ?? blocks.find((block) => block.id === structure?.id && !block.locked && !block.mixedGroup)
  const structureDraft = structureBlock ? editableQuestionGroup(structureBlock) : undefined
  const structureItem = structureDraft?.items.find((item) => item.number === structure?.number)

  useEffect(() => {
    const selectedParent = blocks.find((block) => block.id === selectedBlockId && block.mixedGroup)
    if (!selectedParent || !structureBlock || structure?.number === undefined || fromPaper || canvasBatchMode || canvasQuestionSelection.length > 1) return
    const deleteMixedQuestion = (event: KeyboardEvent) => {
      if (!['Delete', 'Backspace'].includes(event.key) || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const active = window.document.activeElement as HTMLElement | null
      if (active?.isContentEditable || active?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]') || window.document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      handleQuestionAction(structureBlock.id, structure.number!, structure.subIndex === undefined ? 'delete' : 'delete-subquestion', undefined, structure.subIndex)
    }
    window.document.addEventListener('keydown', deleteMixedQuestion)
    return () => window.document.removeEventListener('keydown', deleteMixedQuestion)
  }, [blocks, selectedBlockId, structureBlock, structure?.number, structure?.subIndex, fromPaper, canvasBatchMode, canvasQuestionSelection.length])

  const suggestedQuestionStart = Math.max(0, ...blocks.flatMap((block) => questionNumbers(block.range))) + 1

  const changePage = (page: number) => {
    setActivePage(page)
    const selected = blocks.find((block) => block.id === selectedBlockId)
    if (selected && selected.page !== page) {
      const firstBlock = blocks.find((block) => block.page === page)
      setSelectedBlockId(firstBlock?.id ?? '')
    }
  }

  const deleteSelected = () => {
    const nextBlocks = blocks.filter((block) => block.id !== selectedBlockId)
    const nextDocument = paper.sections.length === 0
      ? { ...document, blocks: nextBlocks, pageCount: Math.max(document.pageCount, ...nextBlocks.map((block) => block.page)), paper: { ...paper, score: totalQuestionScore(nextBlocks) } }
      : { ...document, blocks: nextBlocks }
    commitDocument(nextDocument)
    const fallback = nextBlocks.find((block) => block.page === activePage)
    setSelectedBlockId(fallback?.id ?? '')
  }

  useEffect(() => {
    const selected = blocks.find((block) => block.id === selectedBlockId)
    if (!selected || !isQuestionBlockKind(selected.kind) || fromPaper || structure?.number !== undefined || canvasBatchMode || canvasQuestionSelection.length) return
    const deleteSelectedGroup = (event: KeyboardEvent) => {
      if (!['Delete', 'Backspace'].includes(event.key) || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const active = window.document.activeElement as HTMLElement | null
      if (active?.isContentEditable || active?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]') || window.document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      deleteSelected()
    }
    window.document.addEventListener('keydown', deleteSelectedGroup)
    return () => window.document.removeEventListener('keydown', deleteSelectedGroup)
  }, [selectedBlockId, blocks, fromPaper, structure?.number, canvasBatchMode, canvasQuestionSelection.length])

  const updateBlock = (blockId: string, patch: Partial<AnswerBlock>) => {
    const normalizedPatch: Partial<AnswerBlock> = { ...patch }
    if (patch.kind) {
      if (!isQuestionBlockKind(patch.kind)) {
        Object.assign(normalizedPatch, {
          sectionId: undefined,
          range: undefined,
          score: undefined,
          lineCount: undefined,
          optionCount: undefined,
          itemsPerColumn: undefined,
          writingLayout: undefined,
          objectiveLayout: undefined,
          lineStyle: undefined,
          responseStyle: undefined,
          showQuestionCount: false,
          showScoreBox: false,
          scoreStep: undefined,
          showScore: false,
          hint: undefined,
        })
      } else {
        normalizedPatch.hint = undefined
        if (patch.kind !== 'objective' && patch.kind !== 'mixed') {
          normalizedPatch.optionCount = undefined
          normalizedPatch.itemsPerColumn = undefined
          normalizedPatch.objectiveLayout = undefined
        }
        if (patch.kind !== 'short-answer' && patch.kind !== 'essay' && patch.kind !== 'mixed') normalizedPatch.lineCount = undefined
        if (patch.kind !== 'essay') normalizedPatch.writingLayout = undefined
      }
    }
    const nextBlocks = blocks.map((block) => block.id === blockId ? { ...block, ...normalizedPatch } : block)
    if (paper.sections.length === 0 || patch.score !== undefined) {
      const nextSections = paper.sections.map((section) => {
        const sectionBlocks = nextBlocks.filter((block) => block.sectionId === section.id && isQuestionBlockKind(block.kind))
        return sectionBlocks.length
          ? { ...section, score: sectionBlocks.reduce((total, block) => total + (block.score ?? 0), 0) }
          : section
      })
      commitDocument({
        ...document,
        blocks: nextBlocks,
        paper: { ...paper, sections: nextSections, score: totalQuestionScore(nextBlocks) },
      })
      return
    }
    commitBlocks(nextBlocks)
  }

  const updateSelected = (patch: Partial<AnswerBlock>) => updateBlock(selectedBlockId, patch)

  const selectBlock = (blockId: string, inspectGroup = true) => {
    const block = blocks.find((item) => item.id === blockId)
    setCanvasQuestionSelection([])
    setCanvasBatchMode(false)
    setStructure(inspectGroup && block && canEditQuestionGroup(block) ? { id: blockId } : undefined)
    setSelectedBlockId(blockId)
    if (block) setActivePage(block.page)
  }

  const toggleBlockContent = (blockId: string, element: ContentElement) => {
    const block = blocks.find((item) => item.id === blockId)
    if (!block || block.kind === 'objective') return
    if (element === 'image' || element === 'table') {
      const nextObject = element === 'table'
        ? { id: `${element}-${Date.now()}`, kind: element, x: 28, y: 42, width: 44, height: 92, rows: 3, columns: 4, squareCells: false, cells: Array(12).fill('') }
        : { id: `${element}-${Date.now()}`, kind: element, x: 32, y: 42, width: 36, height: 88 }
      updateBlock(blockId, { floatingObjects: [...(block.floatingObjects ?? []), nextObject] })
      return
    }
    const current = block.contentElements ?? []
    updateBlock(blockId, { contentElements: current.includes(element) ? current.filter((item) => item !== element) : [...current, element] })
  }

  const mergeCanvasBlocks = (ids: string[], layout?: { x: number; y: number; width: number; height: number }) => {
    const next = mergeSelectedBlocks(blocks, ids, layout)
    if (next === blocks) {
      MetisMessage.info('请检查所选题组是否同页、未锁定，且已填写的题号格式正确')
      return
    }
    commitBlocks(next)
    const merged = next.find((block) => block.mergedParts?.length && ids.every((id) => block.mergedParts?.some((part) => part.id === id)))
    if (merged) setSelectedBlockId(merged.id)
    MetisMessage.success('题块已合并，可在画布中随时切割恢复')
  }

  const splitCanvasBlock = (id: string) => {
    const currentDocument = documentRef.current
    const next = splitMergedBlock(currentDocument.blocks, id)
    if (next === currentDocument.blocks) return
    commitDocument({ ...currentDocument, blocks: next })
    const first = next.find((block) => block.id === id)
    if (first) setSelectedBlockId(first.id)
    MetisMessage.success('已恢复合并前的题块')
  }

  const insertAfterBlock = (afterId: string, kind: AnswerBlockKind, responseStyle?: AnswerBlock['responseStyle'], position: 'before' | 'after' = 'after') => {
    const anchorIndex = blocks.findIndex((block) => block.id === afterId)
    const anchor = blocks[anchorIndex]
    if (!anchor) return
    const title = kind === 'section-title' ? '标题' : kind === 'forbidden' ? '禁答区' : responseStyle === 'blank' ? '空白区' : responseStyle === 'tian' ? '田字格作答区' : responseStyle === 'mi' ? '米字格作答区' : responseStyle === 'four-line' ? '四线三格作答区' : '作答线'
    const height = kind === 'section-title' ? 34 : kind === 'forbidden' ? 72 : 100
    const anchorY = anchor.canvasY ?? 0
    const inserted: AnswerBlock = {
      id: `insert-${kind}-${Date.now()}`,
      page: anchor.page,
      title,
      kind,
      height,
      lineCount: 4,
      responseStyle,
      contentText: kind === 'forbidden' ? '请勿在此区域作答' : undefined,
      showScore: false,
      showQuestionCount: false,
      userInserted: true,
      borderStyle: 'bordered',
      canvasX: anchor.canvasX,
      canvasY: position === 'before' ? anchorY : anchorY + anchor.height,
      canvasWidth: anchor.canvasWidth,
    }
    const insertionY = position === 'before' ? anchorY : anchorY + anchor.height
    const shiftedBlocks = blocks.map((block) => (
      block.page === anchor.page
      && (position === 'before' || block.id !== anchor.id)
      && (block.canvasY ?? 0) >= insertionY
      && (block.canvasX ?? 0) === (anchor.canvasX ?? 0)
        ? { ...block, canvasY: (block.canvasY ?? 0) + height }
        : block
    ))
    const insertIndex = position === 'before' ? anchorIndex : anchorIndex + 1
    const next = [...shiftedBlocks.slice(0, insertIndex), inserted, ...shiftedBlocks.slice(insertIndex)]
    commitBlocks(next)
    setSelectedBlockId(inserted.id)
    MetisMessage.success(`已在当前题块${position === 'before' ? '前' : '后'}插入${title}`)
  }

  const deleteInsertedBlock = (id: string) => {
    const target = blocks.find((block) => block.id === id)
    if (!target) return
    const targetY = target.canvasY ?? 0
    const targetBottom = targetY + target.height
    const compacted = blocks
      .filter((block) => block.id !== id)
      .map((block) => (
        block.page === target.page
        && (block.canvasX ?? 0) === (target.canvasX ?? 0)
        && (block.canvasY ?? 0) >= targetBottom
          ? { ...block, canvasY: (block.canvasY ?? 0) - target.height }
          : block
      ))
    commitBlocks(compacted)
    setSelectedBlockId('')
    MetisMessage.success(target.userInserted ? '已删除插入内容' : '已删除题块')
  }

  const updateTitle = (title: string) => {
    if (title === paper.title) return
    commitDocument({ ...document, paper: { ...paper, title } })
    MetisMessage.success('标题已更新并自动保存')
  }

  const updateSettings = (patch: Partial<AnswerSheetSettings>) => {
    const nextSettings = { ...settings, ...patch }
    const nextBlocks = patch.subjectiveAnswerStyle
      ? blocks.map((block) => {
          if (block.kind !== 'short-answer' || block.answerVariant === 'fill') return block
          if (patch.subjectiveAnswerStyle !== 'lines') return { ...block, answerAreaOverride: false, preserveAnswerAreaHeight: true, responseStyle: patch.subjectiveAnswerStyle }
          const numbers = questionNumbers(block.range)
          const lineHeight = patch.subjectiveLineHeight ?? nextSettings.subjectiveLineHeight
          const linesPerQuestion = Math.max(1, Math.floor((block.height - 30 - Math.max(0, numbers.length - 1) * 6) / Math.max(1, numbers.length) / lineHeight))
          return {
            ...block,
            answerAreaOverride: false,
            preserveAnswerAreaHeight: true,
            responseStyle: patch.subjectiveAnswerStyle,
            lineCount: linesPerQuestion,
            ...(block.answerVariant === 'solution' && numbers.length
              ? { questionLineCounts: Object.fromEntries(numbers.map((number) => [String(number), linesPerQuestion])) }
              : {}),
          }
        })
      : blocks
    if (patch.identityFields) {
      const identityFields = [...patch.identityFields]
      if (!identityFields.includes('姓名')) {
        const studentNumberIndex = identityFields.indexOf('学号')
        identityFields.splice(studentNumberIndex >= 0 ? studentNumberIndex + 1 : 0, 0, '姓名')
      }
      nextSettings.identityFields = identityFields
    }
    if (patch.candidateNumberLayouts) nextSettings.candidateNumberLayouts = [...patch.candidateNumberLayouts]
    commitDocument({ ...document, settings: nextSettings, blocks: nextBlocks })
  }

  const updateModuleMerge = (kind: 'objective' | 'subjective' | 'none', checked: boolean) => {
    if (kind === 'none') {
      if (!settings.objectiveMerge && !settings.subjectiveMerge) return
      const nextBlocks = splitMergedModulesByCategory(splitMergedModulesByCategory(blocks, 'objective'), 'subjective')
      commitDocument({ ...document, settings: { ...settings, objectiveMerge: false, subjectiveMerge: false }, blocks: nextBlocks })
      MetisMessage.success('已取消题块合并')
      return
    }
    const field = kind === 'objective' ? 'objectiveMerge' : 'subjectiveMerge'
    const nextBlocks = checked
      ? mergeModulesByCategory(blocks, kind)
      : splitMergedModulesByCategory(blocks, kind)
    commitDocument({
      ...document,
      settings: { ...settings, [field]: checked },
      blocks: nextBlocks,
    })
    MetisMessage.success(checked
      ? `已按页合并${kind === 'objective' ? '客观题' : '主观题'}模块`
      : `已恢复${kind === 'objective' ? '客观题' : '主观题'}模块`)
  }

  const applyPreset = (preset: HeaderPreset) => {
    const nextHeader = instantiateHeaderTemplate(preset === 'quiz' ? 'daily-quiz' : 'exam-general')
    const nextSettings: AnswerSheetSettings = preset === 'quiz'
      ? {
          ...settings,
          paperSize: 'A4',
          frontColumns: 1,
          backColumns: 1,
          identityFields: ['学号', '姓名', '班级'],
          candidateNumberType: '学号',
          candidateNumberLayouts: [],
          showNotice: true,
          noticeStyle: 'daily',
        }
      : {
          ...settings,
          paperSize: 'A4',
          frontColumns: 1,
          backColumns: 1,
          identityFields: ['学校', '姓名', '准考证号'],
          candidateNumberType: '准考证号',
          candidateNumberLayouts: ['fill', 'barcode'],
          showNotice: true,
          noticeStyle: 'exam',
        }
    commitDocument({
      ...document,
      header: nextHeader,
      settings: { ...nextSettings, identityFields: [...nextSettings.identityFields], candidateNumberLayouts: [...nextSettings.candidateNumberLayouts] },
    })
    MetisMessage.success(preset === 'quiz' ? '已切换为日常测验表头' : '已应用大型考试通用表头，题目结构保持不变')
  }

  const applyHeaderTemplate = (templateId: HeaderTemplateId) => {
    const nextHeader = instantiateHeaderTemplate(templateId)
    commitDocument({
      ...document,
      header: nextHeader,
      settings: {
        ...settings,
        identityFields: ['学校', '姓名', '准考证号'],
        candidateNumberType: '准考证号',
        candidateNumberLayouts: templateId === 'beijing-exam-reference' ? ['fill', 'barcode'] : ['barcode', 'handwrite'],
        showNotice: true,
        noticeStyle: 'exam',
      },
    })
    MetisMessage.success(`已应用${nextHeader.templateName}，原题块、分页与题号均已保留`)
  }

  const updateHeader = (header: HeaderLayout) => {
    commitDocument({ ...document, header: cloneHeaderLayout(header) })
  }

  const restoreHeaderTemplate = () => {
    commitDocument({ ...document, header: instantiateHeaderTemplate(document.header.templateId) })
    MetisMessage.success('已恢复表头模板布局，考号呈现与注意事项设置保持不变')
  }

  const updateMetaVisibility = (field: 'showQuestionCount' | 'showUnitScore' | 'showScore', visible: boolean) => {
    commitBlocks(blocks.map((block) => isQuestionBlockKind(block.kind) ? { ...block, [field]: visible } : block))
  }

  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous) return
    setFuture((items) => [document, ...items].slice(0, 10))
    setHistory((items) => items.slice(0, -1))
    setDocument(previous)
    syncSelection(previous)
    scheduleSave(previous, ensureNextDraft())
  }

  const redo = () => {
    const next = future[0]
    if (!next) return
    setHistory((items) => [...items, document].slice(-10))
    setFuture((items) => items.slice(1))
    setDocument(next)
    syncSelection(next)
    scheduleSave(next, ensureNextDraft())
  }

  const saveNow = async () => {
    window.clearTimeout(saveTimer.current)
    setSaving(true)
    const result = await answerSheetService.saveDraft(document, draftVersion)
    setSavedAt(result.savedAt)
    setSaving(false)
    MetisMessage.success('草稿已保存')
  }

  const publish = async () => {
    window.clearTimeout(saveTimer.current)
    setPublishing(true)
    setSaving(true)
    const saved = await answerSheetService.saveDraft(document, draftVersion)
    setSavedAt(saved.savedAt)
    setSaving(false)
    const version = await answerSheetService.publish(document, draftVersion)
    setPublished(version)
    setPublishing(false)
  }

  const locateBlock = (id: string) => {
    const block = blocks.find((item) => item.id === id)
    if (block) {
      setSelectedBlockId(id)
      setActivePage(block.page)
    }
    setPreflightOpen(false)
  }

  const printSnapshot = (snapshot: AnswerSheetDocument) => {
    setPrintDocument(snapshot)
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()))
  }


  const downloadPdf = async () => {
    if (downloadingRef.current) return
    const pages = studioRef.current?.querySelector<HTMLElement>('.print-pages')
    if (!pages) {
      MetisMessage.error('答题卡页面尚未就绪，请稍后重试')
      return
    }

    downloadingRef.current = true
    setDownloading(true)
    try {
      await downloadAnswerSheetPdf(pages, paper.title)
    } catch (error) {
      console.error('Answer sheet PDF export failed', error)
      MetisMessage.error('PDF 下载失败，请重试')
    } finally {
      downloadingRef.current = false
      setDownloading(false)
    }
  }

  return (
    <>
      <StructureLockContext.Provider value={fromPaper}>
      <div className={`studio-body stage-editor ${fromPaper ? 'paper-structure-locked' : ''}`} ref={studioRef}>
        {questionGroupBatchResult?.after === document && questionGroupBatchResult.removedCount && <div className="question-delete-feedback">
          <span role="status">已删除 {questionGroupBatchResult.removedCount} 道题</span>
          <button type="button" onClick={() => {
            undo()
            setSelectedBlockId(questionGroupBatchResult.id)
            setStructure({ id: questionGroupBatchResult.id })
            setQuestionGroupBatchResult(undefined)
          }}>撤销删除</button>
          <button type="button" aria-label="关闭删除提示" onClick={() => setQuestionGroupBatchResult(undefined)}>×</button>
        </div>}
        {deletedQuestion?.after === document && <div className="question-delete-feedback">
          <span role="status">已删除第 {deletedQuestion.number} 题</span>
          <button type="button" onClick={() => {
            undo()
            const restored = history[history.length - 1]?.blocks.find((block) => block.id === deletedQuestion.id)
            if (restored) {
              setSelectedBlockId(restored.id)
              setActivePage(restored.page)
              setStructure({ id: restored.id, number: deletedQuestion.number })
            }
            setDeletedQuestion(undefined)
          }}>撤销删除</button>
          <button type="button" aria-label="关闭删除提示" onClick={() => setDeletedQuestion(undefined)}>×</button>
        </div>}
        <EditorToolbar
              paper={paper}
              backLabel={backLabel}
              reviewMode={reviewMode}
              onToggleReview={() => {
                setReviewSelection(undefined)
                setReviewSettingsOpen(false)
                setReviewTargetFound(true)
                if (reviewMode) {
                  const url = new URL(window.location.href)
                  if (url.searchParams.get('mode') === 'review') {
                    url.searchParams.delete('mode')
                    window.history.replaceState(window.history.state, '', url)
                  }
                }
                setReviewMode(!reviewMode)
              }}
              draftVersion={draftVersion}
              publishedVersion={published?.version}
              saving={saving}
              savedAt={savedAt}
              canUndo={history.length > 0}
              canRedo={future.length > 0}
              fromPaper={fromPaper}
              originalPaperOpen={originalPaperOpen}
              onOriginalPaper={() => setOriginalPaperOpen((open) => !open)}
              onUploadedOriginal={uploadedSourceFile ? () => setUploadedSourceOpen(true) : undefined}
              onLinkOriginal={!fromPaper && !uploadedSourceFile && onAssociateSource ? () => associateSourceInputRef.current?.click() : undefined}
              onStageSubjectChange={(grade, subject) => commitDocument({ ...document, paper: { ...paper, grade, subject } })}
              onBack={() => onBack ? onBack() : MetisMessage.info('演示：返回组卷页；当前答题卡草稿已自动保存')}
              onUndo={undo}
              onRedo={redo}
              onSave={() => void saveNow()}
              onPreview={() => setPreviewOpen(true)}
              onPreflight={() => setPreflightOpen(true)}
              downloading={downloading}
              onDownload={() => void downloadPdf()}
              onDownloadAnnotated={() => {
                downloadAnnotatedAnswerSheet(document, draftVersion)
                MetisMessage.success('已下载带批改痕迹版，可在浏览器中继续打印为 PDF')
              }}
              hasAnswerBlocks={blocks.some(isAnswerableBlock)}
              onAnswers={() => setObjectiveAnswerOpen(true)}
        />
        <div className={`ai-editor-layout editor-layout-without-assistant ${!fromPaper ? 'has-question-library' : ''}`}>
        {!fromPaper && <QuestionTypeLibrary subject={paper.subject} onAdd={addLibraryType} onAddMixed={addMixedGroup} targetMixed={Boolean(blocks.find((block) => block.id === selectedBlockId)?.mixedGroup)} />}
        <EditorWorkbench
              document={document}
              reviewSidebar={reviewMode && <ReviewSidebar selected={reviewSelection} targetFound={reviewTargetFound} onLocate={(id) => setReviewSelection({ id, source: 'document' })} />}
              reviewSettingsOpen={reviewSettingsOpen}
              onReviewSidebarChange={setReviewSettingsOpen}
              rulePacks={rulePacks}
              rulePack={rulePack}
              activePage={activePage}
              selectedBlockId={selectedBlockId}
              onPageChange={changePage}
              onSelect={selectBlock}
              onUpdate={updateSelected}
              onBlockScoresChange={(id, scores) => updateBlock(id, { questionScores: scores, score: Object.values(scores).reduce((sum, score) => sum + score, 0) })}
              onMove={moveBlock}
              onDelete={deleteSelected}
              onAdd={addBlock}
              questionSelection={structureBlock && (structureItem || blocks.some((block) => block.mixedGroup && block.mergedParts?.some((part) => part.id === structureBlock.id))) ? { id: structureBlock.id, number: structureItem?.number ?? questionNumbers(structureBlock.range)[0], subIndex: structure?.subIndex, expandDetails: structure?.expandDetails } : undefined}
              selectedQuestionNumbers={structureBlock && (canvasBatchMode || canvasQuestionSelection.length > 1) ? canvasQuestionSelection : []}
              batchSelectionMode={canvasBatchMode}
              questionStructure={structureBlock && structureDraft ? {
                draft: structureDraft,
                onSetBlankScore: (number, blankIndex, score, subIndex) => handleQuestionAction(structureBlock.id, number, subIndex === undefined ? 'slot-score' : `comprehensive-blank-score:${blankIndex}`, score, subIndex ?? blankIndex),
                workspaceSelection: canvasBatchMode || canvasQuestionSelection.length > 1 ? canvasQuestionSelection.map((number) => ({ number })) : undefined,
                onWorkspaceSelectionChange: canvasBatchMode || canvasQuestionSelection.length > 1 ? (selection) => setCanvasQuestionSelection(selection.map((item) => item.number)) : undefined,
                onBatchModeChange: setCanvasBatchMode,
                focusedQuestion: structure?.number === undefined ? undefined : { number: structure.number, subIndex: structure.subIndex },
                onSetSelectedScores: (selection, score) => applyStructure(structureBlock,
                  selection.reduce((draft, { number, subIndex }) => updateQuestionItem(draft, number, { score }, subIndex), structureDraft), structureDraft),
                onSetSelectedOptionCounts: (selection, optionCount) => applyStructure(structureBlock,
                  selection.reduce((draft, { number, subIndex }) => updateQuestionItem(draft, number, { optionCount }, subIndex), structureDraft), structureDraft),

                onApplyBatch: (patch) => applyStructure(structureBlock, applyQuestionBatch(structureDraft, patch), structureDraft),
                onUpdateGroupQuestion: ({ number, subIndex }, patch) => applyStructure(
                  structureBlock, updateQuestionItem(structureDraft, number, patch, subIndex), structureDraft, undefined, undefined, undefined, true,
                ),
                onAddGroupSubparts: (numbers, count) => applyStructure(
                  structureBlock, addGroupQuestionSubparts(structureDraft, numbers, count), structureDraft, undefined, undefined, undefined, true,
                ),
                onDeleteGroupQuestionSelection: (selection) => {
                  const next = deleteGroupQuestionSelection(structureDraft, selection)
                  if (next === structureDraft && structureDraft.type === 'comprehensive') {
                    MetisMessage.info('综合题的每道题至少保留两道小题')
                    return false
                  }
                  const removedParts = new Map<number, number[]>()
                  for (const { number, subIndex } of selection) {
                    if (subIndex !== undefined) removedParts.set(number, [...(removedParts.get(number) ?? []), subIndex])
                  }
                  return applyStructure(structureBlock, next, structureDraft, undefined, undefined, undefined, true, removedParts)
                },
                onAddGroupQuestion: () => resizeQuestionGroup(structureBlock, structureDraft, structureDraft.questionCount + 1),
                onResizeGroup: (count) => resizeQuestionGroup(structureBlock, structureDraft, count),
                onLocateQuestion: (number) => {
                  const labels = window.document.querySelectorAll<HTMLElement>(`.paper-stack [data-block-id="${CSS.escape(structureBlock.id)}"] [data-question-number="${number}"], .paper-stack [data-part-id="${CSS.escape(structureBlock.id)}"] [data-question-number="${number}"]`)
                  const label = [...labels].find((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible')
                  label?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
                  label?.animate([{ backgroundColor: '#d8cffb' }, { backgroundColor: 'transparent' }], { duration: 1500 })
                },
                subject: paper.subject,
                onUpdateSubquestionType: (selection, type) => {
                  if (!fromPaper) applyStructure(structureBlock, setGroupSubquestionType(structureDraft, selection, type), structureDraft, undefined, undefined, undefined, true)
                },
              } : undefined}
              onQuestionAction={handleQuestionAction}
              onBatchAddQuestionGroups={() => setBatchGroupOpen(true)}
              onAddQuestionGroup={(type) => { setQuestionGroupType(type); setQuestionGroupOpen(true) }}
              onEditQuestionGroup={(id) => {
                const block = blocks.find((item) => item.id === id)
                if (block) handleQuestionAction(id, undefined, 'edit')
              }}
              onTitleCommit={updateTitle}
              onBlockTitleCommit={(id, title) => updateBlock(id, { title })}
              onSettingsChange={updateSettings}
              onModuleMergeChange={updateModuleMerge}
              onPresetChange={applyPreset}
              onHeaderTemplateChange={applyHeaderTemplate}
              onRestoreHeaderTemplate={restoreHeaderTemplate}
              onHeaderChange={updateHeader}
              onMetaVisibilityChange={updateMetaVisibility}
              onReorder={dragBlock}
              onRenumber={renumberBlocks}
              onSplit={splitSelected}
              onMerge={mergeSelected}
              onConsolidate={consolidate}
              onMergeObjectiveModules={mergeObjectiveBlocks}
              onMoveBlock={(id, canvasX, canvasY, page) => {
                updateBlock(id, { canvasX, canvasY, page })
                setActivePage(page)
              }}
              onResizeBlock={(id, height, canvasWidth) => updateBlock(id, { height, canvasWidth })}
              onToggleBlockContent={toggleBlockContent}
              onUpdateCanvasBlock={updateBlock}
              onInsertAfter={insertAfterBlock}
              onDeleteInsertedBlock={deleteInsertedBlock}
              onUndo={undo}
              onRedo={redo}
              onMergeBlocks={mergeCanvasBlocks}
              onSplitMerged={splitCanvasBlock}
              printDocument={printDocument}
        />

        </div>
        {fromPaper && <OriginalPaperReference
          open={originalPaperOpen}
          paper={paper}
          blocks={blocks}
          selectedBlockId={selectedBlockId}
          onClose={() => setOriginalPaperOpen(false)}
        />}
      </div>
      {reviewMode && !previewOpen && <ReviewAnnotations studioRef={studioRef} selected={reviewSelection} onLocateResult={setReviewTargetFound} onSelect={(id) => {
        setReviewSelection({ id, source: 'page' })
        setReviewSettingsOpen(false)
        setReviewTargetFound(true)
      }} />}

      <PreflightDialog
        open={preflightOpen}
        checks={checks}
        publishing={publishing}
        published={published}
        draftVersion={draftVersion}
        onClose={() => setPreflightOpen(false)}
        onAutoFix={() => {
          commitBlocks(autoFixBlocks(blocks))
          MetisMessage.success('已优化作答空间，请再次确认')
        }}
        onPublish={() => void publish()}
        onLocate={locateBlock}
        onDownload={() => printSnapshot(published?.snapshot ?? document)}
        onDownloadPublished={() => printSnapshot(published?.snapshot ?? document)}
      />
      <BatchQuestionGroupDialog open={batchGroupOpen} subject={paper.subject} suggestedStart={suggestedQuestionStart} onClose={() => setBatchGroupOpen(false)} onSubmit={addBatchQuestionGroups} />
      <QuestionGroupDialog open={questionGroupOpen} suggestedStart={suggestedQuestionStart} type={questionGroupType} subject={paper.subject} onClose={() => setQuestionGroupOpen(false)} onSubmit={addQuestionGroup} />
      {!fromPaper && <ObjectiveAnswerDialog open={objectiveAnswerOpen} blocks={blocks} onClose={() => setObjectiveAnswerOpen(false)} onSave={saveAnswers} />}
      <SourcePaperPreviewDialog file={uploadedSourceOpen ? uploadedSourceFile : undefined} onClose={() => setUploadedSourceOpen(false)} />
      {previewOpen && <div className="answer-sheet-preview-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewOpen(false) }}>
        <div className="answer-sheet-preview-dialog" role="dialog" aria-modal="true" aria-label="答题卡预览" onKeyDown={(event) => { if (event.key === 'Escape') setPreviewOpen(false) }}>
          <header className="answer-sheet-preview-header"><strong>答题卡预览</strong><span>共 {document.pageCount} 面</span><button type="button" autoFocus onClick={() => setPreviewOpen(false)}>关闭</button></header>
          <div className="answer-sheet-preview-pages">{Array.from({ length: document.pageCount }, (_, index) => <PaperPage key={index + 1} paper={paper} blocks={blocks} mode={document.mode} rulePack={rulePack} settings={settings} header={document.header} page={index + 1} pageCount={document.pageCount} />)}</div>
        </div>
      </div>}
      <input ref={associateSourceInputRef} type="file" hidden onChange={(event) => {
        const file = event.target.files?.[0]
        if (file) onAssociateSource?.(file)
        event.currentTarget.value = ''
      }} />
      </StructureLockContext.Provider>
    </>
  )
}

import type { AnswerBlock } from './types'
import { isQuestionBlockKind } from './types'
import { formatQuestionRange, parseQuestionRange } from './range'

type MoveDirection = -1 | 1
type ConsolidationKind = 'objective' | 'subjective'
export type ModuleMergeKind = 'objective' | 'subjective'

function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function nextSplitId(blocks: AnswerBlock[], id: string): string {
  const usedIds = new Set(blocks.map((block) => block.id))
  const base = `${id}-split`
  if (!usedIds.has(base)) return base

  let suffix = 2
  while (usedIds.has(`${base}-${suffix}`)) suffix += 1
  return `${base}-${suffix}`
}

function mergeScores(first?: number, second?: number): number | undefined {
  if (!Number.isFinite(first) || !Number.isFinite(second)) return undefined
  return roundScore(Number(first) + Number(second))
}

function isConsolidationTarget(block: AnswerBlock, kind: ConsolidationKind): boolean {
  if (kind === 'objective') return block.kind === 'objective'
  return isQuestionBlockKind(block.kind) && block.kind !== 'objective'
}

function consolidateUnlockedSegment(
  segment: AnswerBlock[],
  kind: ConsolidationKind,
): AnswerBlock[] {
  const firstTargetIndex = segment.findIndex((block) => isConsolidationTarget(block, kind))
  if (firstTargetIndex < 0) return segment

  const leading = segment
    .slice(0, firstTargetIndex)
    .filter((block) => !isConsolidationTarget(block, kind))
  const targets = segment.filter((block) => isConsolidationTarget(block, kind))
  const trailing = segment
    .slice(firstTargetIndex)
    .filter((block) => !isConsolidationTarget(block, kind))

  return [...leading, ...targets, ...trailing]
}

/** Move a block one position within its current page. */
export function moveBlock(
  blocks: AnswerBlock[],
  id: string,
  direction: MoveDirection,
): AnswerBlock[] {
  const currentIndex = blocks.findIndex((block) => block.id === id)
  const current = blocks[currentIndex]
  if (!current || current.locked) return blocks

  const pageIndices = blocks.reduce<number[]>((indices, block, index) => {
    if (block.page === current.page) indices.push(index)
    return indices
  }, [])
  const pagePosition = pageIndices.indexOf(currentIndex)
  const targetIndex = pageIndices[pagePosition + direction]
  const target = targetIndex === undefined ? undefined : blocks[targetIndex]
  if (!target || target.locked) return blocks

  const next = [...blocks]
  ;[next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]]
  return next
}

/** Place the dragged block immediately before the target block. */
export function reorderBlock(
  blocks: AnswerBlock[],
  dragId: string,
  targetId: string,
): AnswerBlock[] {
  if (dragId === targetId) return blocks

  const dragIndex = blocks.findIndex((block) => block.id === dragId)
  const targetIndex = blocks.findIndex((block) => block.id === targetId)
  const dragged = blocks[dragIndex]
  const target = blocks[targetIndex]
  if (!dragged || !target || dragged.locked || target.locked) return blocks
  const remaining = blocks.filter((_, index) => index !== dragIndex)
  const targetPosition = remaining.findIndex((block) => block.id === targetId)
  if (targetPosition < 0) return blocks
  const insertionIndex = dragIndex < targetIndex ? targetPosition + 1 : targetPosition

  const moved = dragged.page === target.page ? dragged : { ...dragged, page: target.page }
  return [
    ...remaining.slice(0, insertionIndex),
    moved,
    ...remaining.slice(insertionIndex),
  ]
}

/** Renumber valid, unlocked question blocks while preserving each block's item count. */
export function renumberQuestionBlocks(
  blocks: AnswerBlock[],
  start = 1,
): AnswerBlock[] {
  let nextNumber = Number.isFinite(start) ? Math.max(1, Math.floor(start)) : 1
  let changed = false

  const next = blocks.map((block) => {
    if (!isQuestionBlockKind(block.kind)) return block

    const parsed = parseQuestionRange(block.range)
    if (!parsed.valid || parsed.numbers.length === 0) return block

    if (block.locked) {
      nextNumber = Math.max(nextNumber, Math.max(...parsed.numbers) + 1)
      return block
    }

    const numbers = Array.from(
      { length: parsed.numbers.length },
      (_, index) => nextNumber + index,
    )
    nextNumber += parsed.numbers.length
    const range = formatQuestionRange(numbers)
    if (range === block.range) return block
    changed = true
    return { ...block, range }
  })

  return changed ? next : blocks
}

/** Split a valid question block into two adjacent blocks. */
export function splitBlock(blocks: AnswerBlock[], id: string): AnswerBlock[] {
  const index = blocks.findIndex((block) => block.id === id)
  const block = blocks[index]
  if (!block || block.locked || !isQuestionBlockKind(block.kind)) return blocks

  const parsed = parseQuestionRange(block.range)
  if (!parsed.valid || parsed.numbers.length < 2) return blocks

  const firstCount = Math.ceil(parsed.numbers.length / 2)
  const firstNumbers = parsed.numbers.slice(0, firstCount)
  const secondNumbers = parsed.numbers.slice(firstCount)
  const firstRatio = firstCount / parsed.numbers.length

  const firstHeight = Math.round(block.height * firstRatio)
  const secondHeight = block.height - firstHeight
  const hasScore = Number.isFinite(block.score)
  const firstScore = hasScore ? roundScore(Number(block.score) * firstRatio) : undefined
  const secondScore = hasScore ? roundScore(Number(block.score) - Number(firstScore)) : undefined

  const hasLineCount = Number.isFinite(block.lineCount)
  const firstLineCount = hasLineCount
    ? Math.max(1, Math.round(Number(block.lineCount) * firstRatio))
    : undefined
  const secondLineCount = hasLineCount
    ? Math.max(1, Number(block.lineCount) - Number(firstLineCount))
    : undefined

  const first: AnswerBlock = {
    ...block,
    range: formatQuestionRange(firstNumbers),
    score: firstScore,
    height: firstHeight,
    lineCount: firstLineCount,
    contentElements: block.contentElements ? [...block.contentElements] : undefined,
  }
  const second: AnswerBlock = {
    ...block,
    id: nextSplitId(blocks, block.id),
    range: formatQuestionRange(secondNumbers),
    score: secondScore,
    height: secondHeight,
    lineCount: secondLineCount,
    contentElements: block.contentElements ? [...block.contentElements] : undefined,
  }

  return [...blocks.slice(0, index), first, second, ...blocks.slice(index + 1)]
}

/** Merge a block with the immediately following compatible block. */
export function mergeWithNext(blocks: AnswerBlock[], id: string): AnswerBlock[] {
  const index = blocks.findIndex((block) => block.id === id)
  const current = blocks[index]
  const following = blocks[index + 1]
  if (
    !current
    || !following
    || current.locked
    || following.locked
    || current.page !== following.page
    || current.kind !== following.kind
  ) return blocks

  const currentRange = parseQuestionRange(current.range)
  const followingRange = parseQuestionRange(following.range)
  if (!currentRange.valid || !followingRange.valid) return blocks

  const combinedNumbers = [...currentRange.numbers, ...followingRange.numbers]
  if (new Set(combinedNumbers).size !== combinedNumbers.length) return blocks

  const mergedElements = [...new Set([
    ...(current.contentElements ?? []),
    ...(following.contentElements ?? []),
  ])]
  const mergedText = [current.contentText, following.contentText]
    .filter((value): value is string => Boolean(value?.trim()))
    .join('\n')

  const merged: AnswerBlock = {
    ...current,
    range: formatQuestionRange(combinedNumbers),
    score: mergeScores(current.score, following.score),
    height: current.height + following.height,
    lineCount: Number.isFinite(current.lineCount) && Number.isFinite(following.lineCount)
      ? Number(current.lineCount) + Number(following.lineCount)
      : current.lineCount,
    contentText: mergedText || undefined,
    contentElements: mergedElements.length ? mergedElements : undefined,
    showScore: current.showScore || following.showScore,
    showScoreBox: current.showScoreBox || following.showScoreBox,
  }

  return [...blocks.slice(0, index), merged, ...blocks.slice(index + 2)]
}

/** Group objective or subjective blocks within each page without moving locked blocks. */
export function consolidateBlocks(
  blocks: AnswerBlock[],
  kind: ConsolidationKind,
): AnswerBlock[] {
  const next = [...blocks]
  const pages = [...new Set(blocks.map((block) => block.page))]

  pages.forEach((page) => {
    const pageIndices = blocks.reduce<number[]>((indices, block, index) => {
      if (block.page === page) indices.push(index)
      return indices
    }, [])
    const pageBlocks = pageIndices.map((index) => blocks[index])

    let segmentStart = 0
    while (segmentStart < pageBlocks.length) {
      if (pageBlocks[segmentStart].locked) {
        segmentStart += 1
        continue
      }

      let segmentEnd = segmentStart
      while (segmentEnd < pageBlocks.length && !pageBlocks[segmentEnd].locked) {
        segmentEnd += 1
      }

      const consolidated = consolidateUnlockedSegment(
        pageBlocks.slice(segmentStart, segmentEnd),
        kind,
      )
      consolidated.forEach((block, offset) => {
        next[pageIndices[segmentStart + offset]] = block
      })
      segmentStart = segmentEnd
    }
  })

  return next.some((block, index) => block !== blocks[index]) ? next : blocks
}

/** Merge all unlocked objective modules on each page into one answer area. */
export function mergeObjectiveModules(blocks: AnswerBlock[]): AnswerBlock[] {
  const pages = [...new Set(blocks.map((block) => block.page))]
  let next = [...blocks]
  let changed = false

  pages.forEach((page) => {
    const objectives = next.filter((block) => block.page === page && block.kind === 'objective' && !block.locked)
    if (objectives.length < 2) return

    const parsedRanges = objectives.map((block) => parseQuestionRange(block.range))
    if (parsedRanges.some((range) => !range.valid || range.numbers.length === 0)) return
    const numbers = parsedRanges.flatMap((range) => range.numbers)
    if (new Set(numbers).size !== numbers.length) return

    const first = objectives[0]
    const objectiveIds = new Set(objectives.map((block) => block.id))
    const scoreValues = objectives.map((block) => block.score)
    const hasCompleteScore = scoreValues.every((score) => Number.isFinite(score))
    const contentElements = [...new Set(objectives.flatMap((block) => block.contentElements ?? []))]
    const contentText = objectives.map((block) => block.contentText?.trim()).filter(Boolean).join('\n')
    const merged: AnswerBlock = {
      ...first,
      sectionId: undefined,
      title: '客观题填涂区',
      range: formatQuestionRange(numbers),
      score: hasCompleteScore ? roundScore(scoreValues.reduce<number>((total, score) => total + Number(score), 0)) : undefined,
      height: objectives.reduce((total, block) => total + block.height, 0),
      contentText: contentText || undefined,
      contentElements: contentElements.length ? contentElements : undefined,
      showScore: objectives.some((block) => block.showScore),
      showQuestionCount: objectives.some((block) => block.showQuestionCount),
      showScoreBox: objectives.some((block) => block.showScoreBox),
    }

    next = next.flatMap((block) => {
      if (block.id === first.id) return [merged]
      if (objectiveIds.has(block.id)) return []
      return [block]
    })
    changed = true
  })

  return changed ? next : blocks
}

/** Keep merged modules flat so another merge still renders every original part. */
export function sourceParts(block: AnswerBlock): AnswerBlock[] {
  if (!block.mergedParts?.length) return [block]
  const seen = new Set<string>()
  return block.mergedParts.flatMap(sourceParts).filter((part) => {
    if (seen.has(part.id)) return false
    seen.add(part.id)
    return true
  })
}

/** Merge an explicit same-page, same-kind selection and keep its source parts reversible. */
export function mergeSelectedBlocks(blocks: AnswerBlock[], ids: string[], layout?: { x: number; y: number; width: number; height: number }): AnswerBlock[] {
  const selectedIds = new Set(ids)
  const selected = blocks.filter((block) => selectedIds.has(block.id))
  if (selected.length < 2 || selected.some((block) => block.locked || !isQuestionBlockKind(block.kind))) return blocks
  const first = selected[0]
  if (selected.some((block) => block.page !== first.page)) return blocks

  const sources = selected.flatMap(sourceParts)
  const parsed = sources.map((block) => parseQuestionRange(block.range))
  if (parsed.some((range, index) => sources[index].range?.trim() && !range.valid)) return blocks
  const numbers = parsed.flatMap((range) => range.numbers)

  const selectedIndexes = selected.map((block) => blocks.findIndex((item) => item.id === block.id))
  const insertionIndex = Math.min(...selectedIndexes)
  const scoreValues = selected.map((block) => block.score)
  const merged: AnswerBlock = {
    ...first,
    kind: selected.every((block) => block.kind === first.kind) ? first.kind : 'mixed',
    title: sources.map((block) => block.title).join(' / '),
    range: formatQuestionRange(numbers) || undefined,
    score: scoreValues.every((score) => Number.isFinite(score))
      ? roundScore(scoreValues.reduce<number>((sum, score) => sum + Number(score), 0))
      : undefined,
    height: layout?.height ?? selected.reduce((sum, block) => sum + block.height, 0),
    canvasX: layout?.x ?? first.canvasX,
    canvasY: layout?.y ?? first.canvasY,
    canvasWidth: layout?.width ?? first.canvasWidth,
    lineCount: selected.every((block) => Number.isFinite(block.lineCount))
      ? selected.reduce((sum, block) => sum + Number(block.lineCount), 0)
      : first.lineCount,
    contentElements: [...new Set(selected.flatMap((block) => block.contentElements ?? []))],
    mergedParts: sources.map((block) => ({ ...block, mergedParts: undefined, contentElements: block.contentElements ? [...block.contentElements] : undefined })),
  }
  const remaining = blocks.filter((block) => !selectedIds.has(block.id))
  const beforeCount = blocks.slice(0, insertionIndex).filter((block) => !selectedIds.has(block.id)).length
  const mergedBlocks = [...remaining.slice(0, beforeCount), merged, ...remaining.slice(beforeCount)]

  // A merge can make the new module taller than either source module. Keep the
  // merged module fixed and cascade every intersecting module below it so a
  // later module can never cover the merged result.
  if (merged.canvasY === undefined) return mergedBlocks
  const pageBlocks = mergedBlocks
    .filter((block) => block.page === merged.page && block.id !== merged.id && block.canvasY !== undefined)
    .sort((left, right) => Number(left.canvasY) - Number(right.canvasY))
  const placed = [{
    id: merged.id,
    x: merged.canvasX ?? 0,
    y: merged.canvasY,
    width: merged.canvasWidth ?? 100,
    height: merged.height,
  }]
  const shifted = new Map<string, number>()

  pageBlocks.forEach((block) => {
    const x = block.canvasX ?? 0
    const width = block.canvasWidth ?? 100
    let y = Number(block.canvasY)
    // Modules already fully above the merged area keep their position.
    if (y + block.height <= merged.canvasY!) {
      placed.push({ id: block.id, x, y, width, height: block.height })
      return
    }
    let collision = true
    while (collision) {
      const overlaps = placed.filter((item) => (
        x < item.x + item.width
        && x + width > item.x
        && y < item.y + item.height
        && y + block.height > item.y
      ))
      collision = overlaps.length > 0
      if (collision) y = Math.max(...overlaps.map((item) => item.y + item.height))
    }
    if (y !== block.canvasY) shifted.set(block.id, y)
    placed.push({ id: block.id, x, y, width, height: block.height })
  })

  if (!shifted.size) return mergedBlocks
  return mergedBlocks.map((block) => shifted.has(block.id) ? { ...block, canvasY: shifted.get(block.id) } : block)
}

/** Restore a block that was produced by mergeSelectedBlocks. */
export function splitMergedBlock(blocks: AnswerBlock[], id: string): AnswerBlock[] {
  const index = blocks.findIndex((block) => block.id === id)
  const block = blocks[index]
  if (!block?.mergedParts?.length) return blocks
  const restored = sourceParts(block).map((part) => ({ ...part, mergedParts: undefined, contentElements: part.contentElements ? [...part.contentElements] : undefined }))
  return [...blocks.slice(0, index), ...restored, ...blocks.slice(index + 1)]
}

function mergeCategoryOf(block: AnswerBlock): ModuleMergeKind | undefined {
  const parts = sourceParts(block)
  if (parts.every((part) => part.kind === 'objective')) return 'objective'
  if (parts.every((part) => isQuestionBlockKind(part.kind) && part.kind !== 'objective')) return 'subjective'
  return undefined
}

/** Restore every auto-merged module of one category. */
export function splitMergedModulesByCategory(blocks: AnswerBlock[], kind: ModuleMergeKind): AnswerBlock[] {
  let changed = false
  const next = blocks.flatMap((block) => {
    if (!block.mergedParts?.length || mergeCategoryOf(block) !== kind) return [block]
    changed = true
    return sourceParts(block).map((part) => ({
      ...part,
      mergedParts: undefined,
      contentElements: part.contentElements ? [...part.contentElements] : undefined,
    }))
  })
  return changed ? next : blocks
}

/** Merge all same-category question modules on each page and keep the operation reversible. */
export function mergeModulesByCategory(blocks: AnswerBlock[], kind: ModuleMergeKind): AnswerBlock[] {
  let next = splitMergedModulesByCategory(blocks, kind)
  const pages = [...new Set(next.map((block) => block.page))]
  pages.forEach((page) => {
    const ids = next
      .filter((block) => block.page === page && !block.locked && mergeCategoryOf(block) === kind)
      .map((block) => block.id)
    if (ids.length > 1) next = mergeSelectedBlocks(next, ids)
  })
  return next
}

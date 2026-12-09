import { createContext, useContext } from 'react'
import { isQuestionBlockKind, type AnswerBlock, type AnswerSheetDocument } from './types'
import { questionNumbers } from './range'

export const StructureLockContext = createContext(false)
export const useStructureLock = () => useContext(StructureLockContext)

function originalParts(block: AnswerBlock): AnswerBlock[] {
  return block.mergedParts?.length ? block.mergedParts.flatMap(originalParts) : [block]
}

export function questionStructureSignature(document: AnswerSheetDocument) {
  const questions = document.blocks.flatMap(originalParts).filter((block) => isQuestionBlockKind(block.kind))
    .flatMap((block) => block.questionGroupDraft?.items.map((item) => [item.number, item.subquestionCount] as const)
      ?? questionNumbers(block.range).map((number, index) => [number, block.kind === 'objective' || block.answerVariant === 'solution' ? block.answerSlotCounts?.[index] ?? 0 : 0] as const))
    .sort(([first], [second]) => first - second)
  return JSON.stringify(questions)
}

/** Compare the options shown for each original question, before and after grouping or score edits. */
export function questionOptionsSignature(document: AnswerSheetDocument) {
  const options: [number, number, string, number][] = []
  for (const block of document.blocks.flatMap(originalParts)) {
    const draft = block.questionGroupDraft
    if (block.kind === 'objective' || block.kind === 'mixed') {
      const mode = block.objectiveMode ?? (draft?.type === 'judge' ? 'judge' : draft?.type === 'multiple' ? 'multiple' : 'single')
      questionNumbers(block.range).forEach((number, index) => {
        const item = draft?.items.find((entry) => entry.number === number)
        const children = block.answerSlotCounts?.[index] ?? 0
        for (let slot = 0; slot < Math.max(1, children); slot += 1) {
          const count = (children ? item?.subquestionOptionCounts?.[slot] : undefined) ?? item?.optionCount ?? block.optionCount ?? 4
          options.push([number, children ? slot + 1 : 0, mode, mode === 'judge' ? 2 : count])
        }
      })
    } else if (draft?.type === 'comprehensive') {
      for (const item of draft.items) {
        for (let index = 0; index < item.subquestionCount; index += 1) {
          const mode = item.subquestionTypes?.[index]
          if (mode === 'single' || mode === 'multiple' || mode === 'judge') {
            options.push([item.number, index + 1, mode, mode === 'judge' ? 2 : item.subquestionOptionCounts?.[index] ?? item.optionCount])
          }
        }
      }
    }
  }
  return JSON.stringify(options.sort(([first, firstSlot], [second, secondSlot]) => first - second || firstSlot - secondSlot))
}

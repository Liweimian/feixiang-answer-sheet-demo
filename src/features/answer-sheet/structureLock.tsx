import { createContext, useContext } from 'react'
import { isQuestionBlockKind, type AnswerBlock, type AnswerSheetDocument } from './types'
import { questionNumbers } from './range'

export const StructureLockContext = createContext(false)
export const useStructureLock = () => useContext(StructureLockContext)

export function questionStructureSignature(document: AnswerSheetDocument) {
  const originalParts = (block: AnswerBlock): AnswerBlock[] => block.mergedParts?.length
    ? block.mergedParts.flatMap(originalParts) : [block]
  const questions = document.blocks.flatMap(originalParts).filter((block) => isQuestionBlockKind(block.kind))
    .flatMap((block) => block.questionGroupDraft?.items.map((item) => [item.number, item.subquestionCount] as const)
      ?? questionNumbers(block.range).map((number, index) => [number, block.kind === 'objective' || block.answerVariant === 'solution' ? block.answerSlotCounts?.[index] ?? 0 : 0] as const))
    .sort(([first], [second]) => first - second)
  return JSON.stringify(questions)
}

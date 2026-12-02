import { createContext, useContext } from 'react'
import type { AnswerSheetDocument } from './types'

export const StructureLockContext = createContext(false)
export const useStructureLock = () => useContext(StructureLockContext)

export function questionStructureSignature(document: AnswerSheetDocument) {
  return JSON.stringify(document.blocks.filter((block) => !['section-title', 'forbidden', 'response-area'].includes(block.kind) || !block.userInserted).map((block) => ({
    id: block.id, sectionId: block.sectionId, kind: block.kind, range: block.range,
    optionCount: block.optionCount, objectiveMode: block.objectiveMode,
    answerSlotCounts: block.answerSlotCounts, answerSlotNumbers: block.answerSlotNumbers,
    draft: block.questionGroupDraft && {
      type: block.questionGroupDraft.type, questionCount: block.questionGroupDraft.questionCount,
      startNumber: block.questionGroupDraft.startNumber,
      items: block.questionGroupDraft.items.map((item) => ({
        number: item.number, subquestionCount: item.subquestionCount, optionCount: item.optionCount,
        blankCount: item.blankCount, subquestionTypes: item.subquestionTypes,
        subquestionOptionCounts: item.subquestionOptionCounts, subquestionBlankCounts: item.subquestionBlankCounts,
      })),
    },
  })))
}

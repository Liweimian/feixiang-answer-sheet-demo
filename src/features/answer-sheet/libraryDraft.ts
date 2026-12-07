import type { QuestionGroupDraft, QuestionGroupType } from './types'

export function createLibraryDraft(type: QuestionGroupType, startNumber: number): QuestionGroupDraft {
  const titles = { single: '单选题', multiple: '多选题', judge: '判断题', fill: '填空题', solution: '解答题', comprehensive: '综合题', essay: '作文题' }
  const count = type === 'comprehensive' || type === 'solution' || type === 'essay' ? 1 : 5
  const unitScore = type === 'essay' ? 30 : 2
  return {
    title: titles[type], type, groupType: 'normal', startNumber, questionCount: count,
    totalScore: count * unitScore, optionCount: type === 'judge' ? 2 : 4,
    items: Array.from({ length: count }, (_, index) => ({
      number: startNumber + index, score: unitScore, optionCount: type === 'judge' ? 2 : 4,
      blankCount: 1, fillStyle: 'lines', lineCount: type === 'solution' ? 4 : 1,
      subquestionCount: type === 'comprehensive' ? 2 : 0, answer: '',
      partialScore: type === 'multiple' ? 1 : undefined,
      subquestionTypes: type === 'comprehensive' ? ['fill', 'solution'] : undefined,
      subquestionScores: type === 'comprehensive' ? [1, 1] : undefined,
      subquestionBlankCounts: type === 'comprehensive' ? [3, 1] : undefined,
      subquestionBlankScores: type === 'comprehensive' ? [[0.34, 0.33, 0.33], [1]] : undefined,
    })),
  }
}

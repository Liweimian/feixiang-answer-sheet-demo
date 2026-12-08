import type { QuestionGroupType } from '../features/answer-sheet/types'

const types: { type: QuestionGroupType; name: string; preview: string[] }[] = [
  { type: 'single', name: '单选题', preview: ['1.  [A] [B] [C] [D]', '2.  [A] [B] [C] [D]'] },
  { type: 'multiple', name: '多选题', preview: ['1.  [A] [B] [C] [D]', '少选得分'] },
  { type: 'judge', name: '判断题', preview: ['1.  [√]  [×]', '2.  [√]  [×]'] },
  { type: 'fill', name: '填空题', preview: ['1. __________', '2. __________'] },
  { type: 'solution', name: '解答题', preview: ['1.', '____________', '____________'] },
  { type: 'comprehensive', name: '综合题', preview: ['(1) ___  ___  ___', '(2) __________'] },
  { type: 'essay', name: '作文题', preview: ['1.  （30分）', '──────────', '──────────'] },
]

export function QuestionTypeLibrary({ onAdd, onAddMixed, targetMixed, subject }: { onAdd: (type: QuestionGroupType) => void; onAddMixed: () => void; targetMixed?: boolean; subject: string }) {
  return <aside className="question-type-library" aria-label="添加题组">
    <h2>添加题组</h2>
    {targetMixed && subject === '语文' && <p className="mixed-library-hint">已选中混合题组 · 点击下方题型加入此组</p>}
    <div className="question-type-library-items">
      {subject === '语文' && <button type="button" onClick={onAddMixed} aria-label="添加混合题组">
        <span className="question-type-library-preview" aria-hidden="true"><span>1. □ □ □</span><span>2. [A] [B] [C] [D]</span><span>3. __________</span></span>
        <span className="question-type-library-name">混合题组</span>
      </button>}
      {types.filter(({ type }) => type !== 'essay' || /语文|英语/.test(subject)).map(({ type, name, preview }) => <button type="button" key={type} onClick={() => onAdd(type)} aria-label={`添加${name}`}>
        <span className="question-type-library-preview" aria-hidden="true">
          {preview.map((line, index) => <span key={index}>{subject === '英语' && type === 'judge' ? line.replace('[√]  [×]', '[T]  [F]') : line}</span>)}
        </span>
        <span className="question-type-library-name">{name}</span>
      </button>)}
    </div>
  </aside>
}

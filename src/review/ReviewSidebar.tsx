import { useEffect } from 'react'
import './review.css'

export type ReviewSelection = { id: string; source: 'page' | 'document' }
export const reviewSections: { id: string; title: string }[] = []

export function ReviewSidebar(_props: { selected?: ReviewSelection; targetFound: boolean; onLocate: (id: string) => void }) {
  useEffect(() => {
    try { localStorage.removeItem('answer-sheet-review-requirements-v1') } catch { /* Storage may be unavailable. */ }
  }, [])
  return <aside className="answer-sheet-review-document" id="answer-sheet-review-document" aria-label="答题卡产品需求文档">
    <div className="review-document-header">
      <div className="review-document-title"><h2>答题卡产品需求</h2></div>
    </div>
    <div className="review-document-scroll">
      <p><a href="https://shimo.zhenguanyu.com/docs/q7wyQnEG2xVnse8E" target="_blank" rel="noopener noreferrer">答题卡需求文档（石墨）</a></p>
    </div>
  </aside>
}

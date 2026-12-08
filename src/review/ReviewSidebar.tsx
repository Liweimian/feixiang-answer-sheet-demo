import { useEffect, useRef, useState } from 'react'
import { Crosshair, Pencil } from 'lucide-react'
import markdown from './prd/answer-sheet-studio.md?raw'
import './review.css'

type Section = { id: string; title: string; body: string }
export type ReviewSelection = { id: string; source: 'page' | 'document' }

function readSections(text: string): Section[] {
  const headings = [...text.matchAll(/^## (\d+)\.\s+(.+)$/gm)]
  return headings.map(([line, id, title], index) => ({
    id,
    title: title.trim(),
    body: text.slice(headings[index].index! + line.length, headings[index + 1]?.index).trim(),
  }))
}

const sections = readSections(markdown)
export const reviewSections = sections.map(({ id, title }) => ({ id, title }))
const storageKey = 'answer-sheet-review-requirements-v1'

function hasAllSections(text: string) {
  const entries = readSections(text)
  return entries.length === sections.length && entries.every(({ id, title, body }, index) =>
    id === sections[index].id && title === sections[index].title && Boolean(body),
  )
}

function savedMarkdown() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved && hasAllSections(saved)) return saved
  } catch { /* The bundled requirements are available without browser storage. */ }
  return markdown
}

function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
  )
}

function SectionBody({ body }: { body: string }) {
  return <>{body.split(/\n\s*\n/).map((paragraph, index) => {
    const lines = paragraph.trim().split('\n')
    if (lines.every((line) => /^- /.test(line))) {
      return <ul key={index}>{lines.map((line, row) => <li key={row}>{inline(line.slice(2))}</li>)}</ul>
    }
    return <p key={index}>{inline(lines.join(' '))}</p>
  })}</>
}

export function ReviewSidebar({ selected, targetFound, onLocate }: { selected?: ReviewSelection; targetFound: boolean; onLocate: (id: string) => void }) {
  const [text, setText] = useState(savedMarkdown)
  const [draft, setDraft] = useState<string>()
  const [error, setError] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!selected || draft !== undefined) return
    const scroll = scrollRef.current
    const section = scroll?.querySelector<HTMLElement>(`[data-review-section="${selected.id}"]`)
    if (scroll && section) scroll.scrollTo({ top: section.offsetTop - 12, behavior: 'smooth' })
  }, [selected, draft])

  function saveDraft() {
    if (draft === undefined) return
    if (!hasAllSections(draft)) {
      setError('请保留原有编号和标题，并为每个模块填写正文。')
      return
    }
    try {
      localStorage.setItem(storageKey, draft)
      setText(draft)
      setDraft(undefined)
      setError('')
    } catch {
      setError('当前浏览器无法保存本机草稿。')
    }
  }

  return <aside className="answer-sheet-review-document" id="answer-sheet-review-document" aria-label="答题卡产品需求文档">
    <div className="review-document-header">
      <div className="review-document-title"><h2>答题卡产品需求</h2>
        {draft === undefined && <button type="button" className="review-document-edit" onClick={() => setDraft(text)}><Pencil size={14} />编辑</button>}
      </div>
      {draft === undefined ? <>
        <p>点击页面编号查看说明，点击文档标题定位页面。</p>
        {!targetFound && <p role="status">当前答题卡没有这个模块的可定位区域。</p>}
        <select aria-label="跳转到需求模块" value={selected?.id ?? ''} onChange={(event) => onLocate(event.target.value)}>
          <option value="" disabled>跳转到需求模块</option>
          {readSections(text).map(({ id, title }) => <option key={id} value={id}>{id}. {title}</option>)}
        </select>
      </> : <p>保留各模块的编号和标题。正文支持段落、列表和粗体，修改只保存在当前浏览器。</p>}
    </div>
    {draft === undefined ? <div ref={scrollRef} className="review-document-scroll">
      {readSections(text).map(({ id, title, body }) => <section key={id} data-review-section={id} className="review-document-section">
        <h3><button type="button" aria-current={selected?.id === id ? 'location' : undefined} onClick={() => onLocate(id)}>
          <span className="review-section-number">{id}</span><span>{title}</span><Crosshair size={15} aria-hidden="true" />
        </button></h3>
        <SectionBody body={body} />
      </section>)}
    </div> : <div className="review-document-draft">
      <textarea aria-label="编辑答题卡需求 Markdown" value={draft} onChange={(event) => setDraft(event.target.value)} />
      {error && <p role="alert">{error}</p>}
      <div className="review-draft-actions"><button type="button" onClick={() => { setDraft(undefined); setError('') }}>取消</button><button type="button" onClick={saveDraft}>保存本机草稿</button></div>
    </div>}
  </aside>
}

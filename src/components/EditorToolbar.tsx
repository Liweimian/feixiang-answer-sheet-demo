import { useEffect, useRef, useState } from 'react'
import { MetisButton } from '@yuanfudao/metis-web-component'
import { ChevronDown, ChevronLeft, ChevronRight, Download, Eye, Link2, ListChecks, MoreHorizontal, Save, Share2 } from 'lucide-react'
import type { ExamPaper } from '../features/answer-sheet/types'

interface EditorToolbarProps {
  paper: ExamPaper
  draftVersion: number
  publishedVersion?: number
  saving: boolean
  savedAt: string
  backLabel?: string
  canUndo: boolean
  canRedo: boolean
  onBack: () => void
  onUndo: () => void
  onRedo: () => void
  onPreview: () => void
  onSave: () => void
  onPreflight: () => void
  downloading: boolean
  onShareToSchool: () => void
  onDownload: () => void
  onDownloadAnnotated: () => void
  onAnswers: () => void
  hasAnswerBlocks: boolean
  fromPaper: boolean
  originalPaperOpen: boolean
  onOriginalPaper: () => void
  onUploadedOriginal?: () => void
  onLinkOriginal?: () => void
  onStageSubjectChange: (stage: string, subject: string) => void
}

export function EditorToolbar(props: EditorToolbarProps) {
  const currentStage = props.paper.grade.includes('高中') || props.paper.grade.startsWith('高') ? '高中' : props.paper.grade.includes('初中') || props.paper.grade.startsWith('初') ? '初中' : '小学'
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!moreMenuOpen) return
    const close = (event: PointerEvent) => { if (!moreMenuRef.current?.contains(event.target as Node)) setMoreMenuOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMoreMenuOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape) }
  }, [moreMenuOpen])
  const [subjectMenuOpen, setSubjectMenuOpen] = useState(false)
  const [menuStage, setMenuStage] = useState(currentStage)
  const subjectMenuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!subjectMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!subjectMenuRef.current?.contains(event.target as Node)) setSubjectMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [subjectMenuOpen])
  const subjects = menuStage === '小学' ? ['语文', '数学', '英语', '科学', '道德与法治'] : ['语文', '数学', '英语', '物理', '化学', '生物', '历史', '地理', '道德与法治']
  return (
    <section className="editor-toolbar editor-toolbar-compact">
      <div className="editor-title-row">
        <button type="button" className="editor-back-link" onClick={props.onBack}><ChevronLeft size={16} />{props.backLabel ?? '返回首页'}</button>
        <div className="editor-paper-title">
          <strong>{props.paper.title}</strong>
        </div>
        {!props.fromPaper && <div className="editor-stage-subject" ref={subjectMenuRef}>
          <button type="button" className="editor-stage-subject-trigger" aria-label="切换学段和学科" aria-expanded={subjectMenuOpen} onClick={() => { setMenuStage(currentStage); setSubjectMenuOpen((open) => !open) }}>{currentStage} / {props.paper.subject}<ChevronDown size={15} /></button>
          {subjectMenuOpen && <div className="editor-stage-subject-menu">
            <div className="editor-stage-options">{['小学', '初中', '高中'].map((stage) => <button type="button" key={stage} className={menuStage === stage ? 'active' : ''} onClick={() => setMenuStage(stage)}>{stage}<ChevronRight size={15} /></button>)}</div>
            <div className="editor-subject-options">{subjects.map((subject) => <button type="button" key={subject} className={menuStage === currentStage && props.paper.subject === subject ? 'active' : ''} onClick={() => { props.onStageSubjectChange(menuStage, subject); setSubjectMenuOpen(false) }}>{subject}</button>)}</div>
          </div>}
        </div>}
        <div className="toolbar-spacer" />
        {props.onUploadedOriginal && <MetisButton type="bordered" icon={<Eye size={16} />} onClick={props.onUploadedOriginal}>查看原卷</MetisButton>}
        {props.onLinkOriginal && <MetisButton type="bordered" icon={<Link2 size={16} />} onClick={props.onLinkOriginal}>关联原卷</MetisButton>}
        {!props.fromPaper && <MetisButton data-review-anchor="9" type="bordered" icon={<ListChecks size={16} />} disabled={!props.hasAnswerBlocks} onClick={props.onAnswers}>设置答案</MetisButton>}
        <MetisButton data-review-anchor="10" type="bordered" icon={<Eye size={16} />} onClick={props.onPreview}>预览</MetisButton>
        {props.fromPaper && <MetisButton data-review-anchor="9" type={props.originalPaperOpen ? 'primary' : 'bordered'} icon={<Eye size={16} />} onClick={props.onOriginalPaper}>查看原卷</MetisButton>}
        <MetisButton className="editor-save-button" type="primary" icon={<Save size={16} />} loading={props.saving} onClick={props.onSave}>保存</MetisButton>
        {props.fromPaper ? <div className="editor-more-actions" ref={moreMenuRef}>
          <MetisButton type="bordered" icon={<MoreHorizontal size={16} />} aria-haspopup="menu" aria-expanded={moreMenuOpen} onClick={() => setMoreMenuOpen((open) => !open)}>更多</MetisButton>
          {moreMenuOpen && <div className="record-more-menu" role="menu">
            <button type="button" role="menuitem" disabled={props.downloading} onClick={() => { setMoreMenuOpen(false); props.onDownload() }}><Download size={16} />{props.downloading ? '下载中…' : '下载'}</button>
            <button type="button" role="menuitem" onClick={() => { setMoreMenuOpen(false); props.onShareToSchool() }}><Share2 size={16} />共享到校本库</button>
          </div>}
        </div> : <MetisButton type="bordered" icon={<Download size={16} />} loading={props.downloading} onClick={props.onDownload}>下载</MetisButton>}
      </div>
    </section>
  )
}

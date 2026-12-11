import { useEffect, useRef, useState } from 'react'
import { MetisButton, MetisDialog, MetisMessage } from '@yuanfudao/metis-web-component'
import { Download, Minus, Plus, RefreshCw } from 'lucide-react'
import { validateSourcePaper } from '../features/answer-sheet/sourcePaperFile'

interface SourcePaperPreviewDialogProps {
  file?: File
  onClose: () => void
  onReplace?: (file: File) => void
}

export function SourcePaperPreviewDialog({ file, onClose, onReplace }: SourcePaperPreviewDialogProps) {
  const [url, setUrl] = useState('')
  const [html, setHtml] = useState('')
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(100)
  const [busy, setBusy] = useState(false)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const input = useRef<HTMLInputElement>(null)
  const dragCleanup = useRef<() => void>(() => {})
  const currentFile = useRef(file)
  currentFile.current = file
  useEffect(() => () => dragCleanup.current(), [])
  useEffect(() => {
    setZoom(100)
    setPosition({ x: 0, y: 0 })
    setHtml('')
    setError('')
    if (!file) return
    const nextUrl = URL.createObjectURL(file)
    setUrl(nextUrl)
    let active = true
    if (/\.docx$/i.test(file.name)) {
      void import('mammoth').then(async (mammoth) => mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }))
        .then((result) => { if (active) setHtml(result.value || '<p>该文档没有可显示的内容。</p>') })
        .catch(() => { if (active) setError('Word 文件无法打开，请点击更换原卷重新选择文件。') })
    } else if (/\.pdf$/i.test(file.name)) {
      void validateSourcePaper(file).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : '原卷无法打开，请更换文件') })
    } else setError('此文件不支持在线预览，请更换为 PDF 或 DOCX 文件。')
    return () => { active = false; URL.revokeObjectURL(nextUrl) }
  }, [file])

  return <MetisDialog open={Boolean(file)} title={<div style={{ cursor: 'move', paddingRight: 28 }} onPointerDown={(event) => {
    if (event.button !== 0) return
    event.preventDefault()
    dragCleanup.current()
    const start = { ...position }
    const x = event.clientX, y = event.clientY
    const move = (pointer: PointerEvent) => setPosition({ x: Math.max(-window.innerWidth / 2 + 100, Math.min(window.innerWidth / 2 - 100, start.x + pointer.clientX - x)), y: Math.max(-60, Math.min(window.innerHeight - 180, start.y + pointer.clientY - y)) })
    const finish = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', finish) }
    dragCleanup.current = finish
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }}>{file?.name ?? '原卷'}</div>} style={{ transform: `translate(${position.x}px, ${position.y}px)` }} width={900} footer={<MetisButton type="bordered" icon={<Download size={15} />} onClick={() => {
    if (!url || !file) return
    const link = document.createElement('a'); link.href = url; link.download = file.name; link.click()
  }}>下载原卷</MetisButton>} onCancel={onClose}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
      <MetisButton type="bordered" aria-label="缩小原卷" disabled={zoom <= 50} icon={<Minus size={15} />} onClick={() => setZoom((value) => Math.max(50, value - 25))} />
      <span aria-live="polite">{zoom}%</span>
      <MetisButton type="bordered" aria-label="放大原卷" disabled={zoom >= 200} icon={<Plus size={15} />} onClick={() => setZoom((value) => Math.min(200, value + 25))} />
      {onReplace && <MetisButton style={{ marginLeft: 'auto' }} type="bordered" loading={busy} icon={<RefreshCw size={15} />} onClick={() => input.current?.click()}>更换原卷</MetisButton>}
    </div>
    <input ref={input} type="file" accept=".pdf,.docx" hidden onChange={(event) => {
      const next = event.currentTarget.files?.[0]; event.currentTarget.value = ''
      if (!next || !onReplace || busy) return
      const original = file
      setBusy(true)
      void validateSourcePaper(next).then(() => {
        if (currentFile.current === original) { onReplace(next); MetisMessage.success('已更换原卷') }
      }).catch((reason) => MetisMessage.error(reason instanceof Error ? reason.message : '文件读取失败，请重新选择')).finally(() => setBusy(false))
    }} />
    <div className="record-source-preview">
      {error ? <p role="alert">{error}</p> : url && /\.pdf$/i.test(file?.name ?? '') ? <iframe key={`${url}-${zoom}`} src={`${url}#zoom=${zoom}`} title={file?.name} />
        : html ? <iframe title={file?.name} sandbox="" srcDoc={`<!doctype html><html><head><style>body{font-family:sans-serif;padding:24px;zoom:${zoom / 100};overflow-wrap:anywhere}img,table{max-width:100%}</style></head><body>${html}</body></html>`} />
        : <div className="record-source-fallback">正在读取原卷内容…</div>}
    </div>
  </MetisDialog>
}

/** Validate a local source document before replacing the current association. */
export async function validateSourcePaper(file: File): Promise<void> {
  if (!/\.(pdf|docx)$/i.test(file.name)) throw new Error('仅支持 PDF 或 Word（DOCX）文件，请重新选择')
  if (!file.size) throw new Error('文件为空，请重新选择')
  if (/\.pdf$/i.test(file.name)) {
    const [{ getDocument, GlobalWorkerOptions }, { default: worker }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
    GlobalWorkerOptions.workerSrc = worker
    const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
    try {
      const pdf = await task.promise
      const page = await pdf.getPage(1)
      await page.getOperatorList()
    } catch { throw new Error('PDF 无法打开，文件可能损坏或受密码保护，请重新选择') }
    finally { await task.destroy() }
  } else {
    try {
      const mammoth = await import('mammoth')
      await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
    } catch { throw new Error('Word 文件无法打开，请选择有效的 DOCX 文件') }
  }
}

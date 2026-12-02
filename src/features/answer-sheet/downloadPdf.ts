const paperSizes = {
  a4: [210, 297],
  a3: [420, 297],
  '8k': [270, 390],
  '16k': [195, 270],
} as const

// html2canvas handles linear gradients but skips repeating ones.
function expandPrintPatterns(page: HTMLElement) {
  const patterns = page.querySelectorAll<HTMLElement>(
    '.barcode-lines, .header-barcode-lines, .slot-style-tian i, .slot-style-mi i, .slot-style-four-line i, .forbidden-area',
  )
  for (const element of patterns) {
    const { backgroundImage } = getComputedStyle(element)
    element.style.backgroundImage = backgroundImage.replace(/repeating-linear-gradient\(((?:[^()]|\([^()]*\))*)\)/g, (original, body: string) => {
      const [direction, ...ranges] = body.split(/,(?![^()]*\))/)
      const stops = ranges.map((range) => range.trim().match(/^(.+?)\s+(\d+(?:\.\d+)?)px$/))
      const period = Number(stops[stops.length - 1]?.[2])
      if (!period || stops.some((stop) => !stop)) return original

      const length = direction.trim() === '90deg' ? element.offsetWidth
        : ['0deg', '180deg', 'to bottom'].includes(direction.trim()) ? element.offsetHeight
        : Math.hypot(element.offsetWidth, element.offsetHeight)
      const colors = Array.from({ length: Math.ceil(length / period) }, (_, index) =>
        stops.flatMap((stop) => {
          const [, color, start] = stop!
          return [`${color} ${index * period + Number(start)}px`]
        }),
      ).flat()
      return colors.length ? `linear-gradient(${direction}, ${colors.join(', ')})` : original
    })
  }
}

export async function downloadAnswerSheetPdf(source: HTMLElement, title: string) {
  const preview = source.cloneNode(true) as HTMLElement
  preview.classList.add('pdf-export-pages')
  const pages = Array.from(preview.querySelectorAll<HTMLElement>('.answer-paper'))
  if (!pages.length) throw new Error('No answer sheet pages to export')

  const [{ default: rasterize }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ])

  preview.inert = true
  document.body.append(preview)
  try {
    await document.fonts.ready
    let pdf: InstanceType<typeof jsPDF> | undefined
    for (const page of pages) {
      const key = Object.keys(paperSizes).find((size) => page.classList.contains(`paper-size-${size}`)) as keyof typeof paperSizes | undefined
      const [width, height] = paperSizes[key ?? 'a4']
      const format = [width, height]
      const orientation = width > height ? 'landscape' : 'portrait'
      if (pdf) pdf.addPage(format, orientation)
      else pdf = new jsPDF({ unit: 'mm', format, orientation, compress: true })

      expandPrintPatterns(page)
      const canvas = await rasterize(page, { scale: 300 / 96, backgroundColor: '#fff', useCORS: true, logging: false })
      try {
        pdf.addImage(canvas, 'PNG', 0, 0, width, height)
      } finally {
        canvas.width = canvas.height = 0
      }
    }
    const filename = title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.pdf$/i, '') || '答题卡'
    pdf?.save(`${filename}.pdf`)
  } finally {
    preview.remove()
  }
}

import type { HeaderLayout, HeaderModule, HeaderTemplateId } from '../features/answer-sheet/types'

export interface HeaderTemplateCatalogItem {
  id: HeaderTemplateId
  name: string
  shortName: string
  evidenceLabel: string
  description: string
  layout: HeaderLayout
}

const module = (value: HeaderModule): HeaderModule => value

export const headerTemplateCatalog: HeaderTemplateCatalogItem[] = [
  {
    id: 'daily-quiz',
    name: '日常测验表头',
    shortName: '日常测验',
    evidenceLabel: '飞象默认',
    description: '学号、姓名、年级班级与二维码的轻量表头。',
    layout: {
      preset: 'quiz',
      templateId: 'daily-quiz',
      templateName: '日常测验表头',
      evidence: 'product-default',
      evidenceLabel: '飞象默认',
      sourceNote: '适用于校内日常测验，可继续通过左侧考生信息开关调整字段。',
      customized: false,
      height: 66,
      continuationHeight: 50,
      continuationFields: ['学号', '姓名', '班级'],
      modules: [],
    },
  },
  {
    id: 'beijing-exam-reference',
    name: '北京初中学考参考表头',
    shortName: '北京参考',
    evidenceLabel: '官方样例结构',
    description: '依据北京教育考试院公开答题卡样例抽象，保留学校、姓名、准考证号、须知、条码和缺考标记。',
    layout: {
      preset: 'exam',
      templateId: 'beijing-exam-reference',
      templateName: '北京初中学考参考表头',
      evidence: 'official-sample',
      evidenceLabel: '官方样例结构',
      sourceNote: '依据北京教育考试院 2022–2024 公开样例抽象；不是官方印刷原文件。',
      customized: false,
      height: 214,
      continuationHeight: 54,
      continuationFields: ['姓名', '准考证号'],
      modules: [
        module({ id: 'bj-title', kind: 'title', label: '考试标题', x: 0, y: 0, width: 100, height: 14, minWidth: 45, minHeight: 10 }),
        module({ id: 'bj-identity', kind: 'identity', label: '考生信息', x: 0, y: 15, width: 62, height: 15, minWidth: 38, minHeight: 12, fields: ['学校名称', '姓名'], variant: 'lines' }),
        module({ id: 'bj-number', kind: 'candidate-number', label: '准考证号格', x: 62, y: 15, width: 38, height: 15, minWidth: 28, minHeight: 12, fields: ['准考证号'], variant: 'boxes', protected: true }),
        module({ id: 'bj-notice', kind: 'notice', label: '考生须知', x: 0, y: 30, width: 62, height: 55, minWidth: 38, minHeight: 34, variant: 'detailed' }),
        module({ id: 'bj-barcode', kind: 'barcode', label: '条形码粘贴处', x: 62, y: 30, width: 38, height: 70, minWidth: 26, minHeight: 32, protected: true }),
        module({ id: 'bj-fill', kind: 'fill-sample', label: '填涂要求', x: 0, y: 85, width: 31, height: 15, minWidth: 25, minHeight: 10, variant: 'beijing-footer', protected: true }),
        module({ id: 'bj-absence', kind: 'absence-mark', label: '缺考标记', x: 31, y: 85, width: 31, height: 15, minWidth: 18, minHeight: 10, variant: 'beijing-footer', protected: true }),
      ],
    },
  },
]

export const examHeaderTemplates = headerTemplateCatalog.filter((item) => item.layout.preset === 'exam')

export function instantiateHeaderTemplate(id: HeaderTemplateId): HeaderLayout {
  const template = headerTemplateCatalog.find((item) => item.id === id) ?? headerTemplateCatalog.find((item) => item.id === 'beijing-exam-reference')!
  return {
    ...template.layout,
    continuationFields: [...template.layout.continuationFields],
    modules: template.layout.modules.map((item) => ({ ...item, fields: item.fields ? [...item.fields] : undefined })),
    hiddenItemIds: [],
  }
}

export function cloneHeaderLayout(header: HeaderLayout): HeaderLayout {
  return {
    ...header,
    continuationFields: [...header.continuationFields],
    modules: header.modules.map((item) => ({ ...item, fields: item.fields ? [...item.fields] : undefined })),
    hiddenItemIds: [...(header.hiddenItemIds ?? [])],
  }
}

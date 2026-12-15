export type FlowStage = 'source' | 'parsing' | 'editor'
export type SourceKind = 'library' | 'upload' | 'template' | 'blank'
export type CardMode = 'smart' | 'standard'
export type TemplateOrigin = 'system' | 'school' | 'personal'
export type TemplateCategory = 'recommended' | 'standard' | 'subject' | 'blank'
export type ReviewMode = 'online' | 'manual' | 'mixed'
export type CardStyle = 'answer-only' | 'question-answer'
export type PaperSize = 'A4' | 'A3' | '8K' | '16K'
export type PrintSide = 'single' | 'double'
export type PaperColumns = 1 | 2 | 3
export type CandidateNumberLayout = 'fill' | 'barcode' | 'handwrite'
export type CandidateNumberType = '准考证号' | '学籍号' | '学号' | '考号'
export type IdentityField = '学校' | '姓名' | '班级' | '学号' | '准考证号'
export type ObjectiveLayout = 'horizontal' | 'vertical' | 'merged'
export type LineStyle = 'solid' | 'dashed'
export type NoticeStyle = 'daily' | 'exam'
export type QuestionNumberOrder = 'within-major-continuous' | 'whole-paper-continuous'
export type ObjectiveSortMode = 'number-vertical-option-horizontal' | 'number-horizontal-option-vertical' | 'number-horizontal-option-horizontal'
export type SubjectiveAnswerStyle = 'blank' | 'lines'
export type SlashScoreStyle = 'slash' | 'slash-deduct'
export type ManualScoreStyle = 'handwrite' | SlashScoreStyle
export type HeaderPreset = 'quiz' | 'exam'
export type HeaderTemplateId = 'daily-quiz' | 'exam-general' | 'beijing-exam-reference' | 'shenzhen-exam-reference-a' | 'shenzhen-exam-reference-b' | 'guangzhou-exam-reference'
export type HeaderEvidence = 'product-default' | 'official-sample' | 'official-rules' | 'reference-layout'
export type HeaderModuleKind = 'title' | 'identity' | 'candidate-number' | 'barcode' | 'notice' | 'fill-sample' | 'absence-mark'
export type ResponseStyle = 'lines' | 'grid' | 'squares' | 'composition' | 'tian' | 'mi' | 'four-line' | 'bracket' | 'square' | 'blank'
export type FillSlotStyle = 'lines' | 'bracket' | 'squares' | 'composition' | 'tian' | 'mi' | 'four-line'
export type SubquestionNumberStyle = 'paren' | 'circle' | 'plain' | 'chinese'
export interface FillSlotSetting {
  style: FillSlotStyle
  count?: number
  widthPercent?: number
}
export type ContentElement = 'table' | 'formula' | 'image'
export interface FloatingContentObject {
  id: string
  kind: 'image' | 'table'
  x: number
  y: number
  width: number
  height: number
  rows?: number
  columns?: number
  squareCells?: boolean
  cells?: string[]
}
export type AnswerBlockKind =
  | 'objective'
  | 'short-answer'
  | 'essay'
  | 'mixed'
  | 'forbidden'
  | 'drawing'
  | 'table'
  | 'notice'
  | 'response-area'
  | 'section-title'

export const questionBlockKinds: AnswerBlockKind[] = [
  'objective',
  'short-answer',
  'essay',
  'mixed',
  'drawing',
  'table',
]

export function isQuestionBlockKind(kind: AnswerBlockKind): boolean {
  return questionBlockKinds.includes(kind)
}

export function isAnswerableBlock(block: AnswerBlock): boolean {
  return block.kind !== 'essay' && isQuestionBlockKind(block.kind) && Boolean(block.range || block.questionGroupDraft)
}

export interface PaperSection {
  id: string
  title: string
  range: string
  questionCount: number
  score: number
  answerKind: AnswerBlockKind
  confidence: number
}

export interface ExamPaper {
  id: string
  title: string
  subtitle: string
  region: string
  grade: string
  subject: string
  examType: string
  durationMinutes: number
  score: number
  sourceLabel: string
  disclaimer: string
  sections: PaperSection[]
}

export interface AnswerBlock {
  id: string
  sectionId?: string
  page: number
  title: string
  range?: string
  score?: number
  questionScores?: Record<string, number>
  questionPrefixes?: Record<string, string>
  partialCreditScores?: Record<string, number>
  questionGroupType?: 'normal' | 'bonus'
  questionGroupDraft?: QuestionGroupDraft
  kind: AnswerBlockKind
  height: number
  canvasX?: number
  canvasY?: number
  canvasWidth?: number
  lineCount?: number
  answerSlotCounts?: number[]
  answerSlotNumbers?: number[][]
  answerSlotLabels?: string[][]
  answerBlankLabels?: Record<string, string>
  answerSlotNumberStyles?: SubquestionNumberStyle[]
  answerSlotSettings?: Record<string, FillSlotSetting>
  questionLineCounts?: Record<string, number>
  questionResponseStyles?: Record<string, 'blank' | 'lines' | 'grid'>
  answerVariant?: 'fill' | 'solution'
  wordCount?: number
  optionCount?: number
  objectiveMode?: 'single' | 'multiple' | 'judge'
  objectiveAnswers?: Record<string, string[]>
  referenceAnswers?: Record<string, string>
  itemsPerColumn?: number
  objectiveLayout?: ObjectiveLayout
  writingLayout?: 'choose-one' | 'separate'
  lineStyle?: LineStyle
  responseStyle?: ResponseStyle
  answerAreaOverride?: boolean
  preserveAnswerAreaHeight?: boolean
  leadingBlankLines?: number
  contentText?: string
  answerRichText?: string
  contentElements?: ContentElement[]
  floatingObjects?: FloatingContentObject[]
  textBold?: boolean
  textItalic?: boolean
  textUnderline?: boolean
  textScript?: 'normal' | 'sub' | 'super'
  textAlign?: 'left' | 'center' | 'right'
  fontSize?: 'small' | 'medium' | 'large'
  lineSpacing?: 'compact' | 'normal' | 'loose'
  contentBoxWidth?: number
  contentBoxHeight?: number
  showScore: boolean
  showQuestionCount?: boolean
  showUnitScore?: boolean
  showScoreBox?: boolean
  manualScoreStyle?: ManualScoreStyle
  allowHalfScore?: boolean
  scoreStep?: number
  userInserted?: boolean
  borderStyle?: 'bordered' | 'borderless'
  borderTopVisible?: boolean
  borderBottomVisible?: boolean
  headerDividerVisible?: boolean
  locked?: boolean
  hint?: string
  mergedParts?: AnswerBlock[]
  mixedGroup?: boolean
}

export type QuestionGroupType = 'single' | 'multiple' | 'judge' | 'fill' | 'solution' | 'essay' | 'comprehensive'

export interface QuestionGroupDraft {
  title: string
  type: QuestionGroupType
  groupType: 'normal' | 'bonus'
  startNumber: number
  questionCount: number
  totalScore: number
  optionCount: number
  items: QuestionGroupItemDraft[]
}

export interface QuestionGroupItemDraft {
  number: number
  score: number
  blankCount: number
  blankScores?: number[]
  blankStyles?: FillSlotStyle[]
  fillStyle: FillSlotStyle
  lineCount: number
  subquestionCount: number
  subquestionScores?: number[]
  subquestionDefaultScore?: number
  subquestionTypes?: Array<Exclude<QuestionGroupType, 'comprehensive'> | undefined>
  subquestionBlankCounts?: number[]
  subquestionBlankScores?: number[][]
  subquestionFillStyles?: FillSlotStyle[]
  subquestionOptionCounts?: number[]
  subquestionPartialScores?: number[]
  partialScore?: number
  optionCount: number
  answer: string
}

export interface AnswerSheetSettings {
  reviewMode: ReviewMode
  cardStyle: CardStyle
  paperSize: PaperSize
  printSide: PrintSide
  frontColumns: PaperColumns
  backColumns: PaperColumns
  candidateNumberLayouts: CandidateNumberLayout[]
  candidateNumberType: CandidateNumberType
  candidateNumberDigits: number
  identityFields: IdentityField[]
  showHeaderNotice?: boolean
  showFillSample?: boolean
  showNotice: boolean
  noticeStyle: NoticeStyle
  questionNumberOrder: QuestionNumberOrder
  objectiveSortMode: ObjectiveSortMode
  objectiveMerge: boolean
  subjectiveMerge: boolean
  subjectiveAnswerStyle: SubjectiveAnswerStyle
  subjectiveLineHeight: number
  showHeaderDivider?: boolean
  fillBlankManualGrading?: boolean
  subjectiveManualGrading?: boolean
  manualScoreStyle?: ManualScoreStyle
  allowHalfScore?: boolean
  noticeText: string
  showFooter: boolean
  footerText: string
  linkedPaperId: string
}

export interface HeaderModule {
  id: string
  kind: HeaderModuleKind
  label: string
  x: number
  y: number
  width: number
  height: number
  minWidth: number
  minHeight: number
  fields?: string[]
  digitCount?: number
  variant?: 'lines' | 'boxes' | 'compact' | 'detailed' | 'general-identity' | 'general-omr' | 'general-compact' | 'beijing-footer' | 'shenzhen-a' | 'shenzhen-a-boxes' | 'shenzhen-b' | 'guangzhou' | 'guangzhou-identity' | 'guangzhou-room' | 'guangzhou-seat'
  protected?: boolean
}

export interface HeaderLayout {
  preset: HeaderPreset
  templateId: HeaderTemplateId
  templateName: string
  evidence: HeaderEvidence
  evidenceLabel: string
  sourceNote: string
  customized: boolean
  height: number
  continuationHeight: number
  continuationFields: string[]
  modules: HeaderModule[]
  hiddenItemIds?: string[]
}

export interface RulePack {
  id: string
  name: string
  shortName: string
  description: string
  evidenceLabel: string
  paperSize: 'A4' | 'A3' | '8K'
  pageCount: number
  identityFields: string[]
  lockedZones: string[]
  subjectScope: string
}

export interface AnswerSheetDocument {
  paper: ExamPaper
  blocks: AnswerBlock[]
  settings: AnswerSheetSettings
  header: HeaderLayout
  mode: CardMode
  rulePackId: string
  templateId: string
  pageCount: number
}

export interface AnswerSheetTemplate {
  id: string
  name: string
  description: string
  origin: TemplateOrigin
  category: TemplateCategory
  featured?: boolean
  tags: string[]
  paperSize: PaperSize
  columns: 1 | 2 | 3
  identityMode: 'barcode' | 'candidate-number' | 'both'
  highlights: string[]
  document: AnswerSheetDocument
}

export type CheckSeverity = 'pass' | 'warning' | 'blocking'

export interface PreflightCheck {
  id: string
  label: string
  detail: string
  severity: CheckSeverity
  blockId?: string
  fixable?: boolean
}

export interface ParseResult {
  sectionCount: number
  objectiveCount: number
  subjectiveCount: number
  totalScore: number
  needsReview: Array<{
    id: string
    label: string
    detail: string
  }>
}

export interface PublishedVersion {
  version: number
  publishedAt: string
  referencedExamCount: number
  snapshot: AnswerSheetDocument
}

export type DraftSnapshot = AnswerSheetDocument

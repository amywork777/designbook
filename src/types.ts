// Core data model: Notebook > Pages > Blocks.
// A page is a bounded canvas (fixed logical size, like a Keynote slide).
// Blocks are freely positioned content of a specific kind.

export const PAGE_W = 1280
export const PAGE_H = 800

export type StageKind =
  | 'context'
  | 'requirements'
  | 'sketch'
  | 'planning'
  | 'cad'
  | 'fea'
  | 'cam'
  | 'other'

export const STAGE_LABELS: Record<StageKind, string> = {
  context: 'Context',
  requirements: 'Requirements',
  sketch: 'Sketch',
  planning: 'Planning Doc',
  cad: 'CAD',
  fea: 'FEA',
  cam: 'CAM',
  other: 'Page',
}

export type BlockKind =
  | 'note'
  | 'image'
  | 'datasheet'
  | 'sketch'
  | 'calc'
  | 'test'
  | 'reference'
  | 'supplier'
  | 'aiqa'
  | 'planningdoc'
  | 'cad'
  | 'fea'
  | 'cam'

export interface BlockMeta {
  label: string
  icon: string
  hint: string
}

export const BLOCK_META: Record<BlockKind, BlockMeta> = {
  note: { label: 'Note', icon: '📝', hint: 'Free-form text, reasoning, decisions' },
  image: { label: 'Image / Photo', icon: '📷', hint: 'Photo of a part, whiteboard, napkin sketch' },
  datasheet: { label: 'Datasheet', icon: '📄', hint: 'Component datasheet with key parameters' },
  sketch: { label: 'Sketch', icon: '✏️', hint: 'FBD, rough geometry, forces, dimensions' },
  calc: { label: 'Calculation', icon: '🧮', hint: 'Hand calc or quick sizing math' },
  test: { label: 'Test Result', icon: '🧪', hint: 'Measured data from a test' },
  reference: { label: 'Reference Design', icon: '📐', hint: 'Existing part or design to match' },
  supplier: { label: 'Supplier Link', icon: '🔗', hint: 'McMaster, Misumi, DigiKey part' },
  aiqa: { label: 'AI Q&A', icon: '💬', hint: 'A clarifying question and your answer, captured' },
  planningdoc: { label: 'Planning Doc', icon: '🗂️', hint: 'Structured spec synthesized by AI' },
  cad: { label: 'CAD Preview', icon: '🧊', hint: 'Generated geometry with iteration history' },
  fea: { label: 'FEA Result', icon: '🌡️', hint: 'Simulation snapshot and interpretation' },
  cam: { label: 'CAM / Toolpath', icon: '🛠️', hint: 'Machining parameters and G-code export' },
}

// Iteration entry for generated artifacts (CAD v1, v2, ...)
export interface Iteration {
  version: number
  status: 'final' | 'rejected' | 'draft'
  note: string
  createdAt: number
  // Real OpenSCAD source for this version (cad blocks). Absent on legacy/fea placeholders.
  scad?: string
  // Legacy placeholder-geometry seed (fea + pre-engine cad).
  seed?: number
}

export interface Comment {
  id: string
  author: string
  text: string
  createdAt: number
}

export interface Block {
  id: string
  kind: BlockKind
  x: number
  y: number
  w: number
  h: number
  title: string
  // Body text. For aiqa blocks: question and answer separated by '\n---\n'.
  body: string
  // Extra key:value parameters (datasheets, calcs) — one "key: value" per line in body works too;
  // props holds structured values the AI extracted or the user pinned.
  props?: Record<string, string>
  // Typed payload for engine-backed blocks (cad in P1; sketch/plan later).
  data?: import('./integration/block-data').BlockData
  iterations?: Iteration[]
  // Set when the user hand-edits a generated block after generation (deviation from spec).
  override?: boolean
  comments?: Comment[]
}

export interface Page {
  id: string
  title: string
  stage: StageKind
  blocks: Block[]
}

export interface ChatMsg {
  id: string
  role: 'ai' | 'user'
  text: string
  // if the AI message is a clarifying question, which page it relates to
  aboutPageId?: string
  createdAt: number
}

export interface Notebook {
  id: string
  title: string
  pages: Page[]
  chat: ChatMsg[]
  planningApproved: boolean
}

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 9)
}

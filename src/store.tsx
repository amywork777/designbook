import { createContext, useContext, useEffect, useReducer } from 'react'
import type { ReactNode } from 'react'
import type { Block, BlockKind, ChatMsg, Notebook, Page, StageKind } from './types'
import { uid, PAGE_W, PAGE_H, BLOCK_META, STAGE_LABELS } from './types'
import { seedNotebook } from './seed'

const LS_KEY = 'design-notebook-v1'

export type Action =
  | { type: 'set-notebook'; notebook: Notebook }
  | { type: 'reset-demo' }
  | { type: 'rename-notebook'; title: string }
  | { type: 'add-page'; stage: StageKind; afterId?: string }
  | { type: 'delete-page'; pageId: string }
  | { type: 'rename-page'; pageId: string; title: string }
  | { type: 'move-page'; pageId: string; toIndex: number }
  | { type: 'add-block'; pageId: string; kind: BlockKind; x?: number; y?: number; block?: Partial<Block> }
  | { type: 'update-block'; pageId: string; blockId: string; patch: Partial<Block>; manual?: boolean }
  | { type: 'delete-block'; pageId: string; blockId: string }
  | { type: 'add-comment'; pageId: string; blockId: string; text: string }
  | { type: 'add-chat'; msg: Omit<ChatMsg, 'id' | 'createdAt'> }
  | { type: 'set-approved'; approved: boolean }
  | {
      // Upsert a generated artifact: ensure a page of `stage` exists, then
      // create/update the first block of `kind` on it. For CAD, append a new
      // iteration instead of overwriting history.
      type: 'generate'
      stage: StageKind
      kind: BlockKind
      title: string
      body: string
      data?: import('./integration/block-data').BlockData
      addIteration?: { note: string }
    }

const DEFAULT_SIZE: Record<BlockKind, [number, number]> = {
  note: [360, 180],
  image: [360, 260],
  datasheet: [380, 280],
  sketch: [520, 380],
  calc: [340, 220],
  test: [380, 200],
  reference: [360, 200],
  supplier: [360, 140],
  aiqa: [380, 170],
  planningdoc: [720, 560],
  cad: [640, 460],
  fea: [600, 420],
  cam: [600, 360],
}

function clampBlock(b: Block): Block {
  const w = Math.min(Math.max(b.w, 120), PAGE_W - 16)
  const h = Math.min(Math.max(b.h, 70), PAGE_H - 16)
  return {
    ...b,
    w,
    h,
    x: Math.min(Math.max(b.x, 0), PAGE_W - w),
    y: Math.min(Math.max(b.y, 0), PAGE_H - h),
  }
}

function mapPage(nb: Notebook, pageId: string, fn: (p: Page) => Page): Notebook {
  return { ...nb, pages: nb.pages.map((p) => (p.id === pageId ? fn(p) : p)) }
}

function reducer(nb: Notebook, a: Action): Notebook {
  switch (a.type) {
    case 'set-notebook':
      return a.notebook
    case 'reset-demo':
      return seedNotebook()
    case 'rename-notebook':
      return { ...nb, title: a.title }
    case 'add-page': {
      const page: Page = { id: uid('pg_'), title: STAGE_LABELS[a.stage], stage: a.stage, blocks: [] }
      const idx = a.afterId ? nb.pages.findIndex((p) => p.id === a.afterId) + 1 : nb.pages.length
      const pages = [...nb.pages]
      pages.splice(idx, 0, page)
      return { ...nb, pages }
    }
    case 'delete-page':
      return { ...nb, pages: nb.pages.filter((p) => p.id !== a.pageId) }
    case 'rename-page':
      return mapPage(nb, a.pageId, (p) => ({ ...p, title: a.title }))
    case 'move-page': {
      const from = nb.pages.findIndex((p) => p.id === a.pageId)
      if (from < 0) return nb
      const pages = [...nb.pages]
      const [pg] = pages.splice(from, 1)
      pages.splice(Math.max(0, Math.min(a.toIndex, pages.length)), 0, pg)
      return { ...nb, pages }
    }
    case 'add-block': {
      const [w, h] = DEFAULT_SIZE[a.kind]
      const block: Block = clampBlock({
        id: uid('b_'),
        kind: a.kind,
        x: a.x ?? 60 + Math.random() * 80,
        y: a.y ?? 60 + Math.random() * 80,
        w,
        h,
        title: BLOCK_META[a.kind].label,
        body: '',
        ...a.block,
      })
      return mapPage(nb, a.pageId, (p) => ({ ...p, blocks: [...p.blocks, block] }))
    }
    case 'update-block':
      return mapPage(nb, a.pageId, (p) => ({
        ...p,
        blocks: p.blocks.map((b) => {
          if (b.id !== a.blockId) return b
          const generated = b.kind === 'cad' || b.kind === 'fea' || b.kind === 'cam' || b.kind === 'planningdoc'
          const contentEdit = a.patch.body !== undefined || a.patch.title !== undefined
          const override = b.override || (a.manual === true && generated && contentEdit)
          return clampBlock({ ...b, ...a.patch, override })
        }),
      }))
    case 'delete-block':
      return mapPage(nb, a.pageId, (p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== a.blockId) }))
    case 'add-comment':
      return mapPage(nb, a.pageId, (p) => ({
        ...p,
        blocks: p.blocks.map((b) =>
          b.id === a.blockId
            ? { ...b, comments: [...(b.comments ?? []), { id: uid('c_'), author: 'You', text: a.text, createdAt: Date.now() }] }
            : b,
        ),
      }))
    case 'add-chat':
      return { ...nb, chat: [...nb.chat, { ...a.msg, id: uid('m_'), createdAt: Date.now() }] }
    case 'set-approved':
      return { ...nb, planningApproved: a.approved }
    case 'generate': {
      let pages = [...nb.pages]
      let pi = pages.findIndex((p) => p.stage === a.stage)
      if (pi < 0) {
        pages.push({ id: uid('pg_'), title: STAGE_LABELS[a.stage], stage: a.stage, blocks: [] })
        pi = pages.length - 1
      }
      const page = pages[pi]
      const bi = page.blocks.findIndex((b) => b.kind === a.kind)
      const [w, h] = DEFAULT_SIZE[a.kind]
      let blocks: Block[]
      if (bi < 0) {
        blocks = [
          ...page.blocks,
          clampBlock({
            id: uid('b_'), kind: a.kind, x: 48, y: 64, w, h,
            title: a.title, body: a.body,
            props: { gen: a.body },
            data: a.data,
            iterations: a.addIteration
              ? [{ version: 1, status: 'draft', note: a.addIteration.note, createdAt: Date.now(), scad: a.data?.kind === 'cad' ? a.data.scad : undefined, seed: Math.floor(Math.random() * 1e6) }]
              : undefined,
          }),
        ]
      } else {
        blocks = page.blocks.map((b, i) => {
          if (i !== bi) return b
          const iterations = a.addIteration
            ? [
                ...(b.iterations ?? []),
                {
                  version: (b.iterations?.reduce((m, x) => Math.max(m, x.version), 0) ?? 0) + 1,
                  status: 'draft' as const,
                  note: a.addIteration.note,
                  createdAt: Date.now(),
                  scad: a.data?.kind === 'cad' ? a.data.scad : undefined,
                  seed: Math.floor(Math.random() * 1e6),
                },
              ]
            : b.iterations
          return { ...b, body: a.body, override: false, iterations, data: a.data ?? b.data, props: { ...b.props, gen: a.body } }
        })
      }
      pages = pages.map((p, i) => (i === pi ? { ...p, blocks } : p))
      return { ...nb, pages }
    }
    default:
      return nb
  }
}

function load(): Notebook {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw) as Notebook
  } catch {
    // fall through to seed
  }
  return seedNotebook()
}

const StoreCtx = createContext<{ nb: Notebook; dispatch: (a: Action) => void } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [nb, dispatch] = useReducer(reducer, undefined, load)
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(nb))
    } catch {
      // storage full or unavailable — app keeps working in memory
    }
  }, [nb])
  return <StoreCtx.Provider value={{ nb, dispatch }}>{children}</StoreCtx.Provider>
}

export function useStore() {
  const ctx = useContext(StoreCtx)
  if (!ctx) throw new Error('useStore outside provider')
  return ctx
}

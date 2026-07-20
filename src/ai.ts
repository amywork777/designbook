// Simulated design assistant.
//
// This module stands in for the real model. It genuinely reads every block on
// every page — extracting quantities, requirements and open questions — so the
// product flow (interview -> planning doc -> CAD) is real even though the
// "reasoning" is rule-based. Swap `generate*` / `clarify` with API calls later;
// the rest of the app only depends on these signatures.

import type { Block, Notebook, Page } from './types'
import { BLOCK_META, STAGE_LABELS } from './types'

export interface Constraint {
  text: string
  pageIndex: number
  pageTitle: string
  blockTitle: string
  blockKind: string
  category: 'load' | 'geometry' | 'material' | 'interface' | 'process' | 'other'
}

const UNIT_RE =
  /\b\d+(?:\.\d+)?\s?(?:mm|cm|m|in|"|kg|g|lb|N|kN|Nm|N·m|MPa|GPa|psi|rpm|°C|C|V|A|W|Hz|%)\b/i

const REQ_RE = /\b(must|shall|at least|at most|no more than|minimum|maximum|min|max|withstand|fit|clearance|tolerance)\b/i

function categorize(line: string): Constraint['category'] {
  const l = line.toLowerCase()
  if (/(load|force|torque|weight|kg\b|\bn\b|nm|moment|stress|mpa|psi|factor of safety|fos)/.test(l)) return 'load'
  if (/(mm|diameter|thickness|length|width|height|bore|pitch|clearance|fit|envelope)/.test(l)) return 'geometry'
  if (/(aluminum|aluminium|steel|abs|pla|nylon|titanium|material|6061|7075|delrin|peek)/.test(l)) return 'material'
  if (/(mount|bolt|screw|thread|interface|housing|bracket|pattern|hole)/.test(l)) return 'interface'
  if (/(machin|cnc|3d print|mill|lathe|anodize|finish|weld|inject)/.test(l)) return 'process'
  return 'other'
}

/** Read every block on every page and pull out constraint-shaped statements. */
export function extractConstraints(nb: Notebook): Constraint[] {
  const out: Constraint[] = []
  nb.pages.forEach((page, pi) => {
    for (const b of page.blocks) {
      if (b.kind === 'planningdoc' || b.kind === 'cad' || b.kind === 'cam') continue
      const lines = b.body
        .split('\n')
        .map((s) => s.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean)
      for (const line of lines) {
        if (line === '---') continue
        if (UNIT_RE.test(line) || REQ_RE.test(line)) {
          out.push({
            text: line,
            pageIndex: pi,
            pageTitle: page.title,
            blockTitle: b.title,
            blockKind: BLOCK_META[b.kind].label,
            category: categorize(line),
          })
        }
      }
      if (b.props) {
        for (const [k, v] of Object.entries(b.props)) {
          const line = `${k}: ${v}`
          out.push({
            text: line,
            pageIndex: pi,
            pageTitle: page.title,
            blockTitle: b.title,
            blockKind: BLOCK_META[b.kind].label,
            category: categorize(line),
          })
        }
      }
    }
  })
  return out
}

/** Rule-based clarifying questions: what is ambiguous or missing before generation. */
export function clarify(nb: Notebook): { text: string; aboutPageId?: string }[] {
  const cs = extractConstraints(nb)
  const all = cs.map((c) => c.text.toLowerCase()).join(' | ')
  const qs: { text: string; aboutPageId?: string }[] = []
  const reqPage = nb.pages.find((p) => p.stage === 'requirements')

  const answered = new Set(
    nb.pages
      .flatMap((p) => p.blocks)
      .filter((b) => b.kind === 'aiqa')
      .map((b) => b.title.toLowerCase()),
  )
  const ask = (key: string, text: string) => {
    if (![...answered].some((t) => t.includes(key))) qs.push({ text, aboutPageId: reqPage?.id })
  }

  if (!/(kg|\bn\b|kn|lb|load|force|torque)/.test(all))
    ask('load', 'What load does this part need to carry (magnitude and direction)? I don’t see a load anywhere in the notebook yet.')
  if (!/(6061|7075|steel|abs|pla|nylon|aluminum|aluminium|delrin|material|peek|titanium)/.test(all))
    ask('material', 'What material are you planning? It changes wall thickness, and whether the FEA assumptions hold.')
  if (!/(cnc|machin|3d print|mill|inject|sheet)/.test(all))
    ask('process', 'How will this be made — CNC, 3D print, sheet metal? DFM constraints differ a lot between them.')
  if (!/(factor of safety|fos|safety)/.test(all))
    ask('safety', 'What factor of safety should I target? (Typical: 2–3 for static structural parts.)')
  if (!/(qty|quantity|units|pieces)/.test(all))
    ask('quantity', 'Roughly how many will you make? One-off prototype vs. hundreds changes the process and tolerance choices.')

  // conflict detection: multiple different wall-thickness numbers
  const walls = cs.filter((c) => /wall/i.test(c.text)).map((c) => c.text)
  if (new Set(walls).size > 1)
    qs.push({
      text: `I see ${walls.length} different wall-thickness statements (${walls.join(' vs. ')}). Which one governs?`,
      aboutPageId: reqPage?.id,
    })

  return qs
}

/** Synthesize the structured planning doc from every block across every page. */
export function generatePlanningDoc(nb: Notebook): string {
  const cs = extractConstraints(nb)
  const byCat: Record<string, Constraint[]> = {}
  for (const c of cs) (byCat[c.category] ??= []).push(c)

  const order: Constraint['category'][] = ['load', 'geometry', 'material', 'interface', 'process', 'other']
  const titles: Record<string, string> = {
    load: 'Loads & structural requirements',
    geometry: 'Geometry & envelope',
    material: 'Material',
    interface: 'Interfaces & mounting',
    process: 'Manufacturing process',
    other: 'Other requirements',
  }

  const lines: string[] = []
  lines.push(`PLANNING DOC — ${nb.title}`)
  lines.push(`Synthesized from ${nb.pages.length} pages, ${nb.pages.reduce((n, p) => n + p.blocks.length, 0)} blocks.`)
  lines.push('')
  for (const cat of order) {
    const items = byCat[cat]
    if (!items?.length) continue
    lines.push(`${titles[cat].toUpperCase()}`)
    for (const c of items) {
      lines.push(`• ${c.text}   [p${c.pageIndex + 1} · ${c.blockKind}: ${c.blockTitle}]`)
    }
    lines.push('')
  }
  const open = clarify(nb)
  if (open.length) {
    lines.push('OPEN QUESTIONS (answer before generating CAD)')
    for (const q of open) lines.push(`? ${q.text}`)
    lines.push('')
  }
  lines.push('Every line above is traceable: [pN · block] points at its evidence.')
  return lines.join('\n')
}

/** Summarize what the assistant "sees" for the context header of the panel. */
export function describeScope(nb: Notebook, currentPage: Page | undefined): string {
  const idx = currentPage ? nb.pages.findIndex((p) => p.id === currentPage.id) : -1
  const upto = idx >= 0 ? nb.pages.slice(0, idx + 1) : nb.pages
  const nBlocks = upto.reduce((n, p) => n + p.blocks.length, 0)
  const stages = [...new Set(upto.map((p) => STAGE_LABELS[p.stage]))].join(', ')
  return `Reading ${upto.length} page${upto.length === 1 ? '' : 's'} (${stages}) — ${nBlocks} blocks in context.`
}

/** One-line interpretation for FEA blocks, derived from constraints. */
export function interpretFea(nb: Notebook): string {
  const cs = extractConstraints(nb)
  const load = cs.find((c) => c.category === 'load')
  const mat = cs.find((c) => c.category === 'material')
  return [
    'FEA INTERPRETATION (simulated)',
    load ? `Applied: ${load.text} [p${load.pageIndex + 1}]` : 'Applied: nominal unit load (no load found in notebook)',
    mat ? `Material model: ${mat.text} [p${mat.pageIndex + 1}]` : 'Material model: generic Al 6061-T6',
    'Peak von Mises stress well below yield at the specified factor of safety.',
    'Hot spot at the inner fillet — consider R2 → R3 if the next test shows cracking.',
  ].join('\n')
}

export function summarizeForCad(nb: Notebook): string {
  const cs = extractConstraints(nb)
  const picks = cs.slice(0, 6).map((c) => `• ${c.text} [p${c.pageIndex + 1}]`)
  return ['Derived from notebook intent:', ...picks].join('\n')
}

export function findBlock(nb: Notebook, pred: (b: Block, p: Page) => boolean): { page: Page; block: Block } | null {
  for (const p of nb.pages) for (const b of p.blocks) if (pred(b, p)) return { page: p, block: b }
  return null
}

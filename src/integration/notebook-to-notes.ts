import type { Notebook } from '../types'
import { extractConstraints } from '../ai'

/**
 * Build the free-text `notes` the engine consumes for generation. designbook is
 * multi-page; we flatten the notebook's intent into one prose block: the
 * approved plan, answered clarifications, cited constraints, then any remaining
 * free-form note/calc/test text.
 */
export function notebookToNotes(nb: Notebook): string {
  const parts: string[] = []
  const allBlocks = nb.pages.flatMap((p) => p.blocks)

  const plans = allBlocks.filter((b) => b.kind === 'planningdoc')
  const plan = plans[plans.length - 1]
  if (plan?.body.trim()) parts.push('APPROVED PLAN:\n' + plan.body.trim())

  const qas = allBlocks.filter((b) => b.kind === 'aiqa' && b.body.includes('\n---\n'))
  if (qas.length) {
    const lines = qas.map((b) => {
      const [q, a] = b.body.split('\n---\n')
      return `Q: ${q.trim()}\nA: ${(a ?? '').trim()}`
    })
    parts.push('ANSWERED QUESTIONS:\n' + lines.join('\n'))
  }

  const cs = extractConstraints(nb)
  if (cs.length) {
    const lines = cs.map((c) => `- ${c.text} [p${c.pageIndex + 1} · ${c.blockKind}: ${c.blockTitle}]`)
    parts.push('CONSTRAINTS FROM THE NOTEBOOK:\n' + lines.join('\n'))
  }

  const freeform = allBlocks
    .filter((b) => (b.kind === 'note' || b.kind === 'calc' || b.kind === 'test') && b.body.trim())
    .map((b) => `${b.title}: ${b.body.trim()}`)
  if (freeform.length) parts.push('NOTES:\n' + freeform.join('\n'))

  return parts.join('\n\n')
}

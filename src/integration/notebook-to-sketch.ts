import type { Notebook } from '../types'
import type { Requirements } from './block-data'
import { isSketchData, type SketchElement } from './block-data'
import { extractConstraints } from '../ai'
// Engine is untyped JS; toSketchJSON(elements, canvas, {requirements, reference}).
import { toSketchJSON } from '../engine/model.js'

// Notebook pages are PAGE_W x PAGE_H logical px; the engine treats 1px = 1mm.
const CANVAS = { width: 1280, height: 800 }

/** Map the notebook's extracted constraints onto the engine's 5 requirement fields. */
export function notebookRequirements(nb: Notebook): Requirements {
  const cs = extractConstraints(nb)
  const first = (cat: string) => cs.find((c) => c.category === cat)?.text
  const req: Requirements = {}
  const load = first('load')
  const material = first('material')
  const process = first('process')
  if (load) req.load = load
  if (material) req.material = material
  if (process) req.process = process
  const qty = cs.find((c) => /\b(qty|quantity|units|pieces|off)\b/i.test(c.text))?.text
  if (qty) req.quantity = qty
  return req
}

/** The first sketch block (across pages) that has drawn elements — the primary FBD. */
export function primarySketchElements(nb: Notebook): SketchElement[] {
  for (const p of nb.pages) {
    for (const b of p.blocks) {
      if (b.kind === 'sketch' && isSketchData(b.data) && b.data.elements.length) return b.data.elements
    }
  }
  return []
}

/**
 * Engine sketch JSON. Elements come from the primary FBD sketch block, if any
 * has been drawn; otherwise generation is driven by requirements + `notes` + images.
 */
export function notebookToSketch(nb: Notebook): unknown {
  return toSketchJSON(primarySketchElements(nb), CANVAS, { requirements: notebookRequirements(nb) })
}

/** Vision inputs: any block carrying an image data URL in props.src. Seed images are captions only → []. */
export function notebookImages(nb: Notebook): { src: string }[] {
  return nb.pages
    .flatMap((p) => p.blocks)
    .filter((b) => b.kind === 'image' && typeof b.props?.src === 'string' && b.props.src.startsWith('data:'))
    .map((b) => ({ src: b.props!.src }))
}

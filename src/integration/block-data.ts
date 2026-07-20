// Typed payloads carried on a Block alongside its text `body`. The engine is
// untyped JS; these interfaces describe the shapes designbook code relies on.
export interface Requirements {
  load?: string
  quantity?: string
  environment?: string
  material?: string
  process?: string
}

/** Real generated geometry: OpenSCAD source (compiled client-side to STL). */
export interface CadData {
  kind: 'cad'
  scad: string
  expectedSize?: [number, number, number]
}

/** One FBD element. Full per-variant field shapes live in the untyped engine
 *  (src/engine/canvas/SketchCanvas.jsx / model.js); designbook only relies on
 *  the `id` + `type` discriminant and passes the array through verbatim. */
export type SketchElement =
  | { id: string; type: 'rect'; x: number; y: number; w: number; h: number }
  | { id: string; type: 'circle'; cx: number; cy: number; r: number }
  | { id: string; type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { id: string; type: 'force'; x: number; y: number; dx: number; dy: number; magnitude: string }
  | { id: string; type: 'constraint'; kind: 'fixed' | 'pinned' | 'roller'; x: number; y: number }
  | { id: string; type: 'dimension'; x1: number; y1: number; x2: number; y2: number; value: string }
  | { id: string; type: 'text'; x: number; y: number; text: string }
  | { id: string; type: 'sticky'; x: number; y: number; text: string }
  | { id: string; type: 'pen'; points: [number, number][] }
  | { id: string; type: 'image'; name: string; x: number; y: number; w: number; h: number; src: string }

/** A free-body diagram captured in the sketch block. */
export interface SketchData {
  kind: 'sketch'
  elements: SketchElement[]
}

// Extended per phase: CadData (P1), SketchData (P2), PlanData (P3).
export type BlockData = CadData | SketchData

export function isCadData(d: BlockData | undefined): d is CadData {
  return !!d && d.kind === 'cad'
}

export function isSketchData(d: BlockData | undefined): d is SketchData {
  return !!d && d.kind === 'sketch'
}

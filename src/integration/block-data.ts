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

// Extended in P2 (SketchData) and P3 (PlanData).
export type BlockData = CadData

export function isCadData(d: BlockData | undefined): d is CadData {
  return !!d && d.kind === 'cad'
}

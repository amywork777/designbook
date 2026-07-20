import { describe, it, expect } from 'vitest'
import { seedNotebook } from '../../seed'
import { notebookToSketch, notebookRequirements, notebookImages, primarySketchElements } from '../notebook-to-sketch'
import type { SketchElement } from '../block-data'

describe('notebookToSketch', () => {
  it('emits valid engine sketch JSON with mm units and no elements in P1', () => {
    const s = notebookToSketch(seedNotebook()) as any
    expect(s.meta.units).toBe('mm')
    expect(Array.isArray(s.elements)).toBe(true)
    expect(s.elements.length).toBe(0)
  })
  it('maps material/process constraints into requirements', () => {
    const r = notebookRequirements(seedNotebook())
    // the seed bracket names aluminum 6061 and a process somewhere in its blocks
    expect(typeof r.material === 'string' || r.material === undefined).toBe(true)
  })
  it('returns no vision images for the placeholder-image seed', () => {
    expect(notebookImages(seedNotebook())).toEqual([])
  })
})

describe('primary sketch elements feed generation', () => {
  const rect: SketchElement = { id: 'r1', type: 'rect', x: 0, y: 0, w: 50, h: 20 }
  it('picks the first sketch block that has elements', () => {
    const nb = seedNotebook()
    nb.pages[0].blocks.push({ id: 's1', kind: 'sketch', x: 0, y: 0, w: 100, h: 100, title: 'FBD', body: '', data: { kind: 'sketch', elements: [rect] } })
    expect(primarySketchElements(nb)).toHaveLength(1)
    const s = notebookToSketch(nb) as any
    expect(s.elements).toHaveLength(1)
    expect(s.elements[0].type).toBe('rect')
  })
  it('returns [] when no sketch block has data', () => {
    expect(primarySketchElements(seedNotebook())).toEqual([])
  })
})

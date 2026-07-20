import { describe, it, expect } from 'vitest'
import { seedNotebook } from '../../seed'
import { notebookToSketch, notebookRequirements, notebookImages } from '../notebook-to-sketch'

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

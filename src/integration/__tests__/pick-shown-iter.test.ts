import { describe, it, expect } from 'vitest'
import { pickShownIter } from '../../pickShownIter'
import type { Iteration } from '../../types'

const it_ = (version: number, status: Iteration['status'], scad?: string): Iteration =>
  ({ version, status, note: '', createdAt: 0, ...(scad ? { scad } : { seed: 1 }) })

describe('pickShownIter', () => {
  it('returns the newest iteration when nothing is pinned', () => {
    const iters = [it_(1, 'rejected'), it_(2, 'final')]
    expect(pickShownIter(iters, null)?.version).toBe(2)
  })

  it('REGRESSION: a new real draft outranks an older "final" placeholder', () => {
    // Mirrors the seed: v3 is a fake 'final'; Generate CAD appends a real v4 draft.
    const iters = [
      it_(1, 'rejected'),
      it_(2, 'rejected'),
      it_(3, 'final'),          // seed placeholder, no scad
      it_(4, 'draft', 'cube(10);'), // freshly generated, real OpenSCAD
    ]
    const shown = pickShownIter(iters, null)
    expect(shown?.version).toBe(4)
    expect(shown?.scad).toBe('cube(10);')
  })

  it('shows the pinned iteration when the user selected one', () => {
    const iters = [it_(1, 'final'), it_(2, 'draft', 'cube(1);')]
    expect(pickShownIter(iters, 1)?.version).toBe(1)
  })

  it('falls back to newest if the pinned version no longer exists', () => {
    const iters = [it_(1, 'final'), it_(2, 'draft')]
    expect(pickShownIter(iters, 99)?.version).toBe(2)
  })

  it('returns undefined for no iterations', () => {
    expect(pickShownIter([], null)).toBeUndefined()
  })
})

import { describe, it, expect } from 'vitest'
import { boundsOf } from '../../components/SketchPreview'
import type { SketchElement } from '../block-data'

describe('boundsOf', () => {
  it('returns null for no elements', () => {
    expect(boundsOf([])).toBeNull()
  })
  it('spans a rect and a circle', () => {
    const els: SketchElement[] = [
      { id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', type: 'circle', cx: 200, cy: 50, r: 10 },
    ]
    expect(boundsOf(els)).toEqual({ minX: 0, minY: 0, maxX: 210, maxY: 60 })
  })
  it('spans pen points and a line', () => {
    const els: SketchElement[] = [
      { id: 'c', type: 'line', x1: -20, y1: 5, x2: 30, y2: 5 },
      { id: 'd', type: 'pen', points: [[-40, -10], [10, 80]] },
    ]
    expect(boundsOf(els)).toEqual({ minX: -40, minY: -10, maxX: 30, maxY: 80 })
  })
})

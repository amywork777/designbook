import { describe, it, expect } from 'vitest'
import { snapPoint, distToSegment, hitTest, hitElement } from '../geometry.js'
import { translateElement, toSketchJSON, downsamplePoints } from '../model.js'
import { extractScadCode, buildMessages } from '../ai/generate.js'

const measure = (text) => text.length * 6.6

describe('snapPoint', () => {
  it('snaps to 10px grid when on', () => {
    expect(snapPoint({ x: 13, y: 27 }, true)).toEqual({ x: 10, y: 30 })
  })
  it('passes through when off', () => {
    expect(snapPoint({ x: 13, y: 27 }, false)).toEqual({ x: 13, y: 27 })
  })
})

describe('distToSegment', () => {
  it('measures perpendicular distance', () => {
    expect(distToSegment(5, 5, 0, 0, 10, 0)).toBe(5)
  })
  it('clamps to endpoints', () => {
    expect(distToSegment(-3, 4, 0, 0, 10, 0)).toBe(5)
  })
})

describe('hitElement', () => {
  it('hits inside a rect and misses outside', () => {
    const rect = { type: 'rect', x: 10, y: 10, w: 50, h: 30 }
    expect(hitElement(rect, 30, 20, measure)).toBe(true)
    expect(hitElement(rect, 100, 100, measure)).toBe(false)
  })
  it('hits a circle by radius', () => {
    const c = { type: 'circle', cx: 50, cy: 50, r: 20 }
    expect(hitElement(c, 60, 50, measure)).toBe(true)
    expect(hitElement(c, 90, 50, measure)).toBe(false)
  })
  it('hits a force along its shaft', () => {
    const f = { type: 'force', x: 0, y: 0, dx: 40, dy: 0, magnitude: '50 lb' }
    expect(hitElement(f, 20, 2, measure)).toBe(true)
    expect(hitElement(f, 20, 40, measure)).toBe(false)
  })
})

describe('hitTest', () => {
  it('returns the topmost (last drawn) element', () => {
    const a = { id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 100 }
    const b = { id: 'b', type: 'circle', cx: 50, cy: 50, r: 20 }
    expect(hitTest([a, b], 50, 50, measure).id).toBe('b')
    expect(hitTest([a, b], 5, 5, measure).id).toBe('a')
  })
})

describe('translateElement', () => {
  it('moves each element type by its own coordinates', () => {
    expect(translateElement({ type: 'rect', x: 1, y: 2, w: 3, h: 4 }, 10, 20)).toMatchObject({ x: 11, y: 22 })
    expect(translateElement({ type: 'circle', cx: 5, cy: 5, r: 2 }, 1, 1)).toMatchObject({ cx: 6, cy: 6 })
    expect(translateElement({ type: 'dimension', x1: 0, y1: 0, x2: 5, y2: 5 }, 2, 3)).toMatchObject({
      x1: 2, y1: 3, x2: 7, y2: 8,
    })
  })
})

describe('toSketchJSON', () => {
  it('serializes elements with rounded mm values and meta', () => {
    const out = toSketchJSON(
      [
        { id: 'a', type: 'rect', x: 10.4, y: 10, w: 50, h: 30 },
        { id: 'b', type: 'force', x: 35, y: 10, dx: 0, dy: -40.6, magnitude: '50 lb' },
        { id: 'c', type: 'text', x: 5, y: 90, text: 'aluminum' },
      ],
      { width: 800.7, height: 600 },
    )
    expect(out.meta.units).toBe('mm')
    expect(out.meta.canvas).toEqual({ width: 801, height: 600 })
    expect(out.elements[0]).toEqual({ type: 'rect', x: 10, y: 10, width: 50, height: 30 })
    expect(out.elements[1].direction).toEqual([0, -41])
    expect(out.elements[2]).toEqual({ type: 'annotation', at: [5, 90], text: 'aluminum' })
  })
})

describe('pen and image elements', () => {
  it('translates pen strokes point-by-point and hits along them', () => {
    const pen = { type: 'pen', points: [[0, 0], [10, 0], [20, 5]] }
    expect(translateElement(pen, 5, 5).points[2]).toEqual([25, 10])
    expect(hitElement(pen, 10, 2, measure)).toBe(true)
    expect(hitElement(pen, 10, 30, measure)).toBe(false)
  })
  it('hits images inside their frame', () => {
    const img = { type: 'image', x: 0, y: 0, w: 100, h: 50 }
    expect(hitElement(img, 50, 25, measure)).toBe(true)
    expect(hitElement(img, 150, 25, measure)).toBe(false)
  })
  it('downsamples long polylines keeping endpoints', () => {
    const pts = Array.from({ length: 200 }, (_, i) => [i, i])
    const out = downsamplePoints(pts, 40)
    expect(out).toHaveLength(40)
    expect(out[0]).toEqual([0, 0])
    expect(out[39]).toEqual([199, 199])
  })
  it('serializes strokes and images compactly', () => {
    const out = toSketchJSON(
      [
        { id: 'p', type: 'pen', points: [[0.4, 0], [10, 10.6]] },
        { id: 'i', type: 'image', name: 'ref.jpg', x: 5, y: 5, w: 100, h: 50, src: 'data:...' },
      ],
      { width: 800, height: 600 },
    )
    expect(out.elements[0]).toEqual({ type: 'freehand_stroke', points: [[0, 0], [10, 11]] })
    expect(out.elements[1].name).toBe('ref.jpg')
    expect(out.elements[1].src).toBeUndefined()
  })
})

describe('toSketchJSON extras', () => {
  it('includes only filled requirements and the reference bbox', () => {
    const out = toSketchJSON([], { width: 800, height: 600 }, {
      requirements: { load: '50 lb', quantity: '', material: '  ' },
      reference: { name: 'case.stl', size: [80.2, 40, 10.7] },
    })
    expect(out.meta.requirements).toEqual({ load: '50 lb' })
    expect(out.meta.reference.file).toBe('case.stl')
    expect(out.meta.reference.bounding_box_mm).toEqual([80, 40, 11])
  })
  it('omits requirements/reference when absent', () => {
    const out = toSketchJSON([], { width: 800, height: 600 })
    expect(out.meta.requirements).toBeUndefined()
    expect(out.meta.reference).toBeUndefined()
  })
})

describe('buildMessages', () => {
  it('builds a system+user pair carrying the sketch JSON', () => {
    const msgs = buildMessages({ meta: { units: 'mm' }, elements: [] }, 'make it chunky')
    expect(msgs).toHaveLength(2)
    expect(msgs[0].role).toBe('system')
    expect(msgs[0].content).toMatch(/manufactur/i)
    expect(msgs[1].content).toContain('"units": "mm"')
    expect(msgs[1].content).toContain('make it chunky')
  })
  it('attaches board images as vision content parts', () => {
    const msgs = buildMessages({ elements: [] }, '', [
      { name: 'bracket.jpg', src: 'data:image/jpeg;base64,xyz' },
    ])
    const content = msgs[1].content
    expect(Array.isArray(content)).toBe(true)
    expect(content[0].type).toBe('text')
    expect(content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,xyz', detail: 'auto' },
    })
  })
})

describe('extractScadCode', () => {
  it('pulls code from an openscad fence', () => {
    expect(extractScadCode('here:\n```openscad\ncube(5);\n```\ndone')).toBe('cube(5);')
  })
  it('pulls code from a bare fence', () => {
    expect(extractScadCode('```\ncylinder(1);\n```')).toBe('cylinder(1);')
  })
  it('falls back to trimmed raw text', () => {
    expect(extractScadCode('  cube(2);  ')).toBe('cube(2);')
  })
})

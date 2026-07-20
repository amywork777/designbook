import { describe, it, expect } from 'vitest'
import { STICKY_W, stickyLines, stickyH, translateElement, toSketchJSON } from '../model.js'
import { hitElement } from '../geometry.js'

describe('engineer sticky notes', () => {
  it('wraps text into short lines', () => {
    expect(stickyLines('fits inside the glovebox with room to spare')).toEqual([
      'fits inside the',
      'glovebox with room',
      'to spare',
    ])
    expect(stickyLines('')).toEqual([''])
  })

  it('height grows with the text', () => {
    expect(stickyH('short')).toBeLessThan(stickyH('a much longer note that wraps onto several lines here'))
  })

  it('moves like any element and hit-tests over its whole face', () => {
    const el = { id: 'a', type: 'sticky', x: 100, y: 100, text: 'note' }
    expect(translateElement(el, 10, -5)).toMatchObject({ x: 110, y: 95 })
    const measure = () => 0
    expect(hitElement(el, 100 + STICKY_W / 2, 110, measure)).toBe(true)
    expect(hitElement(el, 100 + STICKY_W + 5, 110, measure)).toBe(false)
  })

  it("serializes as the engineer's own words", () => {
    const json = toSketchJSON(
      [{ id: 'a', type: 'sticky', x: 10, y: 20, text: 'must be dishwasher safe' }],
      { width: 800, height: 600 },
    )
    expect(json.elements[0]).toMatchObject({
      type: 'engineer_note',
      at: [10, 20],
      text: 'must be dishwasher safe',
    })
  })
})

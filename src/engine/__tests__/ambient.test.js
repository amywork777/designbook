import { describe, it, expect } from 'vitest'
import { boardKey, mergeQuestions, fillEmptyRequirements } from '../ai/ambient.js'

describe('boardKey', () => {
  it('is stable across reorder and ignores ids', () => {
    const a = { id: '1', type: 'rect', x: 10, y: 10, w: 50, h: 30 }
    const b = { id: '2', type: 'force', x: 5, y: 5, dx: 0, dy: -40, magnitude: '50 lb' }
    expect(boardKey([a, b])).toBe(boardKey([b, { ...a, id: '9' }]))
  })
  it('changes when geometry or labels change', () => {
    const a = { id: '1', type: 'rect', x: 10, y: 10, w: 50, h: 30 }
    expect(boardKey([a])).not.toBe(boardKey([{ ...a, w: 60 }]))
    const d = { id: '2', type: 'dimension', x1: 0, y1: 0, x2: 9, y2: 0, value: 'L = 9 mm' }
    expect(boardKey([d])).not.toBe(boardKey([{ ...d, value: 'L = 12 mm' }]))
  })
})

describe('mergeQuestions', () => {
  it('keeps answered, replaces unanswered with fresh', () => {
    const existing = [
      { q: 'How many units?', a: '10k' },
      { q: 'Outdoor?', a: '' },
    ]
    const incoming = [
      { q: 'How many units?', a: '' }, // dup of answered → dropped
      { q: 'What material?', a: '' },
    ]
    expect(mergeQuestions(existing, incoming)).toEqual([
      { q: 'How many units?', a: '10k' },
      { q: 'What material?', a: '' },
    ])
  })
})

describe('fillEmptyRequirements', () => {
  it('never overwrites what the human wrote', () => {
    const out = fillEmptyRequirements(
      { load: '50 lb', material: '', quantity: '  ' },
      { load: '999 N', material: 'PETG', quantity: '10k' },
    )
    expect(out).toEqual({ load: '50 lb', material: 'PETG', quantity: '10k' })
  })
})

import { dedupeSuggestions, diffElements } from '../ai/ambient.js'

describe('dedupeSuggestions', () => {
  const userRect = { id: 'u1', type: 'rect', x: 100, y: 100, w: 200, h: 100 }
  it('drops suggestions that match existing typed elements', () => {
    const sug = [
      { id: 's1', type: 'rect', x: 110, y: 100, w: 190, h: 110 }, // ~same rect
      { id: 's2', type: 'constraint', kind: 'fixed', x: 100, y: 210 }, // new
      { id: 's3', type: 'force', x: 200, y: 100, dx: 0, dy: -70, magnitude: '50 lb' }, // new
    ]
    const out = dedupeSuggestions(sug, [userRect])
    expect(out.map((s) => s.id)).toEqual(['s2', 's3'])
  })
  it('keeps same-type suggestions in a different place', () => {
    const sug = [{ id: 's1', type: 'rect', x: 500, y: 400, w: 200, h: 100 }]
    expect(dedupeSuggestions(sug, [userRect])).toHaveLength(1)
  })
})

describe('diffElements', () => {
  it('describes adds, changes, deletes', () => {
    const a = { id: '1', type: 'rect', x: 0, y: 0, w: 10, h: 10 }
    const b = { id: '2', type: 'force', x: 5, y: 5, dx: 0, dy: -40, magnitude: '50 lb' }
    const out = diffElements([a, b], [{ ...a, x: 20 }, { id: '3', type: 'constraint', kind: 'fixed', x: 1, y: 1 }])
    expect(out).toContain('changed rect')
    expect(out).toContain('added fixed support')
    expect(out).toContain('deleted force')
  })
})

import { contentKey, normalizeQuestion } from '../ai/ambient.js'

describe('contentKey', () => {
  const rect = { id: '1', type: 'rect', x: 100, y: 100, w: 200, h: 100 }
  const force = { id: '2', type: 'force', x: 50, y: 50, dx: 0, dy: -70, magnitude: '50 lb' }
  it('ignores pure moves', () => {
    const moved = [{ ...rect, x: 500, y: 400 }, { ...force, x: 300, y: 200 }]
    expect(contentKey([rect, force])).toBe(contentKey(moved))
  })
  it('changes on new content or relabeling', () => {
    expect(contentKey([rect])).not.toBe(contentKey([rect, force]))
    expect(contentKey([force])).not.toBe(contentKey([{ ...force, magnitude: '90 lb' }]))
  })
})

describe('mergeQuestions fuzzy dedupe', () => {
  it('drops rephrasings of already-present questions', () => {
    const existing = [{ q: 'Is the load static, or cyclic?', a: 'cyclic' }]
    const incoming = [
      { q: 'is the load static or cyclic', a: '' },
      { q: 'What does it bolt to?', a: '' },
    ]
    const out = mergeQuestions(existing, incoming)
    expect(out).toHaveLength(2)
    expect(out[0].a).toBe('cyclic')
    expect(out[1].q).toBe('What does it bolt to?')
  })
  it('normalizeQuestion strips case and punctuation', () => {
    expect(normalizeQuestion(' How many,  units?! ')).toBe('how many units')
  })
})

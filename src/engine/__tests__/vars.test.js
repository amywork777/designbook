import { describe, it, expect } from 'vitest'
import { parseQuantity, formatQuantity, collectVariables, applyVariable } from '../vars/vars.js'

describe('parseQuantity', () => {
  it('parses named quantities with units', () => {
    expect(parseQuantity('L = 100 mm')).toEqual({ name: 'L', value: 100, unit: 'mm' })
    expect(parseQuantity('hole_r=4')).toEqual({ name: 'hole_r', value: 4, unit: '' })
  })
  it('parses anonymous quantities', () => {
    expect(parseQuantity('50 lb')).toEqual({ name: null, value: 50, unit: 'lb' })
    expect(parseQuantity('120')).toEqual({ name: null, value: 120, unit: '' })
  })
  it('rejects non-quantities', () => {
    expect(parseQuantity('aluminum 6061')).toBeNull()
    expect(parseQuantity('')).toBeNull()
  })
})

describe('formatQuantity', () => {
  it('round-trips', () => {
    expect(formatQuantity({ name: 'L', value: 120, unit: 'mm' })).toBe('L = 120 mm')
    expect(formatQuantity({ name: null, value: 3.14159, unit: '' })).toBe('3.14')
  })
})

const DIM = { id: 'd1', type: 'dimension', x1: 0, y1: 0, x2: 100, y2: 0, value: 'L = 100 mm' }
const ANON = { id: 'd2', type: 'dimension', x1: 0, y1: 0, x2: 50, y2: 0, value: '50 mm' }
const CODE = 'L = 100; // length\nthick = 6; // thickness\ncube([L, 20, thick]);'

describe('collectVariables', () => {
  it('merges same-name sketch dims and model params into one variable', () => {
    const vars = collectVariables({
      elements: [DIM, ANON],
      params: [
        { name: 'L', value: 100, comment: 'length' },
        { name: 'thick', value: 6, comment: 'thickness' },
      ],
    })
    const L = vars.find((v) => v.name === 'L')
    expect(L.sources).toEqual(['sketch', 'model'])
    expect(L.synced).toBe(true)
    expect(L.dimId).toBe('d1')
    expect(vars.find((v) => v.name === 'thick').sources).toEqual(['model'])
    // anonymous dims don't pollute the namespace
    expect(vars).toHaveLength(2)
  })
  it('flags divergent values as stale', () => {
    const vars = collectVariables({
      elements: [DIM],
      params: [{ name: 'L', value: 80, comment: '' }],
    })
    expect(vars[0].synced).toBe(false)
    expect(vars[0].modelValue).toBe(80)
  })
})

describe('applyVariable', () => {
  it('propagates a new value into both the dim label and the scad', () => {
    const vars = collectVariables({ elements: [DIM], params: [{ name: 'L', value: 100, comment: '' }] })
    const { elements, code } = applyVariable(vars[0], 120, { elements: [DIM], code: CODE })
    expect(elements[0].value).toBe('L = 120 mm')
    expect(code).toContain('L = 120; // length')
    expect(code).toContain('thick = 6;')
  })
  it('leaves untouched layers alone', () => {
    const modelOnly = { name: 'thick', sources: ['model'] }
    const { elements, code } = applyVariable(modelOnly, 8, { elements: [DIM], code: CODE })
    expect(elements[0].value).toBe('L = 100 mm')
    expect(code).toContain('thick = 8;')
  })
})

describe('parseQuantity with tolerances', () => {
  it('extracts the nominal from a toleranced dimension', () => {
    expect(parseQuantity('L = 100 ± 0.2 mm')).toEqual({ name: 'L', value: 100, unit: 'mm' })
    expect(parseQuantity('100 ± 0.05 mm')).toEqual({ name: null, value: 100, unit: 'mm' })
  })
})

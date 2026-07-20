import { describe, it, expect } from 'vitest'
import { isCadData, isSketchData, type BlockData } from '../block-data'

describe('isCadData', () => {
  it('accepts a cad payload', () => {
    const d: BlockData = { kind: 'cad', scad: 'cube(10);' }
    expect(isCadData(d)).toBe(true)
  })
  it('rejects undefined', () => {
    expect(isCadData(undefined)).toBe(false)
  })
})

describe('isSketchData', () => {
  it('accepts a sketch payload', () => {
    expect(isSketchData({ kind: 'sketch', elements: [] })).toBe(true)
  })
  it('rejects a cad payload and undefined', () => {
    expect(isSketchData({ kind: 'cad', scad: 'cube(1);' })).toBe(false)
    expect(isSketchData(undefined)).toBe(false)
  })
})

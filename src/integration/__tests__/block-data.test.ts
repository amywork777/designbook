import { describe, it, expect } from 'vitest'
import { isCadData, type BlockData } from '../block-data'

describe('isCadData', () => {
  it('accepts a cad payload', () => {
    const d: BlockData = { kind: 'cad', scad: 'cube(10);' }
    expect(isCadData(d)).toBe(true)
  })
  it('rejects undefined', () => {
    expect(isCadData(undefined)).toBe(false)
  })
})

import { describe, it, expect } from 'vitest'
import { stlSize, expectedSize, sizeMismatch } from '../scad/measure.js'

const box = (w, d, h) => `solid part
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex ${w} 0 0
vertex ${w} ${d} 0
endloop
endfacet
facet normal 0 0 1
outer loop
vertex 0 0 ${h}
vertex ${w} ${d} ${h}
vertex 0 ${d} ${h}
endloop
endfacet
endsolid part`

describe('stlSize', () => {
  it('measures the bounding box of an ascii STL', () => {
    expect(stlSize(box(100, 60, 20))).toEqual([100, 60, 20])
  })
  it('handles negative and scientific-notation coordinates', () => {
    const stl = 'solid s\nvertex -5 0 0\nvertex 5 1e1 2.5e0\nendsolid'
    expect(stlSize(stl)).toEqual([10, 10, 2.5])
  })
  it('returns null for empty or non-string input', () => {
    expect(stlSize('solid s\nendsolid')).toBeNull()
    expect(stlSize(null)).toBeNull()
  })
})

describe('expectedSize', () => {
  it('parses the declaration comment in its common spellings', () => {
    expect(expectedSize('// EXPECTED_SIZE_MM: 100 x 60 x 20\ncube(1);')).toEqual([100, 60, 20])
    expect(expectedSize('// EXPECTED_SIZE_MM: 80.5 × 40 × 12.2')).toEqual([80.5, 40, 12.2])
    expect(expectedSize('//EXPECTED_SIZE_MM: 30, 20, 10')).toEqual([30, 20, 10])
  })
  it('returns null when absent', () => {
    expect(expectedSize('cube(10);')).toBeNull()
  })
})

describe('sizeMismatch', () => {
  it('accepts matches regardless of axis order and small drift', () => {
    expect(sizeMismatch([100, 60, 20], [60, 20, 100])).toBeNull()
    expect(sizeMismatch([100, 60, 20], [101.5, 60, 20])).toBeNull()
  })
  it('accepts small parts within the 2 mm absolute tolerance', () => {
    expect(sizeMismatch([10, 10, 4], [11.5, 10, 4])).toBeNull()
  })
  it('flags a real disagreement with both sizes formatted', () => {
    const off = sizeMismatch([100, 60, 20], [100, 60, 45])
    expect(off).toEqual({ expected: '20 × 60 × 100', actual: '45 × 60 × 100' })
  })
})

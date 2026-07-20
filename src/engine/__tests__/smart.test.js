import { describe, it, expect } from 'vitest'
import { parseParams, applyParam, sliderConfig } from '../scad/params.js'
import { parseInterpretResponse, buildInterpretMessages } from '../ai/interpret.js'

const SCAD = `// bracket
width = 80;   // overall width (mm)
thick = 6.5;  // wall thickness
offset = -12;
$fn = 48;
module foo() { size = 99; }
difference() { cube([width, width, thick]); }`

describe('parseParams', () => {
  it('extracts header numeric assignments with comments', () => {
    const p = parseParams(SCAD)
    expect(p).toEqual([
      { name: 'width', value: 80, comment: 'overall width (mm)' },
      { name: 'thick', value: 6.5, comment: 'wall thickness' },
      { name: 'offset', value: -12, comment: '' },
    ])
  })
  it('ignores $fn and stops at modules', () => {
    const names = parseParams(SCAD).map((p) => p.name)
    expect(names).not.toContain('$fn')
    expect(names).not.toContain('size')
  })
})

describe('applyParam', () => {
  it('rewrites only the named assignment', () => {
    const out = applyParam(SCAD, 'thick', 8)
    expect(out).toContain('thick = 8;  // wall thickness')
    expect(out).toContain('width = 80;')
  })
})

describe('sliderConfig', () => {
  it('scales range and step to the value', () => {
    expect(sliderConfig(80)).toMatchObject({ min: 0, step: 1 })
    expect(sliderConfig(0.5).step).toBe(0.1)
    expect(sliderConfig(-12).min).toBe(-36)
  })
})

describe('parseInterpretResponse', () => {
  it('parses intent, coerces valid elements, drops invalid ones', () => {
    const raw = JSON.stringify({
      intent: '## A bracket',
      elements: [
        { type: 'rect', x: 10, y: 10, w: 100, h: 50 },
        { type: 'force', x: 60, y: 10, dx: 0, dy: -70, magnitude: '50 lb' },
        { type: 'constraint', kind: 'fixed', x: 10, y: 60 },
        { type: 'constraint', kind: 'bogus', x: 0, y: 0 },
        { type: 'alien', x: 1 },
        { type: 'rect', x: 'NaN?', y: 0, w: 10, h: 10 },
      ],
      questions: ['How many units?', 'Outdoor?'],
    })
    const out = parseInterpretResponse(`Here you go:\n${raw}`)
    expect(out.intent).toBe('## A bracket')
    expect(out.elements).toHaveLength(3)
    expect(out.elements.every((el) => el.id)).toBe(true)
    expect(out.questions).toEqual([
      { q: 'How many units?', options: [], topic: 'general', a: '' },
      { q: 'Outdoor?', options: [], topic: 'general', a: '' },
    ])
  })
  it('throws on garbage', () => {
    expect(() => parseInterpretResponse('no json here')).toThrow()
  })
})

describe('buildInterpretMessages', () => {
  it('attaches images as vision parts', () => {
    const msgs = buildInterpretMessages({ elements: [] }, [{ src: 'data:image/jpeg;base64,x' }])
    expect(Array.isArray(msgs[1].content)).toBe(true)
    expect(msgs[1].content[1].type).toBe('image_url')
  })
})

describe('parseInterpretResponse extensions', () => {
  it('parses option questions and physics notes', () => {
    const raw = JSON.stringify({
      intent: 'x',
      elements: [],
      questions: [{ q: 'Static or cyclic?', options: ['static', 'cyclic'] }, { q: 'What does it bolt to?', topic: 'material' }],
      considerations: [
        { topic: 'physics', note: 'cantilever: δ = FL³/3EI matters here' },
        { topic: 'manufacturing', note: 'sharp inside corners will not CNC' },
        { topic: 'bogus-topic', note: 'still kept, defaults to physics' },
        { topic: 'material', note: '' },
      ],
    })
    const out = parseInterpretResponse(raw)
    expect(out.questions[0]).toEqual({ q: 'Static or cyclic?', options: ['static', 'cyclic'], topic: 'general', a: '' })
    expect(out.questions[1].options).toEqual([])
    expect(out.questions[1].topic).toBe('material')
    expect(out.considerations).toEqual([
      { topic: 'physics', note: 'cantilever: δ = FL³/3EI matters here' },
      { topic: 'manufacturing', note: 'sharp inside corners will not CNC' },
      { topic: 'physics', note: 'still kept, defaults to physics' },
    ])
  })
})

import { parseSizeResponse } from '../ai/size.js'

describe('parseSizeResponse', () => {
  it('coerces valid dimensions, sanitizes names, drops junk', () => {
    const out = parseSizeResponse(JSON.stringify({
      object: 'phone case',
      scale_reference: 'credit card in frame',
      dimensions: [
        { name: 'overall width', mm: 78.234, confidence: 'high', what: 'edge to edge' },
        { name: 'hole_diameter', mm: -3, confidence: 'high' },
        { name: '', mm: 10 },
        { name: 'wall_thickness', mm: 1.6, confidence: 'certain' },
      ],
      note: 'lens bump excluded',
    }))
    expect(out.dimensions).toEqual([
      { name: 'overall_width', mm: 78.23, confidence: 'high', what: 'edge to edge' },
      { name: 'wall_thickness', mm: 1.6, confidence: 'low', what: '' },
    ])
    expect(out.scaleReference).toBe('credit card in frame')
  })
  it('throws when no dimensions survive', () => {
    expect(() => parseSizeResponse('{"dimensions":[]}')).toThrow()
  })
})

import { parsePlanResponse, planToText } from '../ai/plan.js'

describe('parsePlanResponse', () => {
  it('coerces all seven sections with guards', () => {
    const out = parsePlanResponse(JSON.stringify({
      functional_requirements: ['hold 120 N static', ''],
      geometry_constraints: ['fit 60x40x20 envelope'],
      material_process: { material: '6061-T6', process: 'CNC', rationale: 'low volume' },
      critical_dimensions: [
        { name: 'bolt_spacing', value: '40 mm', tightness: 'tight', why: 'mates to rail' },
        { name: '', value: 'x' },
      ],
      standard_hardware: [{ item: 'M4 SHCS', spec: 'ISO 4762 x12', part_number: 'McMaster 91290A130 (verify)' }],
      open_questions: [{ q: 'Static or cyclic?', options: ['static', 'cyclic'] }, 'What does it bolt to?'],
      assumptions: ['load is centered'],
    }))
    expect(out.functional_requirements).toEqual(['hold 120 N static'])
    expect(out.critical_dimensions).toHaveLength(1)
    expect(out.critical_dimensions[0].tightness).toBe('tight')
    expect(out.open_questions).toHaveLength(2)
    expect(out.open_questions[1]).toEqual({ q: 'What does it bolt to?', options: [] })
    expect(out.assumptions).toEqual(['load is centered'])
  })
  it('planToText renders the approved plan for the generator', () => {
    const out = parsePlanResponse(JSON.stringify({
      functional_requirements: ['hold 120 N'],
      material_process: { material: '6061', process: 'CNC', rationale: 'r' },
      critical_dimensions: [], standard_hardware: [], open_questions: [], geometry_constraints: [],
      assumptions: ['a1'],
    }))
    const t = planToText(out)
    expect(t).toContain('FUNCTIONAL REQUIREMENTS')
    expect(t).toContain('MATERIAL + PROCESS: 6061 via CNC')
    expect(t).toContain('ASSUMPTIONS')
  })
})

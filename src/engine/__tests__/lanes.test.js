import { describe, it, expect } from 'vitest'
import { laneOf } from '../notes/lanes.js'

const q = (key, extra = {}) => ({ key, kind: 'question', text: key, answer: '', ...extra })

describe('laneOf', () => {
  it('unanswered questions and offers wait in ask', () => {
    expect(laneOf(q('q:a'))).toBe('ask')
    expect(laneOf({ key: 'offer:image', kind: 'offer', answer: '' })).toBe('ask')
  })
  it('answered questions are decided — even if they were parked', () => {
    expect(laneOf(q('q:a', { answer: 'steady' }))).toBe('decided')
    expect(laneOf(q('q:a', { answer: 'steady' }), { 'q:a': true })).toBe('decided')
  })
  it('parked notes go to later, via map or note flag', () => {
    expect(laneOf(q('q:a'), { 'q:a': true })).toBe('later')
    expect(laneOf(q('q:a', { parked: true }))).toBe('later')
  })
  it('clearing an answer sends a parked question back to later, an open one to ask', () => {
    expect(laneOf(q('q:a', { answer: '', parked: true }))).toBe('later')
    expect(laneOf(q('q:a', { answer: '' }))).toBe('ask')
  })
  it('the AI’s own observations are noted', () => {
    expect(laneOf({ key: 'intent', kind: 'intent' })).toBe('noted')
    expect(laneOf({ key: 'con:x', kind: 'physics' })).toBe('noted')
  })
})

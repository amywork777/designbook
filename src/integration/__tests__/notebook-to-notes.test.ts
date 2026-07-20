import { describe, it, expect } from 'vitest'
import { seedNotebook } from '../../seed'
import { notebookToNotes } from '../notebook-to-notes'

describe('notebookToNotes', () => {
  it('produces a non-empty, cited notes string from the seed notebook', () => {
    const notes = notebookToNotes(seedNotebook())
    expect(notes.length).toBeGreaterThan(0)
    expect(notes).toContain('CONSTRAINTS')
    // constraints are cited back to their source page
    expect(notes).toMatch(/\[p\d+ ·/)
  })
  it('includes an approved plan when one exists', () => {
    const nb = seedNotebook()
    nb.pages.push({ id: 'x', title: 'Planning', stage: 'planning', blocks: [
      { id: 'p1', kind: 'planningdoc', x: 0, y: 0, w: 100, h: 100, title: 'Plan', body: 'PLAN BODY TEXT' },
    ] })
    expect(notebookToNotes(nb)).toContain('PLAN BODY TEXT')
  })
})

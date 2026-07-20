import { useState } from 'react'
import { useStore } from './store'
import { summarizeForCad } from './ai'
import { notebookToSketch, notebookImages } from './integration/notebook-to-sketch'
import { notebookToNotes } from './integration/notebook-to-notes'
import { generateScadStream } from './engine/ai/stream.js'
import { generateScad } from './engine/ai/generate.js'
import { AccessError } from './engine/ai/api.js'

export type GenResult = 'ok' | 'access' | 'empty' | 'error'

/**
 * One-click CAD generation: translate the notebook into the engine's inputs,
 * stream real OpenSCAD (falling back to non-streaming), and append it as a CAD
 * iteration. Shared by the top-bar primary action and the advanced pipeline so
 * the two paths can't drift. Returns a coarse result the caller turns into UI.
 */
export function useGenerateCad() {
  const { nb, dispatch } = useStore()
  const [busy, setBusy] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function generateCad(): Promise<GenResult> {
    if (busy) return 'error'
    setBusy(true)
    setStreamText('')
    setError(null)
    try {
      const args = {
        sketch: notebookToSketch(nb),
        notes: notebookToNotes(nb),
        images: notebookImages(nb),
        screenshot: null,
      }
      let scad = ''
      try {
        scad = await generateScadStream({ ...args, onDelta: (t: string) => setStreamText(t) })
      } catch (e) {
        if (e instanceof AccessError) throw e
        console.warn('CAD stream failed, falling back to non-streaming generate:', e)
        scad = await generateScad(args)
      }
      if (!scad.trim()) return 'empty'
      dispatch({
        type: 'generate', stage: 'cad', kind: 'cad', title: 'Generated geometry',
        body: summarizeForCad(nb),
        data: { kind: 'cad', scad },
        addIteration: { note: 'Generated from notebook intent' },
      })
      return 'ok'
    } catch (e) {
      if (e instanceof AccessError) return 'access'
      setError(e instanceof Error ? e.message : String(e))
      return 'error'
    } finally {
      setBusy(false)
      setStreamText('')
    }
  }

  return { generateCad, busy, streamText, error }
}

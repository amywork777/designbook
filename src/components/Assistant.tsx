import { useEffect, useRef, useState } from 'react'
import type { Page } from '../types'
import { useStore } from '../store'
import { clarify, describeScope, extractConstraints, generatePlanningDoc, interpretFea, summarizeForCad } from '../ai'
import { notebookToSketch, notebookImages } from '../integration/notebook-to-sketch'
import { notebookToNotes } from '../integration/notebook-to-notes'
import { generateScadStream } from '../engine/ai/stream.js'
import { generateScad } from '../engine/ai/generate.js'
import { AccessError, setAccessCode } from '../engine/ai/api.js'

/**
 * Right-hand AI panel. The assistant reads the current page + all previous
 * pages (see describeScope), asks clarifying questions before generation, and
 * drives the explicit checkpoints: planning doc -> approve -> CAD -> FEA -> CAM.
 * Answers are captured as AI Q&A blocks on the Requirements page.
 */
export function Assistant({ currentPage }: { currentPage: Page | undefined }) {
  const { nb, dispatch } = useStore()
  const [answering, setAnswering] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [needAccess, setNeedAccess] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [nb.chat.length])

  const questions = clarify(nb)
  const planning = nb.pages.flatMap((p) => p.blocks).find((b) => b.kind === 'planningdoc')
  // Stale = pages changed since the last generation (compare against the
  // snapshot taken at generation time, not against user edits to the doc).
  const planningStale = !!planning?.props?.gen && planning.props.gen !== generatePlanningDoc(nb)

  function say(role: 'ai' | 'user', text: string) {
    dispatch({ type: 'add-chat', msg: { role, text } })
  }

  function answerQuestion(question: string, answer: string) {
    const reqPage = nb.pages.find((p) => p.stage === 'requirements')
    say('user', answer)
    if (reqPage) {
      dispatch({
        type: 'add-block', pageId: reqPage.id, kind: 'aiqa',
        block: { title: `AI asked: ${question.slice(0, 40)}…`, body: `${question}\n---\n${answer}` },
      })
      say('ai', 'Captured — I dropped that Q&A onto the Requirements page so the decision is traceable.')
    } else {
      say('ai', 'Captured. Tip: add a Requirements page and I’ll pin answered questions there.')
    }
    setAnswering(null)
  }

  function genPlanning() {
    const qs = clarify(nb)
    if (qs.length) {
      say('ai', `Before I synthesize: ${qs.length} open question${qs.length > 1 ? 's' : ''} remain (see above). I’ll generate anyway and list them in the doc — answer them and regenerate for a tighter spec.`)
    }
    dispatch({ type: 'generate', stage: 'planning', kind: 'planningdoc', title: 'Planning doc', body: generatePlanningDoc(nb) })
    dispatch({ type: 'set-approved', approved: false })
    say('ai', `Planning doc synthesized from ${nb.pages.length} pages. Review it on the Planning page, edit if needed, then hit Approve.`)
  }

  async function genCad() {
    if (busy) return
    setBusy(true)
    setStreamText('')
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
        // Access failures from either endpoint are handled once in the outer catch.
        if (e instanceof AccessError) throw e
        // stream unsupported / transient: fall back to non-streaming (which may itself
        // throw AccessError — that also propagates to the outer catch).
        console.warn('CAD stream failed, falling back to non-streaming generate:', e)
        scad = await generateScad(args)
      }
      if (!scad.trim()) {
        say('ai', 'The model returned no OpenSCAD. Add more intent to the notebook and try again.')
        return
      }
      dispatch({
        type: 'generate', stage: 'cad', kind: 'cad', title: 'Generated geometry',
        body: summarizeForCad(nb),
        data: { kind: 'cad', scad },
        addIteration: { note: 'Generated from notebook intent' },
      })
      say('ai', 'CAD generated — real geometry compiled from your notebook intent. Open the CAD page to orbit and download the STL.')
    } catch (e) {
      if (e instanceof AccessError) {
        setNeedAccess(true)
        say('ai', 'This demo is protected — enter the access code, then Generate CAD again.')
      } else {
        say('ai', `CAD generation failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    } finally {
      setBusy(false)
      setStreamText('')
    }
  }

  function genFea() {
    dispatch({ type: 'generate', stage: 'fea', kind: 'fea', title: 'Static study', body: interpretFea(nb) })
    say('ai', 'FEA run complete (simulated). Interpretation is on the FEA page, with loads and material traced back to their source pages.')
  }

  function genCam() {
    const cs = extractConstraints(nb)
    const proc = cs.find((c) => c.category === 'process')
    dispatch({
      type: 'generate', stage: 'cam', kind: 'cam', title: 'Machining plan',
      body: [
        'CAM PLAN (simulated)',
        proc ? `Process: ${proc.text} [p${proc.pageIndex + 1}]` : 'Process: 3-axis CNC (assumed — no process stated)',
        'Op1: face + adaptive clearing',
        'Op2: drill pattern + bores',
        'Op3: flip, finish back face',
        'Export: G-code + setup sheet',
      ].join('\n'),
    })
    say('ai', 'CAM plan drafted on the CAM page. Export targets: STEP, 2D drawing, BOM, G-code.')
  }

  function freeform(text: string) {
    say('user', text)
    const cs = extractConstraints(nb)
    if (/what|why|how|\?/i.test(text)) {
      const picks = cs.slice(0, 5).map((c) => `• ${c.text} — from p${c.pageIndex + 1} (${c.blockKind}: ${c.blockTitle})`)
      say('ai', picks.length
        ? `Here’s what the notebook currently establishes:\n${picks.join('\n')}\n\nEvery item cites its source page — that’s the traceability layer.`
        : 'The notebook is empty of constraints so far. Add datasheets, requirements or calcs and I’ll start extracting intent.')
    } else {
      say('ai', 'Noted. Add it as a block on the relevant page so it becomes part of the traceable record — or answer one of my open questions above.')
    }
  }

  return (
    <aside className="assistant">
      <div className="assistant-head">
        <div className="assistant-title">🤖 Assistant <span className="sim-tag" title="Rule-based stand-in for the model — same interface, swappable backend">simulated</span></div>
        <div className="assistant-scope">{describeScope(nb, currentPage)}</div>
      </div>

      <div className="pipeline">
        <button onClick={genPlanning} title="Synthesize a structured spec from every block on every page">
          ① Generate planning doc {planningStale && <span className="stale" title="Pages changed since last generation">stale</span>}
        </button>
        <button
          disabled={!planning}
          className={nb.planningApproved ? 'approved' : ''}
          onClick={() => {
            dispatch({ type: 'set-approved', approved: !nb.planningApproved })
            say('ai', nb.planningApproved ? 'Approval revoked — CAD generation locked.' : 'Planning doc approved ✓ — CAD generation unlocked.')
          }}
        >
          ② {nb.planningApproved ? 'Approved ✓' : 'Approve planning doc'}
        </button>
        <button disabled={!nb.planningApproved || busy} onClick={genCad} title="Requires approved planning doc">
          {busy ? '③ Generating…' : '③ Generate CAD'}
        </button>
        <button onClick={genFea}>④ Run FEA</button>
        <button onClick={genCam}>⑤ Generate CAM</button>
      </div>

      {needAccess && (
        <div className="access-row">
          <input
            autoFocus
            placeholder="Access code… (Enter)"
            onKeyDown={(e) => {
              const v = (e.target as HTMLInputElement).value.trim()
              if (e.key === 'Enter' && v) { setAccessCode(v); setNeedAccess(false); say('ai', 'Access code saved — hit Generate CAD again.') }
              if (e.key === 'Escape') setNeedAccess(false)
            }}
          />
        </div>
      )}
      {busy && streamText && (
        <pre className="gen-stream">{streamText.slice(-600)}</pre>
      )}

      {questions.length > 0 && (
        <div className="questions">
          <div className="questions-head">Clarifying questions ({questions.length})</div>
          {questions.slice(0, 3).map((qq) => (
            <div key={qq.text} className="question">
              <div className="question-text">{qq.text}</div>
              {answering === qq.text ? (
                <input
                  autoFocus
                  placeholder="Your answer… (Enter)"
                  onKeyDown={(e) => {
                    const v = (e.target as HTMLInputElement).value.trim()
                    if (e.key === 'Enter' && v) answerQuestion(qq.text, v)
                    if (e.key === 'Escape') setAnswering(null)
                  }}
                />
              ) : (
                <button className="btn-sm" onClick={() => setAnswering(qq.text)}>Answer</button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="chat-log" ref={logRef}>
        {nb.chat.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            <pre>{m.text}</pre>
          </div>
        ))}
      </div>

      <div className="chat-input">
        <input
          placeholder="Ask about the design… (Enter)"
          onKeyDown={(e) => {
            const v = (e.target as HTMLInputElement).value.trim()
            if (e.key === 'Enter' && v) {
              freeform(v)
              ;(e.target as HTMLInputElement).value = ''
            }
          }}
        />
      </div>
    </aside>
  )
}

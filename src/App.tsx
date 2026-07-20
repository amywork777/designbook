import { useEffect, useState } from 'react'
import type { BlockKind } from './types'
import { BLOCK_META } from './types'
import { useStore } from './store'
import { useGenerateCad } from './useGenerateCad'
import { setAccessCode } from './engine/ai/api.js'
import { Sidebar } from './components/Sidebar'
import { PageCanvas } from './components/PageCanvas'
import { Assistant } from './components/Assistant'
import { Present } from './components/Present'

const PALETTE: BlockKind[] = [
  'note', 'image', 'datasheet', 'sketch', 'calc', 'test', 'reference', 'supplier', 'aiqa',
]

export default function App() {
  const { nb, dispatch } = useStore()
  const [currentId, setCurrentId] = useState<string | null>(nb.pages[0]?.id ?? null)
  const [presenting, setPresenting] = useState(false)
  const { generateCad, busy, streamText } = useGenerateCad()
  const [needAccess, setNeedAccess] = useState(false)
  const [pendingNav, setPendingNav] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const currentPage = nb.pages.find((p) => p.id === currentId) ?? nb.pages[0]
  const currentIndex = currentPage ? nb.pages.indexOf(currentPage) : 0
  const hasCad = nb.pages.some((p) => p.blocks.some((b) => b.data?.kind === 'cad'))

  // After a generation dispatches, nb updates on the next render — navigate to
  // the CAD page then, so the user lands on their new part instead of guessing.
  useEffect(() => {
    if (!pendingNav) return
    const cad = nb.pages.find((p) => p.stage === 'cad')
    if (cad) {
      setCurrentId(cad.id)
      setPendingNav(false)
      setMsg('Here’s your part — drag to orbit, or download the STL.')
    }
  }, [pendingNav, nb])

  async function runGenerate() {
    setMsg(null)
    const r = await generateCad()
    if (r === 'ok') setPendingNav(true)
    else if (r === 'access') setNeedAccess(true)
    else if (r === 'empty') setMsg('No 3D came back. Add more detail — a sketch, dimensions, a material — then try again.')
    else setMsg('Generation failed. Check your connection and try again.')
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">◫ Design Notebook</span>
        <input
          className="nb-title"
          value={nb.title}
          onChange={(e) => dispatch({ type: 'rename-notebook', title: e.target.value })}
        />
        <div className="topbar-right">
          <button className="btn generate" disabled={busy} onClick={runGenerate}>
            {busy ? 'Generating…' : '⬢ Generate CAD'}
          </button>
          <button
            className="btn"
            title="Export: engineering drawing, STEP, BOM, spec sheet (stub)"
            onClick={() => alert('One source, multiple outputs:\n\n• Manufacturing: 2D drawing + GD&T, STEP, BOM, DFM notes\n• Suppliers: spec sheet + this notebook as context\n• Stakeholders: Present mode\n\n(Export pipeline stubbed in prototype.)')}
          >
            ⇩ Outputs
          </button>
          <button
            className="btn"
            onClick={() => {
              if (confirm('Reset to the demo notebook? Your changes will be lost.')) dispatch({ type: 'reset-demo' })
            }}
          >
            Reset demo
          </button>
          <button className="btn" onClick={() => setPresenting(true)}>▶ Present</button>
        </div>
      </header>

      {(busy || needAccess || msg) ? (
        <div className="action-bar">
          {busy && (
            <span className="gen-status">
              <span className="spinner" /> Generating CAD from your notebook…
              {streamText ? <span className="gen-count"> writing OpenSCAD ({streamText.length} chars)</span> : null}
            </span>
          )}
          {needAccess && !busy && (
            <span className="access-inline">
              This demo needs an access code:
              <input
                autoFocus
                placeholder="code, then Enter"
                onKeyDown={(e) => {
                  const v = (e.target as HTMLInputElement).value.trim()
                  if (e.key === 'Enter' && v) { setAccessCode(v); setNeedAccess(false); setMsg('Saved — hit Generate CAD again.') }
                  if (e.key === 'Escape') setNeedAccess(false)
                }}
              />
            </span>
          )}
          {msg && !busy && <span className="gen-msg">{msg}</span>}
        </div>
      ) : !hasCad ? (
        <div className="action-bar hint">
          <span>Turn this notebook into a 3D part — press <b>⬢ Generate CAD</b> above. Your part opens on the CAD page.</span>
        </div>
      ) : null}

      <div className="main">
        <Sidebar currentId={currentPage?.id ?? null} onSelect={setCurrentId} />

        <section className="center">
          {currentPage ? (
            <PageCanvas key={currentPage.id} page={currentPage} />
          ) : (
            <div className="no-pages">No pages yet — add one on the left.</div>
          )}
          <div className="palette">
            <span className="palette-label">Blocks</span>
            {PALETTE.map((k) => (
              <button
                key={k}
                className="palette-item"
                title={`${BLOCK_META[k].hint} — drag onto the page or click to add`}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-block-kind', k)}
                onClick={() => currentPage && dispatch({ type: 'add-block', pageId: currentPage.id, kind: k })}
              >
                {BLOCK_META[k].icon} {BLOCK_META[k].label}
              </button>
            ))}
          </div>
        </section>

        <Assistant currentPage={currentPage} />
      </div>

      {presenting && <Present startIndex={currentIndex} onExit={() => setPresenting(false)} />}
    </div>
  )
}

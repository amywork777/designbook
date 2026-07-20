import { useState } from 'react'
import type { BlockKind } from './types'
import { BLOCK_META } from './types'
import { useStore } from './store'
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

  const currentPage = nb.pages.find((p) => p.id === currentId) ?? nb.pages[0]
  const currentIndex = currentPage ? nb.pages.indexOf(currentPage) : 0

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
          <button className="btn primary" onClick={() => setPresenting(true)}>▶ Present</button>
        </div>
      </header>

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

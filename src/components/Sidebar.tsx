import { useState } from 'react'
import type { Page, StageKind } from '../types'
import { PAGE_W, PAGE_H, STAGE_LABELS } from '../types'
import { useStore } from '../store'

const THUMB_W = 168
const KIND_DOT: Record<string, string> = {
  note: '#d8c46a', image: '#9db4cc', datasheet: '#8fbf8f', sketch: '#d9a75e',
  calc: '#a98fd1', test: '#d98f8f', reference: '#7fb3cc', supplier: '#93ad83',
  aiqa: '#8f9fd9', planningdoc: '#a2adba', cad: '#7d9fc4', fea: '#a08fd0', cam: '#c49a7d',
}

/** Miniature render of a page — blocks as tinted rectangles, true to layout. */
function Thumb({ page }: { page: Page }) {
  const s = THUMB_W / PAGE_W
  return (
    <div className="thumb" style={{ width: THUMB_W, height: PAGE_H * s }}>
      {page.blocks.map((b) => (
        <div
          key={b.id}
          className="thumb-block"
          style={{
            left: b.x * s, top: b.y * s, width: b.w * s, height: b.h * s,
            background: KIND_DOT[b.kind] ?? '#ccc',
          }}
        />
      ))}
    </div>
  )
}

export function Sidebar({
  currentId, onSelect,
}: {
  currentId: string | null
  onSelect: (id: string) => void
}) {
  const { nb, dispatch } = useStore()
  const [addOpen, setAddOpen] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span>Pages</span>
        <div className="addpage">
          <button className="btn-sm" onClick={() => setAddOpen((s) => !s)}>+ Page</button>
          {addOpen && (
            <div className="addpage-menu">
              {(Object.keys(STAGE_LABELS) as StageKind[]).map((st) => (
                <button
                  key={st}
                  onClick={() => {
                    dispatch({ type: 'add-page', stage: st, afterId: currentId ?? undefined })
                    setAddOpen(false)
                  }}
                >
                  {STAGE_LABELS[st]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="page-list">
        {nb.pages.map((p, i) => (
          <div
            key={p.id}
            className={`page-item ${p.id === currentId ? 'current' : ''} ${dragId === p.id ? 'dragging' : ''}`}
            draggable
            onDragStart={() => setDragId(p.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId && dragId !== p.id) dispatch({ type: 'move-page', pageId: dragId, toIndex: i })
              setDragId(null)
            }}
            onClick={() => onSelect(p.id)}
          >
            <span className="page-num">{i + 1}</span>
            <div className="page-item-main">
              <Thumb page={p} />
              <div className="page-item-title">
                <input
                  value={p.title}
                  onChange={(e) => dispatch({ type: 'rename-page', pageId: p.id, title: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                />
                <button
                  className="page-del"
                  title="Delete page"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (confirm(`Delete page “${p.title}”?`)) dispatch({ type: 'delete-page', pageId: p.id })
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </aside>
  )
}

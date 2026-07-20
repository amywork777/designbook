import { useEffect, useRef, useState } from 'react'
import type { BlockKind, Page } from '../types'
import { PAGE_W, PAGE_H, STAGE_LABELS } from '../types'
import { useStore } from '../store'
import { BlockView } from './BlockView'

/** The bounded page canvas — scales to fit its container, accepts palette drops. */
export function PageCanvas({ page }: { page: Page }) {
  const { dispatch } = useStore()
  const wrapRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.6)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const pad = 48
      const s = Math.min((el.clientWidth - pad) / PAGE_W, (el.clientHeight - pad) / PAGE_H)
      setScale(Math.max(0.2, Math.min(s, 1.2)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Stand down while a fullscreen block editor (e.g. SketchEditor) is open — the
      // engine canvas owns its own key handling for its elements, and this handler
      // would otherwise delete the block being edited out from under the modal.
      if (document.querySelector('.sketch-editor')) return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'TEXTAREA' || tag === 'INPUT') return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        dispatch({ type: 'delete-block', pageId: page.id, blockId: selectedId })
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, page.id, dispatch])

  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-block-kind')) e.preventDefault()
      }}
      onDrop={(e) => {
        const kind = e.dataTransfer.getData('application/x-block-kind') as BlockKind
        if (!kind) return
        e.preventDefault()
        const pageEl = wrapRef.current?.querySelector('.page-surface') as HTMLElement | null
        if (!pageEl) return
        const r = pageEl.getBoundingClientRect()
        dispatch({
          type: 'add-block', pageId: page.id, kind,
          x: (e.clientX - r.left) / scale - 60,
          y: (e.clientY - r.top) / scale - 20,
        })
      }}
    >
      <div
        className="page-surface"
        style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})` }}
        onPointerDown={() => setSelectedId(null)}
      >
        <span className="stage-badge">{STAGE_LABELS[page.stage]}</span>
        {page.blocks.map((b) => (
          <BlockView
            key={b.id}
            block={b}
            pageId={page.id}
            scale={scale}
            selected={selectedId === b.id}
            onSelect={(id) => setSelectedId(id)}
          />
        ))}
        {page.blocks.length === 0 && (
          <div className="empty-page">Drag blocks from the palette below, or ask the assistant →</div>
        )}
      </div>
    </div>
  )
}

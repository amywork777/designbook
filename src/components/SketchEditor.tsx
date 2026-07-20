import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ComponentType } from 'react'
import type { SketchElement } from '../integration/block-data'
// Engine (untyped JS): default SketchCanvas; TOOLS = [{id,label,key}]. TS infers an
// overly strict prop type from the JS destructuring (every prop without a default
// value reads as required) — narrow the import to the props this host actually
// drives; SketchCanvas treats the rest as optional at runtime (defaults / `?.()`).
import SketchCanvasImpl from '../engine/canvas/SketchCanvas.jsx'
import { TOOLS } from '../engine/model.js'

type Tool = { id: string; label: string; key: string }

type SketchCanvasProps = {
  elements: SketchElement[]
  onChange: (els: SketchElement[]) => void
  tool: string
  onToolChange: (tool: string) => void
  selectedId: string | null
  onSelect: (id: string | null) => void
  onCursor: (p: { x: number; y: number }) => void
}
const SketchCanvas = SketchCanvasImpl as unknown as ComponentType<SketchCanvasProps>

/**
 * Fullscreen FBD editor. Owns elements/tool/selectedId while open; SketchCanvas
 * is controlled. We do NOT bind Escape here — the canvas's own window handler
 * clears draft/selection and resets the tool. Close via the explicit buttons.
 */
export function SketchEditor({
  initialElements, title, onSave, onClose,
}: {
  initialElements: SketchElement[]
  title: string
  onSave: (els: SketchElement[]) => void
  onClose: () => void
}) {
  const [elements, setElements] = useState<SketchElement[]>(initialElements)
  const [tool, setTool] = useState('pen')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  return createPortal(
    <div
      className="sketch-editor"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sketch-editor-bar">
        <span className="sketch-editor-title">✏️ {title}</span>
        <div className="sketch-tools">
          {(TOOLS as Tool[]).map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? 'active' : ''}
              title={t.label}
              onClick={() => setTool(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sketch-editor-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => onSave(elements)}>Done</button>
        </div>
      </div>
      <div className="sketch-editor-canvas">
        <SketchCanvas
          elements={elements}
          onChange={setElements}
          tool={tool}
          onToolChange={setTool}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onCursor={() => {}}
        />
      </div>
    </div>,
    document.body
  )
}

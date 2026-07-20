import { useEffect, useRef, useState } from 'react'
import type { Block, Iteration } from '../types'
import { BLOCK_META } from '../types'
import { useStore } from '../store'
import { CadSvg } from './CadSvg'
import { CadPreview } from './CadPreview'
import { SketchPreview } from './SketchPreview'
import { SketchEditor } from './SketchEditor'
import { isSketchData, type SketchElement } from '../integration/block-data'

const KIND_COLOR: Record<string, string> = {
  note: '#f7f3e8',
  image: '#eef2f7',
  datasheet: '#eef7ee',
  sketch: '#fdf6ec',
  calc: '#f2eefa',
  test: '#fdeeee',
  reference: '#eef6fa',
  supplier: '#f0f4ee',
  aiqa: '#eef1fd',
  planningdoc: '#f5f7fa',
  cad: '#f2f6fb',
  fea: '#f4f2fb',
  cam: '#f7f2ee',
}

function IterationRow({
  it, active, onSelect, onStatus,
}: {
  it: Iteration
  active: boolean
  onSelect: () => void
  onStatus: (s: Iteration['status']) => void
}) {
  return (
    <div className={`iter-row ${active ? 'active' : ''}`} onClick={onSelect}>
      <span className={`iter-dot ${it.status}`} />
      <span className="iter-name">v{it.version}</span>
      <span className="iter-note" title={it.note}>{it.note}</span>
      <span className="iter-actions">
        <button title="Mark final" onClick={(e) => { e.stopPropagation(); onStatus('final') }}>✓</button>
        <button title="Mark rejected" onClick={(e) => { e.stopPropagation(); onStatus('rejected') }}>✕</button>
      </span>
    </div>
  )
}

export function BlockView({
  block, pageId, selected, onSelect, scale, readOnly = false,
}: {
  block: Block
  pageId: string
  selected: boolean
  onSelect: (id: string, e?: React.PointerEvent) => void
  scale: number
  readOnly?: boolean
}) {
  const { dispatch } = useStore()
  const [editing, setEditing] = useState<'title' | 'body' | null>(null)
  const [showComments, setShowComments] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [editingSketch, setEditingSketch] = useState(false)
  const [activeIter, setActiveIter] = useState<number | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const dragRef = useRef<{ px: number; py: number; bx: number; by: number; bw: number; bh: number; mode: 'move' | 'resize' } | null>(null)

  useEffect(() => {
    if (editing === 'body') bodyRef.current?.focus()
  }, [editing])

  const meta = BLOCK_META[block.kind]
  const iters = block.iterations ?? []
  const finalIter = iters.find((i) => i.status === 'final') ?? iters[iters.length - 1]
  const shownIter = activeIter != null ? iters.find((i) => i.version === activeIter) ?? finalIter : finalIter

  function startDrag(e: React.PointerEvent, mode: 'move' | 'resize') {
    if (readOnly || editing) return
    e.stopPropagation()
    onSelect(block.id, e)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    dragRef.current = { px: e.clientX, py: e.clientY, bx: block.x, by: block.y, bw: block.w, bh: block.h, mode }
    const move = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dx = (ev.clientX - d.px) / scale
      const dy = (ev.clientY - d.py) / scale
      if (d.mode === 'move') {
        dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { x: d.bx + dx, y: d.by + dy } })
      } else {
        dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { w: d.bw + dx, h: d.bh + dy } })
      }
    }
    const up = () => {
      dragRef.current = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  function commitBody(v: string) {
    dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { body: v }, manual: true })
    setEditing(null)
  }

  const [q, a] = block.kind === 'aiqa' ? block.body.split('\n---\n') : ['', '']

  function renderBody() {
    if (editing === 'body') {
      return (
        <textarea
          ref={bodyRef}
          className="block-edit"
          defaultValue={block.body}
          onBlur={(e) => commitBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur()
            e.stopPropagation()
          }}
        />
      )
    }
    switch (block.kind) {
      case 'image':
        return (
          <div className="img-ph">
            <div className="img-ph-art">📷</div>
            <div className="img-ph-cap">{block.body || 'Drop a photo here (placeholder)'}</div>
          </div>
        )
      case 'sketch': {
        const els: SketchElement[] = isSketchData(block.data) ? block.data.elements : []
        return (
          <div className="sketch-block">
            {els.length ? (
              <SketchPreview elements={els} />
            ) : (
              <div className="sketch-empty">{block.body || 'No FBD yet'}</div>
            )}
            {!readOnly && (
              <button className="sketch-edit" onClick={() => setEditingSketch(true)}>
                Edit sketch ⤢
              </button>
            )}
            {editingSketch && (
              <SketchEditor
                initialElements={els}
                title={block.title}
                onClose={() => setEditingSketch(false)}
                onSave={(next) => {
                  dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { data: { kind: 'sketch', elements: next } } })
                  setEditingSketch(false)
                }}
              />
            )}
          </div>
        )
      }
      case 'cad':
      case 'fea': {
        const seed = shownIter?.seed ?? 42
        return (
          <div className="cad-wrap">
            <div className="cad-canvas">
              {block.kind === 'cad' && shownIter?.scad ? (
                <CadPreview scad={shownIter.scad} />
              ) : (
                <CadSvg seed={seed} mode={block.kind === 'fea' ? 'fea' : 'cad'} />
              )}
              {block.kind === 'cad' && shownIter && (
                <span className={`cad-vtag ${shownIter.status}`}>
                  v{shownIter.version} {shownIter.status === 'final' ? '✓ final' : shownIter.status}
                </span>
              )}
              {block.kind === 'cad' && !readOnly && (
                <button className="cad-open" title="Open in full CAD editor (drill-in mode)">Open in CAD editor ⤢</button>
              )}
            </div>
            {block.kind === 'cad' && iters.length > 0 && !readOnly && (
              <div className="iter-box">
                <button className="iter-toggle" onClick={() => setShowHistory((s) => !s)}>
                  {showHistory ? '▾' : '▸'} Iterations ({iters.length}) — {showHistory ? 'full history' : 'showing final only'}
                </button>
                {showHistory &&
                  iters.map((it) => (
                    <IterationRow
                      key={it.version}
                      it={it}
                      active={shownIter?.version === it.version}
                      onSelect={() => setActiveIter(it.version)}
                      onStatus={(s) =>
                        dispatch({
                          type: 'update-block', pageId, blockId: block.id,
                          patch: {
                            iterations: iters.map((x) =>
                              x.version === it.version ? { ...x, status: s } : s === 'final' && x.status === 'final' ? { ...x, status: 'rejected' } : x,
                            ),
                          },
                        })
                      }
                    />
                  ))}
              </div>
            )}
            <pre className="block-body">{block.body}</pre>
          </div>
        )
      }
      case 'aiqa':
        return (
          <div className="aiqa">
            <div className="aiqa-q">🤖 {q}</div>
            <div className="aiqa-a">{a ? `↳ ${a}` : '↳ (unanswered — reply in the AI panel)'}</div>
          </div>
        )
      case 'supplier':
        return (
          <div className="supplier">
            <span className="supplier-chip">🔗 supplier</span>
            <pre className="block-body">{block.body}</pre>
          </div>
        )
      default:
        return <pre className="block-body">{block.body || <span className="hint">{meta.hint} — double-click to edit</span>}</pre>
    }
  }

  return (
    <div
      className={`block kind-${block.kind} ${selected ? 'selected' : ''}`}
      style={{ left: block.x, top: block.y, width: block.w, height: block.h, background: KIND_COLOR[block.kind] }}
      onPointerDown={(e) => startDrag(e, 'move')}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (!readOnly && block.kind !== 'image') setEditing('body')
      }}
    >
      <div className="block-head">
        <span className="block-icon">{meta.icon}</span>
        {editing === 'title' ? (
          <input
            className="block-title-edit"
            defaultValue={block.title}
            autoFocus
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              dispatch({ type: 'update-block', pageId, blockId: block.id, patch: { title: e.target.value }, manual: true })
              setEditing(null)
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        ) : (
          <span
            className="block-title"
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (!readOnly) setEditing('title')
            }}
          >
            {block.title}
          </span>
        )}
        {block.override && <span className="override-chip" title="Manually edited after generation — deviates from planning doc">override</span>}
        {!readOnly && (
          <span className="block-tools" onPointerDown={(e) => e.stopPropagation()}>
            <button title="Comments" onClick={() => setShowComments((s) => !s)}>
              💬{block.comments?.length ? <b>{block.comments.length}</b> : null}
            </button>
            <button title="Delete block" onClick={() => dispatch({ type: 'delete-block', pageId, blockId: block.id })}>✕</button>
          </span>
        )}
      </div>
      <div className="block-content">{renderBody()}</div>
      {showComments && !readOnly && (
        <div className="comments" onPointerDown={(e) => e.stopPropagation()}>
          {(block.comments ?? []).map((c) => (
            <div key={c.id} className="comment">
              <b>{c.author}</b> {c.text}
            </div>
          ))}
          <input
            placeholder="Comment… (Enter to post)"
            onKeyDown={(e) => {
              const v = (e.target as HTMLInputElement).value.trim()
              if (e.key === 'Enter' && v) {
                dispatch({ type: 'add-comment', pageId, blockId: block.id, text: v })
                ;(e.target as HTMLInputElement).value = ''
              }
            }}
          />
        </div>
      )}
      {!readOnly && selected && <div className="resize-handle" onPointerDown={(e) => startDrag(e, 'resize')} />}
    </div>
  )
}

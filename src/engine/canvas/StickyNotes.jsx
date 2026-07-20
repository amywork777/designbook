import { useRef, useState } from 'react'

// The AI's read of the board as Post-its. Fresh notes stack in a neat column
// on the board's right edge; drag one anywhere and it stays pinned to that
// spot on the board. Constant screen size — legible at any zoom.
const STYLE = {
  intent: { bg: '#e6d27d', ink: '#38300a', label: 'WHAT I THINK THIS IS' },
  reqs: { bg: '#a9d2e6', ink: '#0e2c3a', label: 'INFERRED SO FAR' },
  question: { bg: '#e9b6c0', ink: '#3d1620', label: 'QUESTION' },
  physics: { bg: '#b7d9a4', ink: '#1e3212', label: 'PHYSICS' },
  manufacturing: { bg: '#e9c9a0', ink: '#3a2508', label: 'MANUFACTURING' },
  material: { bg: '#a4d8cd', ink: '#0d332b', label: 'MATERIAL' },
  cost: { bg: '#d5d5d5', ink: '#262626', label: 'COST' },
  safety: { bg: '#eba998', ink: '#3d1408', label: 'SAFETY' },
  offer: { bg: '#cdbbe9', ink: '#251540', label: 'OFFER' },
}

// barely-there tilt so the board still feels hand-touched
function tilt(key) {
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) & 0xffff
  return ((h % 100) / 100 - 0.5) * 2
}

export function Sticky({ note, viewport, onMove, onMoveEnd, onDismiss, onAnswer, onReply, onEdit, onPark }) {
  const dragRef = useRef(null)
  // fresh notes drag via a local transform and pin on release — pinning
  // mid-drag would reparent the node and kill the pointer capture
  const [dragOffset, setDragOffset] = useState(null)
  const [editing, setEditing] = useState(false)
  const [reanswering, setReanswering] = useState(false)
  // question notes wear their topic's color so the board groups visually
  const s =
    note.kind === 'question' && note.topic && note.topic !== 'general' && STYLE[note.topic]
      ? { ...STYLE[note.topic], label: `${STYLE[note.topic].label} ?` }
      : STYLE[note.kind] ?? STYLE.physics
  const pinned = note.x != null

  return (
    <div
      className="pointer-events-auto select-none rounded-[3px]"
      style={{
        position: pinned ? 'absolute' : 'relative',
        ...(pinned
          ? { left: (note.x - viewport.x) * viewport.zoom, top: (note.y - viewport.y) * viewport.zoom }
          : {}),
        width: 192,
        transform: `${dragOffset ? `translate(${dragOffset.dx}px, ${dragOffset.dy}px) ` : ''}rotate(${tilt(note.key)}deg)`,
        background: s.bg,
        color: s.ink,
        padding: '7px 10px 10px',
        boxShadow: '0 3px 10px rgba(0,0,0,0.35)',
        cursor: 'grab',
        // parked notes dim slightly — waiting their turn, not nagging
        ...(note.parked && !note.answer ? { opacity: 0.8, filter: 'saturate(0.65)' } : {}),
      }}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return
        e.currentTarget.setPointerCapture(e.pointerId)
        if (pinned) {
          dragRef.current = { mode: 'pinned', px: e.clientX, py: e.clientY, x: note.x, y: note.y }
        } else {
          // where the note currently sits, in board coordinates
          const board = e.currentTarget.closest('[data-board]')?.getBoundingClientRect()
          const r = e.currentTarget.getBoundingClientRect()
          dragRef.current = {
            mode: 'fresh',
            px: e.clientX,
            py: e.clientY,
            bx: viewport.x + (r.left - (board?.left ?? 0)) / viewport.zoom,
            by: viewport.y + (r.top - (board?.top ?? 0)) / viewport.zoom,
          }
        }
      }}
      onPointerMove={(e) => {
        const d = dragRef.current
        if (!d) return
        if (d.mode === 'pinned') {
          onMove(note.key, d.x + (e.clientX - d.px) / viewport.zoom, d.y + (e.clientY - d.py) / viewport.zoom)
        } else {
          setDragOffset({ dx: e.clientX - d.px, dy: e.clientY - d.py })
        }
      }}
      onDoubleClick={(e) => {
        if (!onEdit || editing) return
        if (['INPUT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) return
        if (note.text == null || note.kind === 'offer') return
        setEditing(true)
      }}
      onPointerUp={(e) => {
        const d = dragRef.current
        dragRef.current = null
        if (!d) return
        const dx = e.clientX - d.px
        const dy = e.clientY - d.py
        if (d.mode === 'fresh') {
          setDragOffset(null)
          // pin only on a real drag; a click stays in the column
          if (Math.hypot(dx, dy) > 5) {
            const x = d.bx + dx / viewport.zoom
            const y = d.by + dy / viewport.zoom
            onMove(note.key, x, y)
            onMoveEnd?.(note.key, x, y)
          }
        } else if (Math.hypot(dx, dy) > 5) {
          onMoveEnd?.(note.key, d.x + dx / viewport.zoom, d.y + dy / viewport.zoom)
        }
      }}
    >
      <div className="flex items-baseline gap-1">
        <span style={{ fontSize: 10, letterSpacing: '0.1em', opacity: 0.55, fontFamily: 'var(--sans)' }}>
          {note.parked && !note.answer ? '⏸' : '✦'} {s.label}
        </span>
        <button
          aria-label="Peel off"
          onClick={() => onDismiss(note)}
          className="ml-auto leading-none"
          style={{ fontSize: 13, opacity: 0.45, cursor: 'pointer' }}
        >
          ×
        </button>
      </div>
      {note.kind === 'reqs' ? (
        <ul className="mt-1.5 space-y-0.5" style={{ fontSize: 12, lineHeight: 1.4, fontFamily: 'var(--sans)' }}>
          {note.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : editing ? (
        <textarea
          autoFocus
          defaultValue={note.text}
          spellCheck={false}
          rows={Math.max(2, Math.ceil(note.text.length / 26))}
          onPointerDown={(e) => e.stopPropagation()}
          onInput={(e) => {
            e.target.style.height = '0px'
            e.target.style.height = `${e.target.scrollHeight}px`
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              onEdit?.(note.key, e.target.value.trim())
              setEditing(false)
            }
            if (e.key === 'Escape') setEditing(false)
          }}
          onBlur={(e) => {
            onEdit?.(note.key, e.target.value.trim())
            setEditing(false)
          }}
          className="mt-1.5 w-full resize-none rounded-sm px-1 py-0.5"
          style={{
            background: 'rgba(255,255,255,0.45)',
            border: '1px solid rgba(0,0,0,0.15)',
            fontSize: 12,
            lineHeight: 1.45,
            fontFamily: 'var(--sans)',
            color: s.ink,
            outline: 'none',
            overflow: 'hidden',
          }}
        />
      ) : (
        <p
          className="mt-1.5"
          title={onEdit ? 'Double-click to edit' : undefined}
          style={{ fontSize: 12, lineHeight: 1.45, fontFamily: 'var(--sans)' }}
        >
          {note.text}
        </p>
      )}
      {note.kind === 'question' && note.answer && !note.edited && !reanswering && (
        <button
          className="mt-1.5 block text-left"
          style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--sans)', color: s.ink, cursor: 'pointer' }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setReanswering(true)}
          title="Change this answer"
        >
          ✓ {note.answer} <span style={{ opacity: 0.4, fontWeight: 400 }}>✎</span>
        </button>
      )}
      {note.kind === 'question' && note.answer && !note.edited && reanswering && (
        <div className="mt-1.5">
          {note.options?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {note.options.map((opt) => (
                <button
                  key={opt}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    setReanswering(false)
                    if (opt !== note.answer) onAnswer(note.text, opt)
                  }}
                  className="rounded-full px-2.5 py-1"
                  style={{
                    background: opt === note.answer ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.55)',
                    border: '1px solid rgba(0,0,0,0.2)',
                    fontSize: 11.5,
                    fontFamily: 'var(--sans)',
                    fontWeight: opt === note.answer ? 700 : 500,
                    color: s.ink,
                    cursor: 'pointer',
                  }}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          <input
            autoFocus
            defaultValue={note.answer}
            spellCheck={false}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                setReanswering(false)
                const v = e.target.value.trim()
                if (v !== note.answer) onAnswer(note.text, v) // empty = back to unanswered
              }
              if (e.key === 'Escape') setReanswering(false)
            }}
            className="mt-1.5 w-full rounded-sm px-1.5 py-1"
            style={{
              background: 'rgba(255,255,255,0.5)',
              border: '1px solid rgba(0,0,0,0.12)',
              fontSize: 11.5,
              fontFamily: 'var(--sans)',
              color: s.ink,
              outline: 'none',
            }}
          />
          <div className="mt-1 flex justify-between">
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setReanswering(false)
                onAnswer(note.text, '')
              }}
              style={{ fontSize: 10, fontFamily: 'var(--sans)', opacity: 0.55, cursor: 'pointer' }}
              title="Un-answer — the question goes back to ASK ME"
            >
              ✗ clear answer
            </button>
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setReanswering(false)}
              style={{ fontSize: 10, fontFamily: 'var(--sans)', opacity: 0.55, cursor: 'pointer' }}
            >
              keep it
            </button>
          </div>
        </div>
      )}
      {(note.kind === 'question' || note.kind === 'offer') && !note.answer && note.options?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {note.options.map((opt) => (
            <button
              key={opt}
              onClick={() => onAnswer(note.text, opt)}
              onPointerDown={(e) => e.stopPropagation()}
              className="rounded-full px-2.5 py-1"
              style={{
                background: 'rgba(255,255,255,0.55)',
                border: '1px solid rgba(0,0,0,0.2)',
                fontSize: 11.5,
                fontFamily: 'var(--sans)',
                fontWeight: 500,
                color: s.ink,
                cursor: 'pointer',
              }}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
      {!['question', 'offer'].includes(note.kind) && note.reply && (
        <p className="mt-1.5" style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--sans)' }}>
          ↩ {note.reply}
        </p>
      )}
      {!['question', 'offer'].includes(note.kind) && !note.reply && (
        <input
          placeholder="reply…"
          spellCheck={false}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && e.target.value.trim()) onReply(note.key, e.target.value.trim())
          }}
          className="mt-1.5 w-full rounded-sm px-1.5 py-0.5"
          style={{
            background: 'rgba(255,255,255,0.35)',
            border: '1px solid rgba(0,0,0,0.1)',
            fontSize: 11,
            fontFamily: 'var(--sans)',
            color: s.ink,
            outline: 'none',
          }}
        />
      )}
      {note.kind === 'question' && !note.answer && !note.options?.length && (
        <input
          placeholder="answer (or sketch it)…"
          spellCheck={false}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && e.target.value.trim()) onAnswer(note.text, e.target.value)
          }}
          className="mt-2 w-full rounded-sm px-1.5 py-1"
          style={{
            background: 'rgba(255,255,255,0.5)',
            border: '1px solid rgba(0,0,0,0.12)',
            fontSize: 11.5,
            fontFamily: 'var(--sans)',
            color: s.ink,
            outline: 'none',
          }}
        />
      )}
      {note.kind === 'question' && !note.answer && onPark && (
        <div className="mt-1.5 flex justify-end">
          <button
            onClick={() => onPark(note)}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ fontSize: 10, fontFamily: 'var(--sans)', opacity: 0.55, cursor: 'pointer', letterSpacing: '0.04em' }}
            title={note.parked ? 'Move back to ASK ME' : "Park it — answer when you know"}
          >
            {note.parked ? '↩ back to ask me' : '⏸ later'}
          </button>
        </div>
      )}
    </div>
  )
}

export default function StickyNotes({ notes, noteCount = 0, freshCount = 0, viewport, interviewCount = 0, onMove, onDismiss, onAnswer, onReply, onEdit, onPark, onStartReview, onOpenBoard }) {
  const pinned = notes.filter((n) => n.x != null)
  const chip = {
    background: 'var(--bg)',
    border: '1px solid var(--edge)',
    fontFamily: 'var(--sans)',
    fontSize: 10.5,
    color: 'var(--dim)',
  }
  const per = { onMove, onDismiss, onAnswer, onReply, onEdit, onPark }
  return (
    <>
      {/* the header's Notes button carries the running count; the only pill
          over the drawing is the transient "something new landed" doorway */}
      {freshCount > 0 && (
        <div className="pointer-events-none absolute right-3 top-3 flex flex-col items-end gap-1.5">
          <button
            className="tap pointer-events-auto rounded-md px-2.5 py-1.5"
            onClick={onOpenBoard}
            title="All notes in lanes: ask me · later · decided · noted"
            style={{ ...chip, fontSize: 11, color: 'var(--note)', borderColor: 'var(--note)' }}
          >
            {freshCount} new in Notes →
          </button>
        </div>
      )}
      {pinned.map((n) => (
        <Sticky key={n.key} note={n} viewport={viewport} {...per} />
      ))}
    </>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { nextId, translateElement, CONSTRAINT_KINDS, STICKY_W, STICKY_FONT, stickyH } from '../model.js'
import { snapPoint, dist, hitTest } from '../geometry.js'
import { drawGrid, drawElement } from './draw.js'
import { importImageFile, boardSize } from './images.js'
import StickyNotes from './StickyNotes.jsx'

const LABEL_FONT = '11px system-ui, sans-serif'
const MIN_ZOOM = 0.2
const MAX_ZOOM = 4

// Inline text editor floated over the canvas; x/y arrive in screen coords.
function InlineInput({ editor, onCommit, onCancel }) {
  const ref = useRef(null)
  useEffect(() => {
    // rAF so focus lands after the opening click's own focus side effects
    const raf = requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.select()
      grow(ref.current)
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  function grow(el) {
    if (el?.tagName !== 'TEXTAREA') return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }
  if (editor.sticky) {
    // Editing a Post-it happens ON the Post-it: same paper, same wrap, and it
    // grows so every word you type stays visible.
    const z = editor.zoom ?? 1
    return (
      <textarea
        ref={ref}
        defaultValue={editor.value}
        placeholder={editor.placeholder}
        spellCheck={false}
        rows={1}
        className="absolute z-10"
        style={{
          left: editor.sx,
          top: editor.sy,
          width: STICKY_W * z,
          minHeight: stickyH('') * z,
          padding: `${6 * z}px ${9 * z}px`,
          fontSize: 12 * z,
          lineHeight: `${15 * z}px`,
          fontFamily: 'system-ui, sans-serif',
          background: '#f0e26f',
          color: '#332a08',
          border: `${z}px solid var(--select)`,
          overflowWrap: 'break-word',
          boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
          resize: 'none',
          overflow: 'hidden',
          outline: 'none',
        }}
        onInput={(e) => grow(e.target)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            onCommit(e.target.value)
          }
          if (e.key === 'Escape') onCancel()
        }}
        onBlur={(e) => onCommit(e.target.value)}
      />
    )
  }
  return (
    <input
      ref={ref}
      defaultValue={editor.value}
      placeholder={editor.placeholder}
      spellCheck={false}
      className="absolute z-10 px-1.5 py-0.5 rounded-sm text-[12px]"
      style={{
        left: editor.sx,
        top: editor.sy,
        transform: 'translate(-50%, -50%)',
        width: 110,
        fontFamily: 'var(--sans)',
        background: 'var(--panel-2)',
        border: '1px solid var(--select)',
        color: 'var(--ink)',
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') onCommit(e.target.value)
        if (e.key === 'Escape') onCancel()
      }}
      onBlur={(e) => onCommit(e.target.value)}
    />
  )
}

export default function SketchCanvas({
  elements,
  onChange,
  tool,
  onToolChange,
  selectedId,
  onSelect,
  snap,
  onCursor,
  onViewport,
  onReferenceFile,
  stickies = [],
  noteCount = 0,
  freshCount = 0,
  interviewCount = 0,
  onStickyMove,
  onStickyPark,
  onStickyDismiss,
  onStickyAnswer,
  onStickyReply,
  onStickyEdit,
  onStickyReview,
  onStickyOpenBoard,
  reading = false,
  suggestions = [],
  onAcceptSuggestion,
  fea = null,
}) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 })
  const [draft, setDraft] = useState(null)
  // editor: { targetId | pending, field, x, y (world), value, placeholder }
  const [editor, setEditor] = useState(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [imgTick, setImgTick] = useState(0)
  const dragRef = useRef(null)
  const panRef = useRef(null)
  const imagesRef = useRef(new Map())
  // touch: two pointers = pinch zoom / pan
  const touchesRef = useRef(new Map())
  const pinchRef = useRef(null)

  const viewportRef = useRef(viewport)
  viewportRef.current = viewport
  useEffect(() => {
    onViewport?.(viewport)
  }, [viewport, onViewport])

  // track container size
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // decode image elements into an id -> HTMLImageElement cache
  useEffect(() => {
    const cache = imagesRef.current
    for (const el of elements) {
      if (el.type === 'image' && !cache.has(el.id)) {
        const img = new Image()
        img.onload = () => setImgTick((t) => t + 1)
        img.src = el.src
        cache.set(el.id, img)
      }
    }
    for (const id of [...cache.keys()]) {
      if (!elements.some((el) => el.id === id)) cache.delete(id)
    }
  }, [elements])

  // render
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !size.w) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = size.w * dpr
    canvas.height = size.h * dpr
    const ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.save()
    ctx.scale(viewport.zoom, viewport.zoom)
    ctx.translate(-viewport.x, -viewport.y)
    drawGrid(ctx, viewport, size.w, size.h)
    // quick-sim stress heatmap under the drawing
    if (fea?.mesh) {
      const { nodes, tris } = fea.mesh
      for (let i = 0; i < tris.length; i++) {
        const t = fea.vm[i] / (fea.maxVM || 1)
        // blue → green → yellow → red
        const hue = (1 - Math.min(1, t)) * 230
        ctx.fillStyle = `hsla(${hue}, 85%, 55%, 0.45)`
        const [a, b, c] = tris[i]
        ctx.beginPath()
        ctx.moveTo(nodes[a][0], nodes[a][1])
        ctx.lineTo(nodes[b][0], nodes[b][1])
        ctx.lineTo(nodes[c][0], nodes[c][1])
        ctx.closePath()
        ctx.fill()
      }
      // hot-spot marker
      ctx.strokeStyle = '#ff4d4d'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(fea.maxAt[0], fea.maxAt[1], 9, 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = '11px system-ui, sans-serif'
      ctx.fillStyle = '#ff8080'
      ctx.fillText(
        `σmax ${fea.maxVM.toFixed(1)} MPa · SF ${fea.sf > 99 ? '>99' : fea.sf.toFixed(1)}`,
        fea.maxAt[0] + 14,
        fea.maxAt[1] - 8,
      )
    }
    const opts = { images: imagesRef.current }
    for (const el of elements) {
      drawElement(ctx, el, { ...opts, selected: el.id === selectedId })
    }
    // the AI's proposed marks: dashed ghosts until accepted
    for (const sug of suggestions) {
      ctx.save()
      ctx.setLineDash([6, 5])
      ctx.globalAlpha = 0.55
      drawElement(ctx, sug, opts)
      ctx.restore()
    }
    if (draft) drawElement(ctx, draft, { ...opts, draft: true })
    ctx.restore()
  }, [elements, selectedId, draft, size, viewport, imgTick, suggestions, fea])

  const toWorld = useCallback(
    (e, applySnap = true) => {
      const rect = canvasRef.current.getBoundingClientRect()
      const v = viewportRef.current
      const p = {
        x: (e.clientX - rect.left) / v.zoom + v.x,
        y: (e.clientY - rect.top) / v.zoom + v.y,
      }
      return applySnap ? snapPoint(p, snap) : p
    },
    [snap],
  )

  const toScreen = useCallback((wx, wy) => {
    const v = viewportRef.current
    return { sx: (wx - v.x) * v.zoom, sy: (wy - v.y) * v.zoom }
  }, [])

  // wheel: trackpad scroll pans, pinch / ctrl+wheel zooms toward cursor
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    function onWheel(e) {
      e.preventDefault()
      const v = viewportRef.current
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const mx = e.clientX - rect.left
        const my = e.clientY - rect.top
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * Math.exp(-e.deltaY * 0.01)))
        setViewport({
          zoom,
          x: v.x + mx / v.zoom - mx / zoom,
          y: v.y + my / v.zoom - my / zoom,
        })
      } else {
        setViewport({ ...v, x: v.x + e.deltaX / v.zoom, y: v.y + e.deltaY / v.zoom })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // space bar toggles pan mode
  useEffect(() => {
    function down(e) {
      if (e.code !== 'Space' || e.repeat) return
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      e.preventDefault()
      setSpaceDown(true)
    }
    function up(e) {
      if (e.code === 'Space') setSpaceDown(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // measure(text, role) -> rendered px width; 'label' = mono chips (force
  // magnitudes), 'sticky' = Post-it body text
  const measure = useCallback((text, role = 'label') => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return text.length * 6.6
    ctx.font = role === 'sticky' ? STICKY_FONT : LABEL_FONT
    return ctx.measureText(text).width
  }, [])

  const commitElement = useCallback(
    (el) => onChange([...elements, el]),
    [elements, onChange],
  )

  const addImageAt = useCallback(
    async (file, world) => {
      try {
        const { src, width, height } = await importImageFile(file)
        const { w, h } = boardSize(width, height)
        const at = world ?? {
          x: viewportRef.current.x + size.w / viewportRef.current.zoom / 2,
          y: viewportRef.current.y + size.h / viewportRef.current.zoom / 2,
        }
        commitElement({
          id: nextId(),
          type: 'image',
          name: file.name || 'pasted image',
          x: at.x - w / 2,
          y: at.y - h / 2,
          w,
          h,
          src,
        })
      } catch {
        /* not a decodable image */
      }
    },
    [commitElement, size],
  )

  // paste images from clipboard
  useEffect(() => {
    function onPaste(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      for (const item of e.clipboardData?.items ?? []) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) addImageAt(file, null)
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addImageAt])

  function handleDrop(e) {
    e.preventDefault()
    const world = toWorld(e, false)
    for (const file of e.dataTransfer?.files ?? []) {
      if (file.name.toLowerCase().endsWith('.stl')) {
        onReferenceFile?.(file)
      } else if (file.type.startsWith('image/')) {
        addImageAt(file, world)
      }
    }
  }

  function openEditor(cfg) {
    setEditor(cfg)
  }

  function handlePointerDown(e) {
    if (editor) return // let the input blur first
    // stop the native mousedown from moving focus (it would immediately blur
    // the inline editor this handler may open)
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)

    if (e.pointerType === 'touch') {
      const rect = canvasRef.current.getBoundingClientRect()
      touchesRef.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top })
      if (touchesRef.current.size === 2) {
        // second finger: abandon any draw in progress, start pinching
        setDraft(null)
        dragRef.current = null
        const [a, b] = [...touchesRef.current.values()]
        pinchRef.current = {
          d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          cx0: (a.x + b.x) / 2,
          cy0: (a.y + b.y) / 2,
          v0: { ...viewportRef.current },
        }
        return
      }
    }

    if (spaceDown || e.button === 1) {
      panRef.current = { sx: e.clientX, sy: e.clientY, start: { ...viewportRef.current } }
      return
    }
    if (e.button !== 0) return

    const p = toWorld(e)

    if (tool === 'select') {
      const ghost = hitTest(suggestions, p.x, p.y, measure)
      if (ghost) {
        onAcceptSuggestion?.(ghost.id)
        return
      }
      const hit = hitTest(elements, p.x, p.y, measure)
      onSelect(hit ? hit.id : null)
      if (hit) dragRef.current = { id: hit.id, last: p, moved: false }
      return
    }

    if (tool === 'pen') {
      const raw = toWorld(e, false)
      dragRef.current = { start: raw }
      setDraft({ id: 'draft', type: 'pen', points: [[raw.x, raw.y]] })
    } else if (tool === 'rect') {
      dragRef.current = { start: p }
      setDraft({ id: 'draft', type: 'rect', x: p.x, y: p.y, w: 0, h: 0 })
    } else if (tool === 'circle') {
      dragRef.current = { start: p }
      setDraft({ id: 'draft', type: 'circle', cx: p.x, cy: p.y, r: 0 })
    } else if (tool === 'line') {
      dragRef.current = { start: p }
      setDraft({ id: 'draft', type: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y })
    } else if (tool === 'force') {
      dragRef.current = { start: p }
      setDraft({ id: 'draft', type: 'force', x: p.x, y: p.y, dx: 0, dy: 0, magnitude: '' })
    } else if (tool === 'dimension') {
      dragRef.current = { start: p }
      setDraft({ id: 'draft', type: 'dimension', x1: p.x, y1: p.y, x2: p.x, y2: p.y, value: '' })
    } else if (CONSTRAINT_KINDS.includes(tool)) {
      commitElement({ id: nextId(), type: 'constraint', kind: tool, x: p.x, y: p.y })
    } else if (tool === 'text') {
      // the Note tool writes the same engineer Post-it as double-click
      const s = toScreen(p.x, p.y)
      openEditor({
        pending: { type: 'sticky', x: p.x, y: p.y },
        sx: s.sx,
        sy: s.sy,
        sticky: true,
        zoom: viewport.zoom,
        value: '',
        placeholder: 'your note…',
      })
    }
  }

  function handlePointerMove(e) {
    if (e.pointerType === 'touch' && touchesRef.current.has(e.pointerId)) {
      const rect = canvasRef.current.getBoundingClientRect()
      touchesRef.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top })
      const pinch = pinchRef.current
      if (pinch && touchesRef.current.size >= 2) {
        const [a, b] = [...touchesRef.current.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1
        const cx = (a.x + b.x) / 2
        const cy = (a.y + b.y) / 2
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinch.v0.zoom * (d / pinch.d0)))
        // keep the initial pinch center anchored, then follow the fingers
        setViewport({
          zoom,
          x: pinch.v0.x + pinch.cx0 / pinch.v0.zoom - cx / zoom,
          y: pinch.v0.y + pinch.cy0 / pinch.v0.zoom - cy / zoom,
        })
        return
      }
    }
    if (panRef.current) {
      const { sx, sy, start } = panRef.current
      setViewport({
        ...start,
        x: start.x - (e.clientX - sx) / start.zoom,
        y: start.y - (e.clientY - sy) / start.zoom,
      })
      return
    }

    const p = toWorld(e)
    onCursor(p)
    const drag = dragRef.current
    if (!drag) return

    if (tool === 'select' && drag.id) {
      const dx = p.x - drag.last.x
      const dy = p.y - drag.last.y
      if (dx || dy) {
        drag.moved = true
        drag.last = p
        onChange(elements.map((el) => (el.id === drag.id ? translateElement(el, dx, dy) : el)))
      }
      return
    }

    const s = drag.start
    if (!s) return
    if (tool === 'pen') {
      const raw = toWorld(e, false)
      setDraft((d) => {
        if (!d) return d
        const last = d.points[d.points.length - 1]
        if (dist(last[0], last[1], raw.x, raw.y) < 1.5 / viewportRef.current.zoom) return d
        return { ...d, points: [...d.points, [raw.x, raw.y]] }
      })
      return
    }
    setDraft((d) => {
      if (!d) return d
      switch (d.type) {
        case 'rect':
          return { ...d, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }
        case 'circle':
          return { ...d, r: dist(s.x, s.y, p.x, p.y) }
        case 'line':
        case 'dimension':
          return { ...d, x2: p.x, y2: p.y }
        case 'force':
          return { ...d, dx: p.x - s.x, dy: p.y - s.y }
        default:
          return d
      }
    })
  }

  function handlePointerUp(e) {
    if (e?.pointerType === 'touch') {
      touchesRef.current.delete(e.pointerId)
      if (touchesRef.current.size < 2 && pinchRef.current) {
        pinchRef.current = null
        return
      }
    }
    if (panRef.current) {
      panRef.current = null
      return
    }
    const drag = dragRef.current
    dragRef.current = null

    if (tool === 'select') return

    setDraft((d) => {
      if (!d || !drag?.start) return null
      const tooSmall =
        (d.type === 'rect' && (d.w < 3 || d.h < 3)) ||
        (d.type === 'circle' && d.r < 3) ||
        ((d.type === 'line' || d.type === 'dimension') && dist(d.x1, d.y1, d.x2, d.y2) < 3) ||
        (d.type === 'force' && dist(0, 0, d.dx, d.dy) < 8) ||
        (d.type === 'pen' && d.points.length < 3)
      if (tooSmall) return null

      const el = { ...d, id: nextId() }
      if (el.type === 'dimension') {
        el.value = `${Math.round(dist(el.x1, el.y1, el.x2, el.y2))} mm`
        commitElement(el)
        const s = toScreen((el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 10)
        openEditor({ targetId: el.id, field: 'value', ...s, value: el.value, placeholder: '100 ± 0.2 mm' })
      } else if (el.type === 'force') {
        commitElement(el)
        const s = toScreen(el.x + el.dx, el.y + el.dy - 14)
        openEditor({ targetId: el.id, field: 'magnitude', ...s, value: '', placeholder: '50 lb' })
      } else {
        commitElement(el)
      }
      return null
    })
  }

  function handleDoubleClick(e) {
    if (tool !== 'select') return
    const p = toWorld(e)
    const hit = hitTest(elements, p.x, p.y, measure)
    if (!hit) {
      // FigJam move: double-click empty board → your own sticky note
      const s = toScreen(p.x, p.y)
      openEditor({
        pending: { type: 'sticky', x: p.x, y: p.y },
        sx: s.sx,
        sy: s.sy,
        sticky: true,
        zoom: viewport.zoom,
        value: '',
        placeholder: 'your note…',
      })
      return
    }
    if (hit.type === 'sticky' || hit.type === 'text') {
      const s = toScreen(hit.x, hit.y)
      openEditor({
        targetId: hit.id,
        field: 'text',
        ...s,
        sticky: true,
        zoom: viewport.zoom,
        value: hit.text,
        placeholder: 'your note…',
      })
    } else if (hit.type === 'force') {
      const s = toScreen(hit.x + hit.dx, hit.y + hit.dy - 14)
      openEditor({ targetId: hit.id, field: 'magnitude', ...s, value: hit.magnitude, placeholder: '50 lb' })
    } else if (hit.type === 'dimension') {
      const s = toScreen((hit.x1 + hit.x2) / 2, (hit.y1 + hit.y2) / 2 - 10)
      openEditor({ targetId: hit.id, field: 'value', ...s, value: hit.value, placeholder: '100 ± 0.2 mm' })
    }
  }

  function commitEditor(value) {
    const ed = editor
    setEditor(null)
    if (!ed) return
    const v = value.trim()
    if (ed.pending) {
      if (v) commitElement({ id: nextId(), ...ed.pending, text: v })
      return
    }
    onChange(elements.map((el) => (el.id === ed.targetId ? { ...el, [ed.field]: v } : el)))
  }

  // keyboard: delete + escape (tool shortcuts live in App)
  useEffect(() => {
    function onKey(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        onChange(elements.filter((el) => el.id !== selectedId))
        onSelect(null)
      } else if (e.key === 'Escape') {
        setDraft(null)
        dragRef.current = null
        onSelect(null)
        onToolChange('select')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [elements, selectedId, onChange, onSelect, onToolChange])

  const cursor = spaceDown
    ? 'grab'
    : tool === 'select'
      ? 'default'
      : tool === 'text'
        ? 'text'
        : 'crosshair'

  return (
    <div
      ref={wrapRef}
      data-board
      className="relative h-full w-full overflow-hidden"
      style={{ background: 'var(--panel)' }}
      onDrop={handleDrop}
      onDragOver={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, cursor, touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      />
      <StickyNotes
        notes={stickies}
        noteCount={noteCount}
        freshCount={freshCount}
        viewport={viewport}
        interviewCount={interviewCount}
        onMove={onStickyMove}
        onPark={onStickyPark}
        onDismiss={onStickyDismiss}
        onAnswer={onStickyAnswer}
        onReply={onStickyReply}
        onEdit={onStickyEdit}
        onStartReview={onStickyReview}
        onOpenBoard={onStickyOpenBoard}
      />
      {reading && (
        <div
          className="pointer-events-none absolute right-3 top-3 flex items-center gap-1.5"
          style={{ fontFamily: 'var(--sans)', fontSize: 10, color: 'var(--ink-faint)' }}
        >
          <span className="inline-block h-1 w-1 animate-pulse rounded-full" style={{ background: 'var(--note)' }} />
          reading the board
        </div>
      )}
      {editor && (
        <InlineInput editor={editor} onCommit={commitEditor} onCancel={() => setEditor(null)} />
      )}
      {elements.length === 0 && !draft && !editor && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-[380px] text-center leading-relaxed" style={{ color: 'var(--ink-faint)' }}>
            <p style={{ fontSize: 15, color: 'var(--ink-muted)' }}>Sketch the part you're imagining.</p>
            <p className="mt-1.5" style={{ fontSize: 12.5 }}>
              Shapes, forces, supports — or <strong>double-click anywhere</strong> to jot a sticky
              note in your own words. <strong>+ Add</strong> brings photos, CAD files, and
              datasheets. The AI reads along and leaves sticky notes;
              <strong> Make it</strong> turns the board into a reviewed plan, then a part.
            </p>
            <p className="mt-2" style={{ fontSize: 11, fontFamily: 'var(--sans)' }}>
              {window.matchMedia?.('(pointer: coarse)').matches
                ? 'draw with one finger · two fingers pan & pinch-zoom · ? for the guide'
                : 'scroll pan · ⌘-scroll zoom · space-drag · ? for the guide'}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

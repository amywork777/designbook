// Element model. All coordinates are canvas px; 1 px = 1 mm at the sketch's
// nominal scale, y grows downward (serialization tells the LLM this).

let counter = 0
export function nextId() {
  counter += 1
  return `el_${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export const TOOLS = [
  { id: 'select', label: 'Select', key: 'v' },
  { id: 'pen', label: 'Pen', key: 'p' },
  { id: 'rect', label: 'Rect', key: 'r' },
  { id: 'circle', label: 'Circle', key: 'c' },
  { id: 'line', label: 'Line', key: 'l' },
  { id: 'force', label: 'Force', key: 'f' },
  { id: 'fixed', label: 'Fixed', key: '1' },
  { id: 'pinned', label: 'Pin', key: '2' },
  { id: 'roller', label: 'Roller', key: '3' },
  { id: 'dimension', label: 'Dim', key: 'd' },
  { id: 'text', label: 'Note', key: 't' },
]

export const CONSTRAINT_KINDS = ['fixed', 'pinned', 'roller']

// Engineer sticky notes (double-click the board): fixed width, text wraps.
// Shared by the draw pass, the hit test, AND the inline editor so the note
// never reflows when you finish typing. Pass a measure(text)->px function
// (canvas measureText with STICKY_FONT) for exact pixel wrapping; without
// one (tests, node) a character heuristic approximates it.
export const STICKY_W = 148
export const STICKY_FONT = '12px system-ui, sans-serif'
export const STICKY_PAD = 9 // side padding; the editor uses the same numbers
export const STICKY_TEXT_W = STICKY_W - 2 * STICKY_PAD - 2 // minus border
export function stickyLines(text, measure) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  const lines = []
  let cur = ''
  if (!measure) {
    for (const w of words) {
      if (cur && (cur + ' ' + w).length > 20) {
        lines.push(cur)
        cur = w
      } else {
        cur = cur ? cur + ' ' + w : w
      }
    }
    if (cur) lines.push(cur)
    return lines.length ? lines : ['']
  }
  for (const w of words) {
    const tryLine = cur ? cur + ' ' + w : w
    if (measure(tryLine) <= STICKY_TEXT_W) {
      cur = tryLine
      continue
    }
    if (cur) {
      lines.push(cur)
      cur = ''
    }
    // a single word wider than the paper breaks mid-word, like the editor
    let rest = w
    while (measure(rest) > STICKY_TEXT_W) {
      let i = 1
      while (i < rest.length - 1 && measure(rest.slice(0, i + 1)) <= STICKY_TEXT_W) i++
      lines.push(rest.slice(0, i))
      rest = rest.slice(i)
    }
    cur = rest
  }
  if (cur) lines.push(cur)
  return lines.length ? lines : ['']
}
export function stickyH(text, measure) {
  return 16 + stickyLines(text, measure).length * 15
}

export function translateElement(el, dx, dy) {
  switch (el.type) {
    case 'rect':
      return { ...el, x: el.x + dx, y: el.y + dy }
    case 'circle':
      return { ...el, cx: el.cx + dx, cy: el.cy + dy }
    case 'line':
    case 'dimension':
      return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy }
    case 'force':
    case 'constraint':
    case 'text':
    case 'sticky':
    case 'image':
      return { ...el, x: el.x + dx, y: el.y + dy }
    case 'pen':
      return { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy]) }
    default:
      return el
  }
}

// Cap a polyline at n points for compact serialization.
export function downsamplePoints(points, n = 40) {
  if (points.length <= n) return points
  const step = (points.length - 1) / (n - 1)
  return Array.from({ length: n }, (_, i) => points[Math.round(i * step)])
}

// Structured requirements captured by the intent panel; empty fields dropped.
export const EMPTY_REQUIREMENTS = {
  load: '',
  quantity: '',
  environment: '',
  material: '',
  process: '',
}

// Compact, human-readable JSON the LLM interprets. Values rounded to whole mm.
export function toSketchJSON(elements, canvas, { requirements, reference } = {}) {
  const r = (n) => Math.round(n)
  const reqs = Object.fromEntries(
    Object.entries(requirements ?? {}).filter(([, v]) => v && v.trim()),
  )
  return {
    meta: {
      units: 'mm',
      scale: '1 canvas px = 1 mm',
      axes: 'x grows right, y grows DOWN (screen coordinates)',
      canvas: { width: r(canvas.width), height: r(canvas.height) },
      ...(Object.keys(reqs).length ? { requirements: reqs } : {}),
      ...(reference
        ? {
            reference: {
              file: reference.name,
              bounding_box_mm: reference.size.map(r),
              note: 'existing part the design must interface with',
            },
          }
        : {}),
    },
    elements: elements.map((el) => {
      switch (el.type) {
        case 'rect':
          return { type: 'rect', x: r(el.x), y: r(el.y), width: r(el.w), height: r(el.h) }
        case 'circle':
          return { type: 'circle', cx: r(el.cx), cy: r(el.cy), radius: r(el.r) }
        case 'line':
          return { type: 'line', from: [r(el.x1), r(el.y1)], to: [r(el.x2), r(el.y2)] }
        case 'force':
          return {
            type: 'force',
            at: [r(el.x), r(el.y)],
            direction: [r(el.dx), r(el.dy)],
            magnitude: el.magnitude || '(unspecified)',
          }
        case 'constraint':
          return { type: 'constraint', kind: el.kind, at: [r(el.x), r(el.y)] }
        case 'dimension':
          return {
            type: 'dimension',
            from: [r(el.x1), r(el.y1)],
            to: [r(el.x2), r(el.y2)],
            value: el.value,
          }
        case 'text':
          return { type: 'annotation', at: [r(el.x), r(el.y)], text: el.text }
        case 'sticky':
          return {
            type: 'engineer_note',
            at: [r(el.x), r(el.y)],
            text: el.text,
            note: "the engineer's own sticky note — their words, weigh above everything inferred",
          }
        case 'pen':
          return {
            type: 'freehand_stroke',
            points: downsamplePoints(el.points).map(([x, y]) => [r(x), r(y)]),
          }
        case 'image':
          return {
            type: 'image',
            name: el.name,
            at: [r(el.x), r(el.y)],
            size: [r(el.w), r(el.h)],
            note: 'this image is attached to the request as a vision input',
          }
        default:
          return null
      }
    }).filter(Boolean),
  }
}

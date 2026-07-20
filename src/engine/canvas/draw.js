// Pure canvas drawing. Layer colors are semantic: geometry steel, forces
// orange, dimensions cyan, constraints green, annotations amber.
import { STICKY_W, STICKY_FONT, stickyLines } from '../model.js'

export const LAYER = {
  geo: '#c9d4e4',
  force: '#ff7847',
  dim: '#6fc3df',
  constraint: '#93c88f',
  note: '#e2c178',
  select: '#8ab4ff',
  gridDot: '#232a35',
  labelBg: 'rgba(16, 19, 24, 0.85)',
}

const LABEL_FONT = '11px system-ui, sans-serif'

// Dot grid over the visible world-space region; spacing coarsens as you zoom out.
export function drawGrid(ctx, viewport, screenW, screenH) {
  let step = 20
  while (step * viewport.zoom < 12) step *= 2
  const x0 = Math.floor(viewport.x / step) * step
  const y0 = Math.floor(viewport.y / step) * step
  const x1 = viewport.x + screenW / viewport.zoom
  const y1 = viewport.y + screenH / viewport.zoom
  const r = 0.7 / viewport.zoom
  ctx.fillStyle = LAYER.gridDot
  for (let x = x0; x < x1; x += step) {
    for (let y = y0; y < y1; y += step) {
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
}

function label(ctx, text, x, y, color) {
  ctx.font = LABEL_FONT
  const w = ctx.measureText(text).width
  ctx.fillStyle = LAYER.labelBg
  ctx.fillRect(x - w / 2 - 4, y - 9, w + 8, 15)
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y - 1)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
}

function arrowHead(ctx, x, y, angle, size = 10) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x - size * Math.cos(angle - 0.42), y - size * Math.sin(angle - 0.42))
  ctx.moveTo(x, y)
  ctx.lineTo(x - size * Math.cos(angle + 0.42), y - size * Math.sin(angle + 0.42))
  ctx.stroke()
}

export function drawElement(ctx, el, { selected = false, draft = false, images = null } = {}) {
  ctx.save()
  if (draft) ctx.globalAlpha = 0.65
  switch (el.type) {
    case 'pen':
      drawPen(ctx, el, selected)
      break
    case 'image':
      drawImage(ctx, el, selected, images)
      break
    case 'rect':
      stroke(ctx, LAYER.geo, selected)
      ctx.strokeRect(el.x + 0.5, el.y + 0.5, el.w, el.h)
      break
    case 'circle':
      stroke(ctx, LAYER.geo, selected)
      ctx.beginPath()
      ctx.arc(el.cx, el.cy, Math.max(el.r, 0.5), 0, Math.PI * 2)
      ctx.stroke()
      break
    case 'line':
      stroke(ctx, LAYER.geo, selected)
      ctx.beginPath()
      ctx.moveTo(el.x1, el.y1)
      ctx.lineTo(el.x2, el.y2)
      ctx.stroke()
      break
    case 'force':
      drawForce(ctx, el, selected)
      break
    case 'constraint':
      drawConstraint(ctx, el, selected)
      break
    case 'dimension':
      drawDimension(ctx, el, selected)
      break
    case 'text':
      drawText(ctx, el, selected)
      break
    case 'sticky':
      drawSticky(ctx, el, selected)
      break
  }
  ctx.restore()
}

// Every note on the canvas is a Post-it. The engineer's own stickies are
// classic yellow so they read as a human mark; legacy text annotations and
// AI captions get a paler amber paper.
function paperNote(ctx, el, selected, fill, ink) {
  ctx.font = STICKY_FONT
  const measure = (t) => ctx.measureText(t).width
  const lines = stickyLines(el.text, measure)
  const h = 16 + lines.length * 15
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 2
  ctx.fillStyle = fill
  ctx.fillRect(el.x, el.y, STICKY_W, h)
  ctx.restore()
  if (selected) {
    ctx.strokeStyle = LAYER.select
    ctx.lineWidth = 1.5
    ctx.strokeRect(el.x - 1.5, el.y - 1.5, STICKY_W + 3, h + 3)
  }
  ctx.fillStyle = ink
  ctx.font = STICKY_FONT
  ctx.textBaseline = 'alphabetic'
  lines.forEach((ln, i) => ctx.fillText(ln, el.x + 9, el.y + 20 + i * 15))
}

function drawSticky(ctx, el, selected) {
  paperNote(ctx, el, selected, '#f0e26f', '#332a08')
}

// Freehand ink: quadratic smoothing through midpoints.
function drawPen(ctx, el, selected) {
  const pts = el.points
  if (pts.length < 2) return
  stroke(ctx, LAYER.geo, selected, 1.8)
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1])
  ctx.stroke()
}

function drawImage(ctx, el, selected, images) {
  const img = images?.get(el.id)
  if (img?.complete && img.naturalWidth) {
    ctx.drawImage(img, el.x, el.y, el.w, el.h)
  } else {
    ctx.fillStyle = 'rgba(125, 134, 149, 0.12)'
    ctx.fillRect(el.x, el.y, el.w, el.h)
  }
  if (selected) {
    stroke(ctx, LAYER.select, true, 1.5)
    ctx.strokeRect(el.x, el.y, el.w, el.h)
  }
}

function stroke(ctx, color, selected, width = 1.5) {
  ctx.strokeStyle = selected ? LAYER.select : color
  ctx.lineWidth = selected ? width + 0.5 : width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

function drawForce(ctx, el, selected) {
  const tx = el.x + el.dx
  const ty = el.y + el.dy
  stroke(ctx, LAYER.force, selected, 2)
  ctx.beginPath()
  ctx.moveTo(el.x, el.y)
  ctx.lineTo(tx, ty)
  ctx.stroke()
  arrowHead(ctx, tx, ty, Math.atan2(el.dy, el.dx), 11)
  // anchor dot
  ctx.fillStyle = selected ? LAYER.select : LAYER.force
  ctx.beginPath()
  ctx.arc(el.x, el.y, 2.5, 0, Math.PI * 2)
  ctx.fill()
  if (el.magnitude) {
    label(ctx, el.magnitude, tx, ty - 14, selected ? LAYER.select : LAYER.force)
  }
}

const C_SIZE = 13

function drawConstraint(ctx, el, selected) {
  const { x, y } = el
  const s = C_SIZE
  stroke(ctx, LAYER.constraint, selected, 1.5)
  ctx.beginPath()
  if (el.kind === 'fixed') {
    // hatched triangle: apex at the point, base below
    ctx.moveTo(x, y)
    ctx.lineTo(x - s, y + s * 1.3)
    ctx.lineTo(x + s, y + s * 1.3)
    ctx.closePath()
    ctx.stroke()
    hatch(ctx, x - s, y + s * 1.3, 2 * s)
  } else if (el.kind === 'pinned') {
    // circle at the point over a triangle
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x - 3, y + 3)
    ctx.lineTo(x - s, y + s * 1.3)
    ctx.lineTo(x + s, y + s * 1.3)
    ctx.lineTo(x + 3, y + 3)
    ctx.stroke()
    hatch(ctx, x - s, y + s * 1.3, 2 * s)
  } else {
    // roller: circle resting on a ground line
    ctx.arc(x, y + 5, 5.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x - s, y + 11)
    ctx.lineTo(x + s, y + 11)
    ctx.stroke()
    hatch(ctx, x - s, y + 11, 2 * s)
  }
}

function hatch(ctx, x, y, width) {
  ctx.beginPath()
  for (let i = 2; i < width; i += 5) {
    ctx.moveTo(x + i, y)
    ctx.lineTo(x + i - 4, y + 5)
  }
  ctx.stroke()
}

function drawDimension(ctx, el, selected) {
  const color = selected ? LAYER.select : LAYER.dim
  stroke(ctx, LAYER.dim, selected, 1)
  const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1)
  ctx.beginPath()
  ctx.moveTo(el.x1, el.y1)
  ctx.lineTo(el.x2, el.y2)
  ctx.stroke()
  arrowHead(ctx, el.x2, el.y2, angle, 8)
  arrowHead(ctx, el.x1, el.y1, angle + Math.PI, 8)
  // perpendicular end ticks
  const px = Math.sin(angle) * 5
  const py = -Math.cos(angle) * 5
  ctx.beginPath()
  ctx.moveTo(el.x1 - px, el.y1 - py)
  ctx.lineTo(el.x1 + px, el.y1 + py)
  ctx.moveTo(el.x2 - px, el.y2 - py)
  ctx.lineTo(el.x2 + px, el.y2 + py)
  ctx.stroke()
  if (el.value) {
    label(ctx, el.value, (el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2 - 10, color)
  }
}

function drawText(ctx, el, selected) {
  paperNote(ctx, el, selected, '#e5cf8a', '#33290c')
}

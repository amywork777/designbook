// Pure geometry helpers: snapping, distances, hit testing.
import { STICKY_W, stickyH } from './model.js'

export const GRID = 10

export function snapPoint(p, snap) {
  if (!snap) return p
  return { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID }
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay)
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const lx = x2 - x1
  const ly = y2 - y1
  const lenSq = lx * lx + ly * ly
  if (lenSq === 0) return dist(px, py, x1, y1)
  let t = ((px - x1) * lx + (py - y1) * ly) / lenSq
  t = Math.max(0, Math.min(1, t))
  return dist(px, py, x1 + t * lx, y1 + t * ly)
}

const TOL = 7

// measure(text) -> approximate rendered width in px (injected so this stays pure)
export function hitElement(el, px, py, measure) {
  switch (el.type) {
    case 'rect': {
      const x0 = Math.min(el.x, el.x + el.w)
      const x1 = Math.max(el.x, el.x + el.w)
      const y0 = Math.min(el.y, el.y + el.h)
      const y1 = Math.max(el.y, el.y + el.h)
      return px >= x0 - TOL && px <= x1 + TOL && py >= y0 - TOL && py <= y1 + TOL
    }
    case 'circle':
      return dist(px, py, el.cx, el.cy) <= el.r + TOL
    case 'line':
    case 'dimension':
      return distToSegment(px, py, el.x1, el.y1, el.x2, el.y2) <= TOL
    case 'force': {
      const onShaft = distToSegment(px, py, el.x, el.y, el.x + el.dx, el.y + el.dy) <= TOL + 2
      if (onShaft) return true
      if (el.magnitude) {
        const w = measure(el.magnitude)
        const lx = el.x + el.dx
        const ly = el.y + el.dy
        return px >= lx - w / 2 - 4 && px <= lx + w / 2 + 4 && py >= ly - 26 && py <= ly + 6
      }
      return false
    }
    case 'pen': {
      const pts = el.points
      for (let i = 0; i < pts.length - 1; i++) {
        if (distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= TOL) return true
      }
      return false
    }
    case 'image':
      return px >= el.x && px <= el.x + el.w && py >= el.y && py <= el.y + el.h
    case 'constraint':
      return dist(px, py, el.x, el.y) <= 18
    case 'text': // legacy annotations draw as Post-its too — same box as sticky
    case 'sticky':
      return px >= el.x && px <= el.x + STICKY_W && py >= el.y && py <= el.y + stickyH(el.text, measure ? (t) => measure(t, 'sticky') : undefined)
    default:
      return false
  }
}

// Topmost hit wins (elements later in the array draw on top).
export function hitTest(elements, px, py, measure) {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitElement(elements[i], px, py, measure)) return elements[i]
  }
  return null
}

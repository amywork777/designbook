import { useEffect, useRef } from 'react'
import type { SketchElement } from '../integration/block-data'
// Engine (untyped JS): drawElement(ctx, el) — element coords are world space.
import { drawElement } from '../engine/canvas/draw.js'

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** Axis-aligned world bounds over all elements, or null if there are none. */
export function boundsOf(elements: SketchElement[]): Bounds | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const add = (x: number, y: number) => {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  for (const el of elements) {
    switch (el.type) {
      case 'rect': case 'image': add(el.x, el.y); add(el.x + el.w, el.y + el.h); break
      case 'circle': add(el.cx - el.r, el.cy - el.r); add(el.cx + el.r, el.cy + el.r); break
      case 'line': case 'dimension': add(el.x1, el.y1); add(el.x2, el.y2); break
      case 'force': add(el.x, el.y); add(el.x + el.dx, el.y + el.dy); break
      case 'constraint': case 'text': case 'sticky': add(el.x, el.y); add(el.x + 20, el.y + 20); break
      case 'pen': for (const [px, py] of el.points) add(px, py); break
    }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY }
}

/** Read-only render of an FBD elements array, fit into the preview box. */
export function SketchPreview({ elements }: { elements: SketchElement[] }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      const cssW = Math.max(1, rect.width), cssH = Math.max(1, rect.height)
      canvas.width = Math.round(cssW * dpr)
      canvas.height = Math.round(cssH * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssW, cssH)

      const b = boundsOf(elements)
      if (!b) return
      const pad = 16
      const w = Math.max(1, b.maxX - b.minX), h = Math.max(1, b.maxY - b.minY)
      const s = Math.min((cssW - pad * 2) / w, (cssH - pad * 2) / h, 4)
      const tx = (cssW - w * s) / 2 - b.minX * s
      const ty = (cssH - h * s) / 2 - b.minY * s
      ctx.save()
      ctx.setTransform(s * dpr, 0, 0, s * dpr, tx * dpr, ty * dpr)
      for (const el of elements) drawElement(ctx, el)
      ctx.restore()
    }

    draw()
    // Blocks are resizable — re-fit when the container box changes, not just on elements change.
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [elements])

  return <canvas ref={ref} className="sketch-preview-canvas" />
}

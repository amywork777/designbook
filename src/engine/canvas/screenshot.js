// Screenshot of the drawn board — the model's "eyes" on true spatial layout
// (tldraw-style dual perception: picture + structured JSON).
export function screenshotBoard(maxDim = 1024) {
  const canvas = document.querySelector('canvas')
  if (!canvas || !canvas.width) return null
  const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height))
  const out = document.createElement('canvas')
  out.width = Math.round(canvas.width * scale)
  out.height = Math.round(canvas.height * scale)
  const ctx = out.getContext('2d')
  // opaque backdrop so the dark theme doesn't come through as transparency
  ctx.fillStyle = '#151920'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0, out.width, out.height)
  return out.toDataURL('image/jpeg', 0.8)
}

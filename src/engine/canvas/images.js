// Import an image file: downscale to keep vision payloads and memory sane,
// return a JPEG data URL plus natural dimensions.
const MAX_DIM = 1024

export async function importImageFile(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_DIM / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return { src: canvas.toDataURL('image/jpeg', 0.82), width: w, height: h }
}

// Display size on the board: cap the long edge at 360 world units.
export function boardSize(width, height, maxEdge = 360) {
  const s = Math.min(1, maxEdge / Math.max(width, height))
  return { w: Math.round(width * s), h: Math.round(height * s) }
}

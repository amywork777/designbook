// First-article check, ported from the text-to-cad skill's validate step:
// the model declares the size it intends (EXPECTED_SIZE_MM comment), we
// measure what actually compiled, and a disagreement goes back for repair.

// Bounding-box size of an ASCII STL (openscad-wasm output), in mm.
export function stlSize(stl) {
  if (typeof stl !== 'string') return null
  const re = /vertex\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)\s+(-?[\d.eE+]+)/g
  let m
  let n = 0
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  while ((m = re.exec(stl))) {
    n++
    const x = +m[1], y = +m[2], z = +m[3]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  if (!n) return null
  return [maxX - minX, maxY - minY, maxZ - minZ]
}

// The size the model declared for its own part, or null.
export function expectedSize(code) {
  const m = String(code ?? '').match(
    /EXPECTED_SIZE_MM:\s*([\d.]+)\s*[x×,\s]\s*([\d.]+)\s*[x×,\s]\s*([\d.]+)/i,
  )
  return m ? [+m[1], +m[2], +m[3]] : null
}

const fmt = (dims) => dims.map((v) => Math.round(v * 10) / 10).join(' × ')

// Orientation-independent compare (sorted triples) so an axis-naming
// difference never triggers a false repair. Returns null when the part is
// within 2 mm or 5% per dimension, else the two sizes ready for a prompt.
export function sizeMismatch(expected, actual) {
  const e = [...expected].sort((a, b) => a - b)
  const a = [...actual].sort((x, y) => x - y)
  const off = e.some((v, i) => {
    const d = Math.abs(a[i] - v)
    return d > 2 && d / Math.max(v, 1) > 0.05
  })
  return off ? { expected: fmt(e), actual: fmt(a) } : null
}

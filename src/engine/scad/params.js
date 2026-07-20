// CADAM-style parametric controls: pull `name = number; // comment`
// assignments out of the OpenSCAD source and expose them as sliders,
// so dimensions tune instantly without AI reprocessing.

const ASSIGN_RE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\s*;\s*(?:\/\/\s*(.*))?$/

export function parseParams(code) {
  if (!code) return []
  const params = []
  for (const line of code.split('\n')) {
    // stop scanning once real geometry starts; params live in the header
    if (/^\s*(module|function)\b/.test(line)) break
    const m = line.match(ASSIGN_RE)
    if (!m) continue
    const [, name, num, comment] = m
    if (name === 'fn') continue
    params.push({ name, value: parseFloat(num), comment: comment?.trim() ?? '' })
  }
  return params
}

export function applyParam(code, name, value) {
  const re = new RegExp(`^(\\s*${name}\\s*=\\s*)-?\\d+(?:\\.\\d+)?(\\s*;)`, 'm')
  const rounded = Math.round(value * 100) / 100
  return code.replace(re, `$1${rounded}$2`)
}

// Slider range/step heuristics around the authored value.
export function sliderConfig(value) {
  const v = Math.abs(value)
  if (v < 1e-9) return { min: -10, max: 10, step: 0.5 }
  const step = v < 2 ? 0.1 : v < 20 ? 0.5 : v < 100 ? 1 : 5
  const min = value > 0 ? 0 : value * 3
  const max = value > 0 ? Math.ceil((value * 3) / step) * step : 0
  return { min, max, step }
}

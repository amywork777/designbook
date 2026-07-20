// The document's shared variable space (WORC-style spine): named,
// unit-carrying quantities that live in sketch dimensions and OpenSCAD
// parameters at once. Same name = same variable; edits propagate both ways.
import { applyParam } from '../scad/params.js'

// "L = 100 mm" | "100 mm" | "50lb" | "hole_r=4"
const QTY_RE = /^\s*(?:([A-Za-z_][A-Za-z0-9_]*)\s*=)?\s*(-?\d+(?:\.\d+)?)\s*([A-Za-z°%][A-Za-z0-9/·°%*^-]*)?\s*$/

export function parseQuantity(str) {
  // tolerances ride along for humans; the variable carries the nominal
  const m = String(str ?? '').replace(/±\s*\d+(?:\.\d+)?/, '').match(QTY_RE)
  if (!m) return null
  const [, name, num, unit] = m
  return { name: name ?? null, value: parseFloat(num), unit: unit ?? '' }
}

export function formatQuantity({ name, value, unit }) {
  const v = Math.round(value * 100) / 100
  return `${name ? `${name} = ` : ''}${v}${unit ? ` ${unit}` : ''}`
}

// Collect the registry from every layer of the doc.
// Returns [{ name, value, unit, sources: ['sketch'|'model', ...], dimId?, synced }]
export function collectVariables({ elements = [], params = [] }) {
  const byName = new Map()

  for (const el of elements) {
    if (el.type !== 'dimension') continue
    const q = parseQuantity(el.value)
    if (!q?.name) continue
    byName.set(q.name, {
      name: q.name,
      value: q.value,
      unit: q.unit || 'mm',
      sources: ['sketch'],
      dimId: el.id,
      synced: true,
    })
  }

  for (const p of params) {
    const existing = byName.get(p.name)
    if (existing) {
      existing.sources.push('model')
      existing.synced = Math.abs(existing.value - p.value) < 1e-9
      // the model is what actually renders; surface its value
      existing.modelValue = p.value
    } else {
      byName.set(p.name, {
        name: p.name,
        value: p.value,
        unit: 'mm',
        sources: ['model'],
        synced: true,
      })
    }
  }

  return [...byName.values()]
}

// Set a variable to a new value across every layer it lives in.
// Returns { elements, code } with only the touched layer(s) replaced.
export function applyVariable(variable, newValue, { elements, code }) {
  let nextElements = elements
  let nextCode = code
  if (variable.dimId) {
    nextElements = elements.map((el) =>
      el.id === variable.dimId
        ? { ...el, value: formatQuantity({ name: variable.name, value: newValue, unit: variable.unit }) }
        : el,
    )
  }
  if (variable.sources.includes('model')) {
    nextCode = applyParam(code, variable.name, newValue)
  }
  return { elements: nextElements, code: nextCode }
}

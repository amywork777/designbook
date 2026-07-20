// Ambient interpretation: the AI reads the board as the engineer works —
// no prompt, no button. These helpers merge each fresh read into state
// without clobbering anything the human wrote or answered.

// Stable fingerprint of the drawable board state (ignores selection etc.).
export function boardKey(elements) {
  return elements
    .map((el) => {
      switch (el.type) {
        case 'rect': return `r${el.x | 0},${el.y | 0},${el.w | 0},${el.h | 0}`
        case 'circle': return `c${el.cx | 0},${el.cy | 0},${el.r | 0}`
        case 'line': return `l${el.x1 | 0},${el.y1 | 0},${el.x2 | 0},${el.y2 | 0}`
        case 'force': return `f${el.x | 0},${el.y | 0},${el.dx | 0},${el.dy | 0},${el.magnitude}`
        case 'constraint': return `k${el.kind}${el.x | 0},${el.y | 0}`
        case 'dimension': return `d${el.x1 | 0},${el.y1 | 0},${el.x2 | 0},${el.y2 | 0},${el.value}`
        case 'text': return `t${el.x | 0},${el.y | 0},${el.text}`
        case 'pen': return `p${el.points.length},${el.points[0]?.[0] | 0},${el.points[el.points.length - 1]?.[1] | 0}`
        case 'image': return `i${el.name},${el.x | 0},${el.y | 0}`
        default: return ''
      }
    })
    .sort()
    .join('|')
}

// Semantic-ish fingerprint of the board CONTENT: what's on it, not where it
// sits. Reads shouldn't re-fire when the engineer just rearranges the board.
export function contentKey(elements) {
  const b = (n) => Math.round((n ?? 0) / 50)
  return elements
    .map((el) => {
      switch (el.type) {
        case 'rect': return `r${b(el.w)}x${b(el.h)}`
        case 'circle': return `c${b(el.r)}`
        case 'line': return `l${b(Math.hypot(el.x2 - el.x1, el.y2 - el.y1))}`
        case 'dimension': return `d${el.value}`
        case 'force': return `f${el.magnitude}|${Math.round(Math.atan2(el.dy, el.dx) * 2)}`
        case 'constraint': return `k${el.kind}`
        case 'text': return `t${el.text}`
        case 'sticky': return `s${el.text}`
        case 'pen': return `p${Math.round(el.points.length / 10)}`
        case 'image': return `i${el.name}`
        default: return ''
      }
    })
    .sort()
    .join('|')
}

export function normalizeQuestion(q) {
  return String(q).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
}

// New questions replace old *unanswered* ones; answered Q&A always survives.
// Matching is fuzzy-normalized so rephrasings don't sneak back in.
export function mergeQuestions(existing, incoming) {
  const answered = existing.filter((qa) => qa.a.trim())
  const seen = new Set(answered.map((qa) => normalizeQuestion(qa.q)))
  const fresh = []
  for (const qa of incoming) {
    const k = normalizeQuestion(qa.q)
    if (seen.has(k)) continue
    seen.add(k)
    fresh.push(qa)
  }
  return [...answered, ...fresh].slice(0, 5)
}

// The AI only fills requirement fields the human left empty.
export function fillEmptyRequirements(existing, inferred) {
  const next = { ...existing }
  for (const [k, v] of Object.entries(inferred ?? {})) {
    if (!next[k]?.trim() && v?.trim()) next[k] = v
  }
  return next
}

// --- co-author layer -------------------------------------------------------

const center = (el) => {
  switch (el.type) {
    case 'rect': return [el.x + el.w / 2, el.y + el.h / 2, Math.max(el.w, el.h)]
    case 'circle': return [el.cx, el.cy, el.r * 2]
    case 'line':
    case 'dimension': return [(el.x1 + el.x2) / 2, (el.y1 + el.y2) / 2, Math.hypot(el.x2 - el.x1, el.y2 - el.y1)]
    case 'force': return [el.x, el.y, Math.hypot(el.dx, el.dy)]
    case 'constraint': return [el.x, el.y, 26]
    case 'text': return [el.x, el.y, 0]
    default: return null
  }
}

// The interpret pass redraws the whole board cleanly; only ghost the marks
// that are genuinely new information — skip anything the engineer already
// drew as a typed element (same type, roughly same place and size).
export function dedupeSuggestions(suggested, existing) {
  return suggested.filter((sug) => {
    const sc = center(sug)
    if (!sc) return false
    return !existing.some((el) => {
      if (el.type !== sug.type) return false
      if (el.type === 'constraint' && el.kind !== sug.kind) return false
      const ec = center(el)
      if (!ec) return false
      const near = Math.hypot(sc[0] - ec[0], sc[1] - ec[1]) < 45
      const sizeOk = ec[2] === 0 || sc[2] === 0 || (sc[2] / ec[2] > 0.6 && sc[2] / ec[2] < 1.7)
      return near && sizeOk
    })
  })
}

// Human-readable deltas between two board states, newest context for the AI.
export function diffElements(prev, next) {
  const out = []
  const prevIds = new Map(prev.map((el) => [el.id, el]))
  const nextIds = new Set(next.map((el) => el.id))
  for (const el of next) {
    const was = prevIds.get(el.id)
    if (!was) {
      const label = el.type === 'constraint' ? `${el.kind} support` : el.type
      const detail = el.magnitude || el.value || el.text || ''
      out.push(`added ${label}${detail ? ` "${detail}"` : ''}`)
    } else if (JSON.stringify(was) !== JSON.stringify(el)) {
      const detail = el.magnitude || el.value || el.text || ''
      out.push(`changed ${el.type}${detail ? ` to "${detail}"` : ''}`)
    }
  }
  for (const el of prev) {
    if (!nextIds.has(el.id)) out.push(`deleted ${el.type}`)
  }
  return out
}

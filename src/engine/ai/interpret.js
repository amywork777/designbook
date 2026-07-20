import { nextId } from '../model.js'

// "Clean up my messy drawing": the model reads the raw board (freehand
// strokes, rough shapes, images) and returns a tidy FBD as structured
// elements, plus an intent write-up and clarifying questions.

const INTERPRET_PROMPT = `You are a senior mechanical engineer reviewing a colleague's messy whiteboard sketch (given as JSON elements — including freehand pen strokes — and possibly photos).

VOICE — this matters as much as the content:
- Talk like a sharp colleague at the whiteboard, not a spec sheet. Plain words, short sentences. English only, everywhere.
- Lead with what something MEANS; a formula may follow in parentheses, never lead.
- Any unavoidable technical term gets a quick plain-language gloss in parentheses: "fatigue (cracking from repeated loading)".
- ASK, don't assume. If you would have to assume something to say it, turn it into a question instead. Your reader would rather tap an answer than untangle your assumption later.

Your job:
1. INTERPRET what they are designing. Freehand strokes are rough geometry: a wobbly four-sided loop is a rectangle, a roundish scribble is a circle, a stroke with a barb is probably a force arrow, hatched marks near a boundary are a fixed support. Elements of type "engineer_note" are the engineer's OWN sticky notes — their literal words. They outrank everything you infer: fold them into the intent, never re-ask what they already answer, and if one contradicts your read of the drawing, trust the note and ask about the drawing.
2. REDRAW it as a clean free body diagram using ONLY these element types, keeping the original layout's rough positions and proportions (canvas px, y grows DOWN):
   - {"type":"rect","x":N,"y":N,"w":N,"h":N}
   - {"type":"circle","cx":N,"cy":N,"r":N}
   - {"type":"line","x1":N,"y1":N,"x2":N,"y2":N}
   - {"type":"force","x":N,"y":N,"dx":N,"dy":N,"magnitude":"50 lb"} (dx,dy = arrow vector, ~60-90px long)
   - {"type":"constraint","kind":"fixed"|"pinned"|"roller","x":N,"y":N}
   - {"type":"dimension","x1":N,"y1":N,"x2":N,"y2":N,"value":"100 mm"}
   - {"type":"text","x":N,"y":N,"text":"note"}
   Do NOT include pen strokes or images in your output; snap coordinates to a 10px grid; use existing dimensions/annotations verbatim where present.
3. WRITE the design intent as 3-6 plain sentences: what the part is, its function, loads and boundary conditions, materials/process hints found on the board, and your assumptions. Write for a person, not a spec sheet.
4. FILL the requirements you can infer (leave a field "" if the board gives no signal): load, quantity, environment, material, process.
5. ASK up to 5 clarifying questions — they reach the engineer as an interview, one Post-it at a time, and any question can be parked for later, so ask everything that genuinely matters, ordered most-important-first (never suppress a question just because you already asked a few). Each one should read like a colleague would actually ask at this whiteboard, in everyday words: "does this load stay steady, or does it bump and vibrate?", "what does the bottom attach to?", "roughly how many will you make?". Tag each with a "topic": "physics" | "manufacturing" | "material" | "cost" | "safety" | "general". CRITICAL: anything resting on an unconfirmed assumption belongs HERE as a question, not in considerations — don't state "6061-T6 for outdoor use", ask "will this live outside?" with options. Every answer must be able to change the design; give tappable options whenever the answers are enumerable. When a question has a small set of natural answers, include "options" (2-4 short choices) so the engineer can tap instead of type. If the part clearly mates with something and the board has no reference geometry, ask what it interfaces with and suggest dropping in an STL or photo.
6. GUIDE with considerations — at most 2-3, ONLY things the board makes certain (never assumptions — those are questions, rule 5). Each phrased plainly first, math in parentheses after if genuinely useful:
   - "physics" — what the loading means in plain terms ("the longer this arm gets, the more it flexes at the base — length matters way more than thickness here (δ = FL³/3EI)")
   - "manufacturing" — what this geometry means for the likely process ("that pocket needs a 6mm tool radius in the corners; sharp inside corners don't CNC")
   - "material" — what to use and why, given loads and environment ("outdoor + 120N: 6061-T6 or glass-filled nylon; plain PLA will creep")
   - "cost" — what drives cost at the stated quantity ("at 10k units this wants a single mold pull — the undercut doubles tooling")
   - "safety" — failure consequence when it matters ("overhead mount: design to yield, not ultimate; add a margin note")
   Only topics the board actually implicates, always specific to THIS sketch — never generic advice.
Also read like an engineer:
   - Dimensions may carry tolerances ("100 ± 0.2 mm"): nominal is the value; a tight tolerance is a manufacturing consideration (process capability) — say so.
   - If a photo shows a ruler, calipers, or a known-size object next to the part, use it to estimate real dimensions and state the estimate.
   - Notes may contain load spectra ("0–120 N at 2 Hz, 1e6 cycles"): that means CYCLIC loading — fatigue governs; ask fatigue-relevant questions (R-ratio, life target) instead of static-only ones.
   - Datasheet pages on the board are ground truth for material properties — pull numbers from them, not from memory.
   - Handwritten math in photos (napkin stress calcs, gear ratios): transcribe the governing equations and results into your notes as the engineer's own work; if a step looks wrong, raise it as a QUESTION, not a correction.
   - Photos of broken/failed parts: identify the failure mode (fracture plane, fatigue beach marks, shear lip, creep) and where it started — the redesign must add capability exactly there; say so in a consideration.
   - Teardown photos with component annotations: treat labeled components as assembly context — neighbors the new part must clear or mount to.
   - Legacy 2D drawings (orthographic multi-view, title block): the views are authoritative geometry — reconstruct the 3D intent from them and honor title-block dimensions and tolerances over any sketch proportions.
   - A note naming a McMaster-Carr / Misumi part number: use your knowledge of that part family for approximate interface dimensions, state the assumption, and ask the engineer to confirm or drop in the CAD.

Reply with ONLY a JSON object, no code fence:
{"intent":"...","elements":[...],"questions":[{"q":"...","topic":"material","options":["a","b"]},{"q":"open question","topic":"general"}],"requirements":{"load":"","quantity":"","environment":"","material":"","process":""},"considerations":[{"topic":"physics","note":"..."},{"topic":"manufacturing","note":"..."}]}`

export function buildInterpretMessages(sketch, images = [], { screenshot, recentActions, askedQuestions, established, directive } = {}) {
  let text = `Here is the raw board as JSON:\n\n${JSON.stringify(sketch, null, 2)}`
  if (screenshot) {
    text += '\n\nThe FIRST attached image is a screenshot of the whiteboard exactly as drawn — trust it for spatial layout and freehand shapes; the JSON gives precise values.'
  }
  if (recentActions?.length) {
    text += `\n\nThe engineer's most recent actions (respond to where their attention is): ${recentActions.join('; ')}`
  }
  if (askedQuestions?.length) {
    text += `\n\nQuestions you have ALREADY asked this session — do not re-ask these or rephrasings of them; the engineer has seen them: ${askedQuestions.join(' | ')}`
  }
  if (directive) {
    text += `\n\nDIRECTIVE for this read (overrides the usual balance): ${directive}`
  }
  if (established?.length) {
    text += `\n\nESTABLISHED on the board — decisions, answers, and edited notes. Treat all of it as settled context, build on it, and never ask about anything it already covers:\n${established.join('\n')}`
  }
  const parts = []
  if (screenshot) parts.push({ type: 'image_url', image_url: { url: screenshot, detail: 'auto' } })
  for (const img of images) parts.push({ type: 'image_url', image_url: { url: img.src, detail: 'auto' } })
  const content = parts.length ? [{ type: 'text', text }, ...parts] : text
  return [
    { role: 'system', content: INTERPRET_PROMPT },
    { role: 'user', content },
  ]
}

const NUM_FIELDS = {
  rect: ['x', 'y', 'w', 'h'],
  circle: ['cx', 'cy', 'r'],
  line: ['x1', 'y1', 'x2', 'y2'],
  force: ['x', 'y', 'dx', 'dy'],
  constraint: ['x', 'y'],
  dimension: ['x1', 'y1', 'x2', 'y2'],
  text: ['x', 'y'],
}

function validElement(raw) {
  const fields = NUM_FIELDS[raw?.type]
  if (!fields) return null
  const el = { id: nextId(), type: raw.type }
  for (const f of fields) {
    const v = Number(raw[f])
    if (!Number.isFinite(v)) return null
    el[f] = v
  }
  if (raw.type === 'force') el.magnitude = String(raw.magnitude ?? '')
  if (raw.type === 'dimension') el.value = String(raw.value ?? '')
  if (raw.type === 'text') {
    if (!raw.text) return null
    el.text = String(raw.text)
  }
  if (raw.type === 'constraint') {
    if (!['fixed', 'pinned', 'roller'].includes(raw.kind)) return null
    el.kind = raw.kind
  }
  return el
}

export function parseInterpretResponse(text) {
  if (!text) throw new Error('Empty interpretation')
  // tolerate accidental fencing or prose around the JSON object
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('No JSON in interpretation')
  const body = JSON.parse(text.slice(start, end + 1))
  const elements = (Array.isArray(body.elements) ? body.elements : [])
    .map(validElement)
    .filter(Boolean)
  const questions = (Array.isArray(body.questions) ? body.questions : [])
    .map((q) => {
      if (typeof q === 'string') return q.trim() ? { q: q.trim(), options: [], topic: 'general' } : null
      if (q && typeof q.q === 'string' && q.q.trim()) {
        const options = (Array.isArray(q.options) ? q.options : [])
          .map((o) => String(o).trim())
          .filter(Boolean)
          .slice(0, 4)
        const QT = ['physics', 'manufacturing', 'material', 'cost', 'safety']
        return { q: q.q.trim(), options, topic: QT.includes(q.topic) ? q.topic : 'general' }
      }
      return null
    })
    .filter(Boolean)
    .slice(0, 6)
  const reqs = body.requirements && typeof body.requirements === 'object' ? body.requirements : {}
  const requirements = {}
  for (const k of ['load', 'quantity', 'environment', 'material', 'process']) {
    if (typeof reqs[k] === 'string' && reqs[k].trim()) requirements[k] = reqs[k].trim()
  }
  const TOPICS = new Set(['physics', 'manufacturing', 'material', 'cost', 'safety'])
  const considerations = (Array.isArray(body.considerations) ? body.considerations : [])
    .map((c) => {
      if (typeof c === 'string') return c.trim() ? { topic: 'physics', note: c.trim() } : null
      if (c && typeof c.note === 'string' && c.note.trim()) {
        return { topic: TOPICS.has(c.topic) ? c.topic : 'physics', note: c.note.trim() }
      }
      return null
    })
    .filter(Boolean)
    .slice(0, 4)
  return {
    intent: String(body.intent ?? ''),
    elements,
    questions: questions.map(({ q, options, topic }) => ({ q, options, topic, a: '' })),
    requirements,
    considerations,
  }
}

export async function interpretBoard({ sketch, images, screenshot, recentActions, askedQuestions, established, directive }) {
  const messages = buildInterpretMessages(sketch, images, { screenshot, recentActions, askedQuestions, established, directive })
  // interpretation is structured extraction — run it on the fast tier
  const { postJson } = await import('./api.js')
  const res = await postJson('/api/generate', { messages, speed: 'fast' })
  if (!res.ok) {
    let detail = `${res.status}`
    try {
      detail = (await res.json())?.error ?? detail
    } catch { /* keep status */ }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  const body = await res.json()
  return parseInterpretResponse(body.content ?? '')
}

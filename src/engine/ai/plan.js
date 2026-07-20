// Stage 2: the engineering planning doc — the human-reviewable checkpoint
// between messy intent and precise geometry. Structured, auditable, editable.
import { postJson } from './api.js'

const PLAN_PROMPT = `You are an engineering planning assistant. Synthesize the messy inputs on this whiteboard (sketch JSON, photos, datasheets, reference geometry, notes, sim results, answered questions) into a structured engineering plan that can drive CAD generation.

Do NOT design geometry. Your job is the checkpoint: structure what is known, flag what is not. Flag uncertainties rather than guessing — wrong geometry is expensive.

VOICE: write every entry in plain language a smart non-specialist could follow. Keep all the numbers; translate the jargon (short parenthetical gloss when a technical term is unavoidable). Prefer open_questions over assumptions wherever a human could simply answer — an assumption is a question you failed to ask.

Reply with ONLY a JSON object, no code fence:
{
  "functional_requirements": ["what the part must do — loads, temperatures, cycles, environment, lifespan; one requirement per string"],
  "geometry_constraints": ["envelope, keep-outs, mating faces, mounting interfaces, clearances"],
  "material_process": {"material": "...", "process": "...", "rationale": "why this pairing, given quantity/loads/environment"},
  "critical_dimensions": [{"name":"snake_case_name","value":"100 mm","tightness":"tight|loose","why":"..."}],
  "standard_hardware": [{"item":"M4 socket head cap screw","spec":"ISO 4762, 12mm","part_number":"McMaster 91290A130 (verify)"}],
  "open_questions": [{"q":"ambiguity that needs the engineer before proceeding","options":["a","b"]}],
  "assumptions": ["anything inferred rather than stated — every one of these is a risk"]
}
Rules: every section may be empty ([]) if the board gives nothing. critical_dimensions should reuse the sketch's variable names where they exist. Part numbers from memory must say "(verify)". Max 8 items per section.`

function strList(arr, max = 8) {
  return (Array.isArray(arr) ? arr : []).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, max)
}

export function parsePlanResponse(text) {
  if (!text) throw new Error('Empty plan')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('No JSON in plan')
  const body = JSON.parse(text.slice(start, end + 1))
  const mp = body.material_process ?? {}
  return {
    functional_requirements: strList(body.functional_requirements),
    geometry_constraints: strList(body.geometry_constraints),
    material_process: {
      material: String(mp.material ?? '').trim(),
      process: String(mp.process ?? '').trim(),
      rationale: String(mp.rationale ?? '').trim(),
    },
    critical_dimensions: (Array.isArray(body.critical_dimensions) ? body.critical_dimensions : [])
      .map((d) => ({
        name: String(d?.name ?? '').trim(),
        value: String(d?.value ?? '').trim(),
        tightness: d?.tightness === 'tight' ? 'tight' : 'loose',
        why: String(d?.why ?? '').trim(),
      }))
      .filter((d) => d.name)
      .slice(0, 8),
    standard_hardware: (Array.isArray(body.standard_hardware) ? body.standard_hardware : [])
      .map((h) => ({
        item: String(h?.item ?? '').trim(),
        spec: String(h?.spec ?? '').trim(),
        part_number: String(h?.part_number ?? '').trim(),
      }))
      .filter((h) => h.item)
      .slice(0, 8),
    open_questions: (Array.isArray(body.open_questions) ? body.open_questions : [])
      .map((q) => {
        if (typeof q === 'string') return q.trim() ? { q: q.trim(), options: [] } : null
        if (q?.q) {
          return {
            q: String(q.q).trim(),
            options: strList(q.options, 4),
          }
        }
        return null
      })
      .filter(Boolean)
      .slice(0, 6),
    assumptions: strList(body.assumptions),
  }
}

export function planToText(plan) {
  const L = []
  if (plan.functional_requirements.length) L.push('FUNCTIONAL REQUIREMENTS:\n' + plan.functional_requirements.map((x) => `- ${x}`).join('\n'))
  if (plan.geometry_constraints.length) L.push('GEOMETRY CONSTRAINTS:\n' + plan.geometry_constraints.map((x) => `- ${x}`).join('\n'))
  const mp = plan.material_process
  if (mp.material || mp.process) L.push(`MATERIAL + PROCESS: ${mp.material} via ${mp.process} — ${mp.rationale}`)
  if (plan.critical_dimensions.length) {
    L.push('CRITICAL DIMENSIONS:\n' + plan.critical_dimensions.map((d) => `- ${d.name} = ${d.value} (${d.tightness}) — ${d.why}`).join('\n'))
  }
  if (plan.standard_hardware.length) {
    L.push('STANDARD HARDWARE:\n' + plan.standard_hardware.map((h) => `- ${h.item} · ${h.spec}${h.part_number ? ` · ${h.part_number}` : ''}`).join('\n'))
  }
  if (plan.assumptions.length) L.push('ASSUMPTIONS (inferred, not stated):\n' + plan.assumptions.map((x) => `- ${x}`).join('\n'))
  return L.join('\n\n')
}

export async function planFromBoard({ sketch, images, screenshot, established }) {
  let text = `Here is the board as JSON:\n\n${JSON.stringify(sketch, null, 2)}`
  if (established?.length) text += `\n\nEstablished decisions and context:\n${established.join('\n')}`
  if (screenshot) text += '\n\nThe FIRST attached image is a screenshot of the whiteboard as drawn.'
  const parts = []
  if (screenshot) parts.push({ type: 'image_url', image_url: { url: screenshot, detail: 'auto' } })
  for (const img of images ?? []) parts.push({ type: 'image_url', image_url: { url: img.src, detail: 'auto' } })
  const res = await postJson('/api/generate', {
    speed: 'fast',
    messages: [
      { role: 'system', content: PLAN_PROMPT },
      { role: 'user', content: parts.length ? [{ type: 'text', text }, ...parts] : text },
    ],
  })
  if (!res.ok) {
    let detail = `${res.status}`
    try {
      detail = (await res.json())?.error ?? detail
    } catch { /* keep status */ }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  const body = await res.json()
  return parsePlanResponse(body.content ?? '')
}

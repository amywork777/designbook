// Visual self-review, the second half of the first-article check: after a
// part compiles and measures right, the AI LOOKS at its own render against
// the plan — sized-right-but-underdesigned is what this catches (missing
// mounting holes, no ribs on a load path, features on the wrong face).
import { postJson } from './api.js'

const SYSTEM = `You are a mechanical engineer inspecting a just-machined first article against its engineering plan. You get renders of the actual part (two views), the plan, and the OpenSCAD program that produced it.

Judge only what matters: does this geometry do the job the plan describes? Look for concrete, checkable problems —
- features the plan or the engineer's notes promise but the part lacks (mounting holes, bosses, ribs, slots)
- a load path with no material or stiffening where the plan says force is carried
- features on the wrong face or side, or obviously wrong proportions
- geometry the stated manufacturing process cannot make

Do NOT invent requirements the plan never stated, and do not nitpick cosmetics. A simple part that honestly serves a simple plan is a pass. Plain language, one line per problem, each phrased so an engineer could act on it.

Reply with ONLY JSON: {"ok": true|false, "problems": ["..."], "note": "one plain sentence for the design log"}`

export async function reviewPart({ planText, intent, code, shots }) {
  const text =
    `The engineering plan:\n${planText}\n\n` +
    (intent ? `Design intent: ${intent}\n\n` : '') +
    `The OpenSCAD program:\n\`\`\`\n${code}\n\`\`\`\n\n` +
    `The two attached images are renders of the compiled part from opposite three-quarter views.`
  const content = [
    { type: 'text', text },
    ...shots.map((url) => ({ type: 'image_url', image_url: { url, detail: 'auto' } })),
  ]
  const res = await postJson('/api/generate', {
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content },
    ],
    speed: 'fast',
  })
  if (!res.ok) throw new Error(`review call failed: ${res.status}`)
  const body = await res.json()
  const raw = (body.content ?? '').replace(/```json?\s*\n?|```/g, '').trim()
  const parsed = JSON.parse(raw)
  return {
    ok: !!parsed.ok,
    problems: Array.isArray(parsed.problems) ? parsed.problems.filter((p) => typeof p === 'string') : [],
    note: typeof parsed.note === 'string' ? parsed.note : '',
  }
}

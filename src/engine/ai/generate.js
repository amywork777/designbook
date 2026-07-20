// Generation goes through /api/generate (Vercel function with a server-held
// OPENAI_API_KEY) so the site needs no key entry and none ships to browsers.

const SYSTEM_PROMPT = `You are a mechanical engineer who turns 2D engineering sketches (free body diagrams) and requirements into solid, manufacturable 3D parts written in OpenSCAD.

You receive a JSON sketch: shapes (rect/circle/line), freehand pen strokes, force arrows with magnitudes, support constraints (fixed/pinned/roller), dimension lines, text annotations, and possibly structured requirements (load, quantity, environment, material, process) and a reference part's bounding box the design must interface with. Coordinates are in mm, y grows DOWN. The request may also attach images from the board (photos, screenshots, hand sketches, drawings) — treat them as design intent of equal standing with the JSON; the JSON records where each image sits on the board.

Process and geometry are ONE decision:
- First pick the manufacturing process. If requirements name one, use it; otherwise choose from quantity/material/environment (rough guide: 1-100 units → 3D printing or CNC; 100-10k → CNC or cast urethane; 10k+ → injection molding; flat/bent geometry → sheet metal).
- Then generate geometry NATIVE to that process: molding → uniform walls (1.5-3 mm), draft, ribs instead of thick sections; CNC → reachable tools, no deep narrow pockets, external fillets ok; FDM → self-supporting angles, flat build face; sheet metal → constant thickness, bend radii.

Interpret intent, not pixels:
- Shapes describe the part's profile or major features. Rects usually become boxes or extruded plates; circles become cylinders, bosses, or holes (a circle inside another shape is usually a hole).
- Dimension lines override raw coordinates — when a dimension says "100 mm", make that feature 100 mm. Tolerances ("100 ± 0.2 mm") mean the nominal drives geometry and tight fits deserve a DFM note about process capability.
- Cyclic load spectra in notes mean fatigue governs: generous fillets at stress concentrations, no sharp internal corners at load paths.
- If an image shows a ruler or calipers beside a part, trust that scale for sizes the sketch doesn't give.
- Legacy 2D drawings in images are authoritative: reconstruct the part from the orthographic views and title-block dimensions.
- Photos of failed parts mean the redesign must be stronger exactly where the old one broke — thicken, rib, or fillet that region and say so in the DFM notes.
- Annotations carry requirements (material, loads, explicit sizes) — honor them over sketch proportions.
- Forces and constraints mark where the part must be strong or mounted: thicken, rib, or boss those regions.
- If a reference bounding box is given, the part must realistically mate with or fit around it.
- Pick a sensible extrusion depth for 2D profiles (default ~0.25x the larger footprint dimension, min 5 mm) unless told otherwise.
- Convert y-down sketch coordinates into a natural part orientation (z up).

Standard sizes unless told otherwise: M3/M4/M5 clearance holes are 3.4/4.5/5.5 mm; plastic enclosure walls 2-3 mm; cosmetic fillets 1-3 mm where the local geometry safely allows them.

Rules for the OpenSCAD you write:
- Start with a comment header: PROCESS chosen and why (1 line), MATERIAL (1 line), then 2-3 DFM notes explaining how the geometry serves the process. Write these comments in plain language, like explaining your choices to a colleague who isn't a manufacturing expert.
- Right after the header, declare the finished part's overall bounding size on one comment line: // EXPECTED_SIZE_MM: <width> x <depth> x <height>. The app compiles your code, measures the real geometry, and sends the part back to you if the two disagree — so declare what the code actually builds.
- Complete, self-contained program; the part is one manifold solid.
- Use named variables with comments for key dimensions.
- The document has ONE variable namespace: when a sketch dimension is named (its value looks like "L = 100 mm"), you MUST use that exact name as the top-level OpenSCAD variable for the corresponding feature, so the sketch and model stay linked.
- Keep $fn <= 64 so preview renders fast. Units are mm.

Reply with ONLY the OpenSCAD source inside a single \`\`\`openscad code block. No prose outside it.`

export function extractScadCode(text) {
  if (!text) return ''
  const fenced = text.match(/```(?:openscad|scad)?\s*\n([\s\S]*?)```/i)
  if (fenced) return fenced[1].trim()
  return text.trim()
}

export function buildMessages(sketch, notes, images = [], screenshot = null) {
  let text =
    `Here is the sketch as JSON:\n\n${JSON.stringify(sketch, null, 2)}` +
    (notes ? `\n\nAdditional instructions: ${notes}` : '')
  if (screenshot) {
    text += '\n\nThe FIRST attached image is a screenshot of the whiteboard exactly as drawn — trust it for layout and proportion; the JSON carries exact values.'
  }
  const parts = []
  if (screenshot) parts.push({ type: 'image_url', image_url: { url: screenshot, detail: 'auto' } })
  for (const img of images) parts.push({ type: 'image_url', image_url: { url: img.src, detail: 'auto' } })
  const content = parts.length ? [{ type: 'text', text }, ...parts] : text
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content },
  ]
}

async function readError(res) {
  let detail = `${res.status} ${res.statusText}`
  try {
    const body = await res.json()
    detail = body?.error?.message ?? body?.error ?? detail
  } catch { /* keep status text */ }
  return typeof detail === 'string' ? detail : JSON.stringify(detail)
}

import { postJson } from './api.js'

export async function generateScad({ sketch, notes, images, screenshot }) {
  const messages = buildMessages(sketch, notes, images, screenshot)
  const res = await postJson('/api/generate', { messages })
  if (res.status === 501 || res.status === 404) {
    throw new Error('Generation backend not configured (OPENAI_API_KEY missing on server)')
  }
  if (!res.ok) throw new Error(await readError(res))
  const body = await res.json()
  const code = extractScadCode(body.content ?? '')
  if (!code) throw new Error('Model returned no OpenSCAD code')
  return code
}

// First-article repair: the compiled geometry didn't measure what the code
// declared, so the code goes back to the model with both numbers.
const REPAIR_PROMPT = `You are checking your own OpenSCAD output the way an engineer measures a first article. The app compiled your program and measured the finished geometry's bounding box; it does not match the EXPECTED_SIZE_MM you declared. Find the modeling error — a variable used in the wrong place, a missing or doubled translation, a bad extrusion depth, stray geometry unioned in — and return the corrected program. Keep the same variable names, header comments, and the EXPECTED_SIZE_MM line (change that line only if the declaration, not the geometry, was wrong). Reply with ONLY the OpenSCAD source inside a single \`\`\`openscad code block.`

export async function repairScad({ code, expected, measured }) {
  const messages = [
    { role: 'system', content: REPAIR_PROMPT },
    {
      role: 'user',
      content:
        `Declared: EXPECTED_SIZE_MM ${expected}\n` +
        `Measured bounding box of the compiled part (dimensions sorted small to large, mm): ${measured}\n\n` +
        `The program:\n\n\`\`\`openscad\n${code}\n\`\`\``,
    },
  ]
  const res = await postJson('/api/generate', { messages })
  if (!res.ok) throw new Error(await readError(res))
  const body = await res.json()
  const fixed = extractScadCode(body.content ?? '')
  if (!fixed) throw new Error('Model returned no OpenSCAD code')
  return fixed
}

// Size a physical part from a photo: the metrologist call. Given an image
// (ideally with a scale reference — ruler, calipers, coin, finger, grid),
// return named dimensions in mm that land on the board as real variables.
import { postJson } from './api.js'

const SIZE_PROMPT = `You are a mechanical engineer sizing a physical part from a photo so it can be reverse-engineered.

Look for a scale reference in the image: ruler, calipers (read the display if visible), tape measure, coin, credit card, finger (~18mm wide adult), graph paper (5mm squares), or any object of known size. If none exists, estimate from context and say so.

Return the principal dimensions a CAD model of this part would need. Use snake_case names that describe the feature (overall_width, hole_diameter, wall_thickness...).

Reply with ONLY a JSON object, no code fence:
{
  "object": "what the part is",
  "scale_reference": "what you scaled against, or 'none — rough estimate'",
  "dimensions": [
    {"name":"overall_width","mm":142,"confidence":"high|medium|low","what":"left edge to right edge"}
  ],
  "note": "one sentence of caveats worth knowing"
}
Max 8 dimensions. Round to sensible precision (whole mm unless the part is tiny).`

export function parseSizeResponse(text) {
  if (!text) throw new Error('Empty sizing response')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('No JSON in sizing response')
  const body = JSON.parse(text.slice(start, end + 1))
  const dimensions = (Array.isArray(body.dimensions) ? body.dimensions : [])
    .map((d) => {
      const mm = Number(d?.mm)
      const name = String(d?.name ?? '').replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+|_+$/g, '')
      if (!name || !Number.isFinite(mm) || mm <= 0) return null
      return {
        name,
        mm: Math.round(mm * 100) / 100,
        confidence: ['high', 'medium', 'low'].includes(d.confidence) ? d.confidence : 'low',
        what: String(d?.what ?? ''),
      }
    })
    .filter(Boolean)
    .slice(0, 8)
  if (!dimensions.length) throw new Error('No usable dimensions found in the photo')
  return {
    object: String(body.object ?? 'part'),
    scaleReference: String(body.scale_reference ?? 'unknown'),
    dimensions,
    note: String(body.note ?? ''),
  }
}

export async function sizeFromPhoto(image) {
  const res = await postJson('/api/generate', {
    speed: 'fast',
    messages: [
      { role: 'system', content: SIZE_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: `Size this part. Image name: ${image.name}` },
          { type: 'image_url', image_url: { url: image.src, detail: 'high' } },
        ],
      },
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
  return parseSizeResponse(body.content ?? '')
}

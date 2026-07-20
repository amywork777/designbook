import { buildMessages, extractScadCode } from './generate.js'
import { apiHeaders, AccessError } from './api.js'

// Streaming generate: onDelta receives the accumulated raw text as the model
// writes it — the live "watch it think in code" loading state.
export async function generateScadStream({ sketch, notes, images, screenshot, onDelta }) {
  const messages = buildMessages(sketch, notes, images, screenshot)
  const res = await fetch('/api/generate-stream', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ messages }),
  })
  if (res.status === 401) throw new AccessError()
  if (!res.ok || !res.body) {
    let detail = `${res.status}`
    try {
      detail = (await res.json())?.error?.message ?? (await res.json())?.error ?? detail
    } catch { /* keep status */ }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const t = line.trim()
      if (!t.startsWith('data:')) continue
      const payload = t.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const delta = JSON.parse(payload).choices?.[0]?.delta?.content
        if (delta) {
          full += delta
          onDelta?.(full)
        }
      } catch { /* partial frame */ }
    }
  }
  const code = extractScadCode(full)
  if (!code) throw new Error('Model returned no OpenSCAD code')
  return code
}

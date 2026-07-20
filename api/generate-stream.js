import { checkAccess } from './_access.js'
// Streaming variant of /api/generate: pipes OpenAI's SSE straight through so
// the client can show the model writing the OpenSCAD live.
export const config = { supportsResponseStreaming: true }

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST only' })
    return
  }
  const access = checkAccess(req, { limit: 300 })
  if (!access.ok) {
    res.status(access.status).json({ error: access.error })
    return
  }
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    res.status(501).json({ error: 'No OPENAI_API_KEY configured on the server' })
    return
  }
  const { messages, speed } = req.body ?? {}
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 4) {
    res.status(400).json({ error: 'Bad request: expected messages array' })
    return
  }
  const model =
    speed === 'fast'
      ? process.env.OPENAI_MODEL_FAST || 'gpt-5.6-luna'
      : process.env.OPENAI_MODEL || 'gpt-5.6-sol'

  try {
    const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, stream: true }),
    })
    if (!upstream.ok) {
      const detail = await upstream.text()
      res.status(upstream.status).setHeader('Content-Type', 'application/json').end(detail)
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    const reader = upstream.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      res.write(Buffer.from(value))
    }
    res.end()
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({ error: String(err?.message || err) })
    } else {
      res.end()
    }
  }
}

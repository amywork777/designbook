import { checkAccess } from './_access.js'
// Vercel serverless proxy: lets the deployed site use a server-held OpenAI key
// (OPENAI_API_KEY env var) so visitors don't need their own. The key never
// reaches the browser.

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
  // clients pick a tier, never a model name
  const model =
    speed === 'fast'
      ? process.env.OPENAI_MODEL_FAST || 'gpt-5.6-luna'
      : process.env.OPENAI_MODEL || 'gpt-5.6-sol'
  try {
    const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      // no temperature: gpt-5.x reasoning models only accept the default
      body: JSON.stringify({ model, messages }),
    })
    const body = await upstream.json()
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: body?.error?.message ?? upstream.statusText })
      return
    }
    res.status(200).json({ content: body.choices?.[0]?.message?.content ?? '' })
  } catch (err) {
    res.status(502).json({ error: String(err?.message || err) })
  }
}

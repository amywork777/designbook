// Shared access control for the AI endpoints. If ACCESS_CODE is set, requests
// must carry it in x-access-code. A best-effort per-IP daily cap rides along
// (in-memory, per warm instance — a speed bump, not a wall).
const hits = new Map()

export function checkAccess(req, { limit = 300 } = {}) {
  const code = process.env.ACCESS_CODE
  if (code && req.headers['x-access-code'] !== code) {
    return { ok: false, status: 401, error: 'Access code required' }
  }
  const ip = (req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
  const day = new Date().toISOString().slice(0, 10)
  const k = `${ip}:${day}`
  const n = (hits.get(k) ?? 0) + 1
  hits.set(k, n)
  if (hits.size > 5000) hits.clear()
  if (n > limit) {
    return { ok: false, status: 429, error: 'Daily limit reached — try tomorrow' }
  }
  return { ok: true }
}

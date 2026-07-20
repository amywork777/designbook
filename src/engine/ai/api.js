// Shared client for the AI endpoints: carries the access code when the
// deployment is protected, and surfaces 401s as AccessError so the app can
// ask for the code once and remember it.
const KEY = 'designbook_access'

export class AccessError extends Error {
  constructor() {
    super('This board is protected — enter the access code')
  }
}

export const getAccessCode = () => localStorage.getItem(KEY) ?? ''
export const setAccessCode = (c) => localStorage.setItem(KEY, c.trim())

export function apiHeaders() {
  return { 'Content-Type': 'application/json', 'x-access-code': getAccessCode() }
}

export async function postJson(path, body) {
  const res = await fetch(path, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(body) })
  if (res.status === 401) throw new AccessError()
  return res
}

// Thin fetch wrapper: attaches the JWT, normalises errors, handles session expiry, offline backend and downloads.
const KEY = 'sg_session'

export const session = {
  get: () => { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } },
  set: (s) => localStorage.setItem(KEY, JSON.stringify(s)),
  clear: () => localStorage.removeItem(KEY),
}

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const s = session.get()
  const headers = {}
  if (s?.token) headers.Authorization = `Bearer ${s.token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(path, { method, headers, signal, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) })
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError(0, 'Cannot reach the SupplyGuard API. Check that the backend is running on port 8000.')
  }
  if (res.status === 401 && path !== '/api/auth/login') {
    const had = !!s?.token
    session.clear()
    if (had && !window.location.pathname.startsWith('/login')) window.location.assign('/login?expired=1')
    throw new ApiError(401, 'Your session has expired. Please sign in again.')
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new ApiError(0, 'The SupplyGuard API is unavailable. Check that the backend is running.')
  }
  if (!res.ok) {
    let msg = res.statusText
    try { const j = await res.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* not json */ }
    throw new ApiError(res.status, msg)
  }
  const ct = res.headers.get('content-type') || ''
  return ct.includes('application/json') ? res.json() : res
}

export async function download(path, filename) {
  const res = await api(path)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Client-side CSV export for the rows currently shown in a table. */
export function downloadCsv(rows, columns, filename) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(c.get(r))).join(','))]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

import { bindAccount, fieldPath, saveField, readView } from './offline'
import type { User } from './types'
import { guestRole, guestRead, guestWrite, guestForecastBody, guestReady } from './guest'
export const API_BASE = (
  import.meta.env.VITE_API_URL || (location.port === '8000' ? '/api/v1' : 'http://localhost:8000/api/v1')
).replace(/\/$/, '')
// Card OCR, simulations and large reads can take a couple of minutes, so every request gets 3 minutes.
export const REQUEST_TIMEOUT_MS = 180_000
export type ApiError = Error & { status?: number; code?: string; latest?: Record<string, unknown> }
let token: string | null = null
try {
  token = localStorage.getItem('poshan_token')
} catch {}
export function setToken(value: string | null) {
  if (!value) {
    localStorage.removeItem('poshan_profile')
    bindAccount(null)
  }
  token = value
  try {
    value ? localStorage.setItem('poshan_token', value) : localStorage.removeItem('poshan_token')
  } catch {}
}
window.addEventListener('storage', (event) => {
  if ((event.key === 'poshan_token' || event.key === null) && token && event.newValue !== token) {
    token = null
    bindAccount(null)
    window.dispatchEvent(new Event('poshan:unauthorized'))
  }
})
export function getToken() {
  return token
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (guestRole() && !path.startsWith('/auth/') && !path.startsWith('/public/')) {
    await guestReady()
    if (/^\/worker\/child\/\d+\/forecast$/.test(path)) {
      const id = Number(path.split('/')[3])
      options = { ...options, method: 'POST', body: guestForecastBody(id) }
      path = '/public/demo-forecast/' + id
    } else if (path === '/admin/model/status' || path === '/worker/model/status')
      path = '/public/demo-model-status'
    else if (path === '/admin/metrics') path = '/public/demo-district-metrics'
    else if (path === '/admin/simulation/run') path = '/public/simulation/run'
    else if (!options.method || options.method === 'GET') return guestRead(path) as T
    else return (await guestWrite(path, options)) as T
  }
  if (path === '/auth/me') {
    try {
      const u = await network<User>(path, options)
      setProfile(u)
      return u as T
    } catch (e: any) {
      if (token && (!e.status || e.status >= 500)) {
        const saved = JSON.parse(localStorage.getItem('poshan_profile') || 'null')
        const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
        if (
          saved &&
          claims.exp > Date.now() / 1000 &&
          String(saved.id) === claims.sub &&
          saved.role === claims.role
        ) {
          setProfile(saved)
          return saved as T
        }
      }
      throw e
    }
  }
  if (token && options.method && ['POST', 'PATCH'].includes(options.method) && fieldPath(path))
    return (await saveField(path, options)) as T
  if (token && !options.method) return readView(path, () => network<T>(path, options))
  return network<T>(path, options)
}
export function setProfile(user: User) {
  localStorage.setItem('poshan_profile', JSON.stringify(user))
  bindAccount(user, network)
}
async function network<T>(path: string, options: RequestInit = {}): Promise<T> {
  const sent = token
  if (!navigator.onLine) throw Error('Offline')
  const headers = new Headers(options.headers || {})
  if (token && !path.startsWith('/public/') && path !== '/auth/login')
    headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json')

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const forwardAbort = () => controller.abort(options.signal?.reason)
  if (options.signal) {
    if (options.signal.aborted) forwardAbort()
    else options.signal.addEventListener('abort', forwardAbort, { once: true })
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: 'omit',
      signal: controller.signal,
    })
  } catch (cause) {
    const timedOut =
      cause instanceof DOMException && cause.name === 'AbortError' && !options.signal?.aborted
    const message = timedOut
      ? 'This request is taking longer than expected. Please retry.'
      : options.signal?.aborted
        ? 'The request was cancelled.'
        : 'Unable to reach PoshanSetu. Check your connection and try again.'
    const e = new Error(message) as ApiError
    e.code = timedOut ? 'timeout' : 'network'
    throw e
  } finally {
    window.clearTimeout(timeoutId)
    options.signal?.removeEventListener('abort', forwardAbort)
  }

  if (sent !== token) throw Error('Please sign in again.')
  if (
    response.ok &&
    response.status !== 204 &&
    !response.headers.get('content-type')?.includes('application/json')
  )
    throw Error('Unable to reach PoshanSetu. Check your connection and try again.')
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message =
      (response.status >= 500 &&
      !(path.includes('mcp-cards/extract') && [503, 504].includes(response.status))
        ? 'This feature is temporarily unavailable. Please try again.'
        : data?.detail?.message || data?.detail || data?.message) ||
      (response.status === 401 ? 'Please sign in again.' : 'Something went wrong. Please try again.')
    const e = new Error(
      typeof message === 'string' ? message : 'Please check the entered information.',
    ) as ApiError
    e.latest = data?.detail?.latest
    e.status = response.status
    e.code = data?.code
    if (response.status === 401 && path !== '/auth/login' && sent === token) {
      setToken(null)
      window.dispatchEvent(new Event('poshan:unauthorized'))
    }
    throw e
  }
  // Only adapt legacy generated references, never imported identifiers or notes.
  if (path.startsWith('/worker/') || path.startsWith('/admin/') || path.startsWith('/care?')) {
    const normalize = (r: any) => {
      if (!r || typeof r !== 'object') return
      if (r.provenance === 'synthetic_demo') {
        if (typeof r.code === 'string' && r.provenance === 'synthetic_demo')
          r.code = r.code.replace(/^DEMO-NDB-/, 'AWC-NDB-')
        if (typeof r.pseudonymous_id === 'string')
          r.pseudonymous_id = r.pseudonymous_id.replace(/^DEMO-(\d{2}-\d{3})$/, 'CH-$1')
        if (typeof r.child_code === 'string')
          r.child_code = r.child_code.replace(/^DEMO-(\d{2}-\d{3})$/, 'CH-$1')
      }
    }
    for (const rows of [data, data?.children, data?.centres, data?.referrals, data?.actions])
      if (Array.isArray(rows)) rows.forEach(normalize)
    normalize(data?.centre)
    normalize(data)
  }
  return data as T
}

import { guestRole, guestRead, guestWrite, guestForecastBody } from './guest'
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '')
export type ApiError = Error & { status?: number; code?: string }
let token: string | null = null
try { token = localStorage.getItem('poshan_token') } catch {}
export function setToken(value: string | null) { token = value; try { value ? localStorage.setItem('poshan_token', value) : localStorage.removeItem('poshan_token') } catch {} }
export function getToken() { return token }

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (guestRole() && !path.startsWith('/auth/') && !path.startsWith('/public/')) {
    if (/^\/worker\/child\/\d+\/forecast$/.test(path)) { const id=Number(path.split('/')[3]); options={...options,method:'POST',body:guestForecastBody(id)}; path='/public/demo-forecast/'+id }
    else if (path === '/admin/model/status' || path === '/worker/model/status') path = '/public/demo-model-status'
    else if (path === '/admin/metrics') path = '/public/demo-district-metrics'
    else if (path === '/admin/simulation/run') path = '/public/simulation/run'
    else if (!options.method || options.method === 'GET') return guestRead(path) as T
    else return guestWrite(path,options) as T
  }
  const headers = new Headers(options.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 120_000)
  const forwardAbort = () => controller.abort(options.signal?.reason)
  if (options.signal) {
    if (options.signal.aborted) forwardAbort()
    else options.signal.addEventListener('abort', forwardAbort, { once: true })
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'omit', signal: controller.signal })
  } catch (cause) {
    const timedOut = cause instanceof DOMException && cause.name === 'AbortError' && !options.signal?.aborted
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

  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = (response.status >= 500 ? 'This feature is temporarily unavailable. Please try again.' : data?.detail || data?.message) || (response.status === 401 ? 'Please sign in again.' : 'Something went wrong. Please try again.')
    const e = new Error(typeof message === 'string' ? message : 'Please check the entered information.') as ApiError
    e.status = response.status
    e.code = data?.code
    if (response.status === 401 && path !== "/auth/login") {
      setToken(null)
      window.dispatchEvent(new Event('poshan:unauthorized'))
    }
    throw e
  }
  return data as T
}

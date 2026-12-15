import { newId } from './care'
import type { User } from './types'
import { localCare } from './care'

type Send = (path: string, options?: RequestInit) => Promise<any>
export type Write = {
  request_id: string
  path: string
  body: any
  scope: string
  role: string
  at: number
  error?: string
  latest?: Record<string, unknown>
}
let current = '',
  role = '',
  send: Send
const changed = () => window.dispatchEvent(new Event('queuechange'))
const reload = () => window.dispatchEvent(new Event('recordschange'))
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open('poshan-field-v1', 1)
  r.onupgradeneeded = () => {
    r.result.createObjectStore('queue', { keyPath: 'request_id' })
    r.result.createObjectStore('views')
  }
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})
async function store(name: string, operation: (s: IDBObjectStore) => IDBRequest) {
  const db = await database
  return new Promise<any>((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite')
    const request = operation(tx.objectStore(name))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}
export function bindAccount(user: User | null, transport?: Send) {
  if (transport) send = transport
  const old = current
  role = user?.role || ''
  current = user
    ? [
        import.meta.env.VITE_API_URL || 'local',
        user.id,
        user.email,
        role,
        user.centre_id,
        (user as any).scope_district,
        (user as any).scope_block,
      ].join('|')
    : ''
  if (old && old !== current)
    void store('views', (s) => s.delete(IDBKeyRange.bound(old + '|', old + '|\uffff'))).catch(() => {})
  changed()
}
export const listWrites = async (scope = current): Promise<Write[]> =>
  !scope
    ? []
    : (await store('queue', (s) => s.getAll()))
        .filter((item: Write) => item.scope === scope)
        .sort((a: Write, b: Write) => a.at - b.at)
export const fieldPath = (path: string) =>
  /^\/(care($|\/[^/]+\/events$)|worker\/(children\/\d+\/measurements|referrals)$|(admin|worker)\/(actions|referrals)\/\d+$)/.test(
    path,
  )
const stream = (w: Write) =>
  w.path === '/care'
    ? w.body.id
    : w.path.startsWith('/care/')
      ? w.path.split('/')[2]
      : w.path === '/worker/referrals'
        ? w.request_id
        : w.path.replace(/^\/(worker|admin)/, '')
let serial = Promise.resolve()
function exclusive(fn: () => Promise<void>) {
  const work = serial.then(() =>
    navigator.locks ? navigator.locks.request('poshan-field-sync', fn) : fn(),
  )
  serial = work.catch(() => {})
  return work
}
export async function removeWrite(w: Write) {
  if (current !== w.scope) return
  await exclusive(async () => {
    await store('queue', (s) => s.delete(w.request_id))
    changed()
    reload()
  })
}
export async function flush(refresh = true) {
  const scope = current
  if (!scope || !navigator.onLine) return
  await exclusive(async () => {
    let updated = false
    const blocked = new Set<string>()
    for (const w of await listWrites(scope)) {
      if (current !== scope || !navigator.onLine) break
      if (w.error) {
        blocked.add(stream(w))
        continue
      }
      if (blocked.has(stream(w))) continue
      try {
        await send('/sync', {
          method: 'POST',
          body: JSON.stringify({ request_id: w.request_id, path: w.path, body: w.body }),
        })
        await store('queue', (s) => s.delete(w.request_id))
        updated = true
      } catch (e: any) {
        if (!e.status || [401, 408, 429].includes(e.status) || e.status >= 500) break
        blocked.add(stream(w))
        await store('queue', (s) => s.put({ ...w, error: e.message, latest: e.latest }))
        updated = true
      }
    }
    if (scope === current) {
      changed()
      if (refresh && updated) reload()
      if (updated) void refreshSnapshots(scope)
    }
  })
}
// The queue can drain on a different page from the one where a draft was saved.
async function refreshSnapshots(scope: string) {
  try {
    const keys: string[] = await store('views', (s) =>
      s.getAllKeys(IDBKeyRange.bound(scope + '|', scope + '|\uffff')),
    )
    for (const key of keys) {
      if (current !== scope || !navigator.onLine) return
      const path = key.slice(scope.length + 1)
      if (
        !path.startsWith('/worker/reports') &&
        !path.startsWith('/worker/overview') &&
        !path.startsWith('/care?')
      )
        continue
      const value = await send(path)
      if (current === scope) await store('views', (s) => s.put(value, key))
    }
  } catch {
    /* Retain the last successful snapshot if connectivity drops again. */
  }
}
export async function retry(w: Write) {
  if (current !== w.scope) return
  await store('queue', (s) => s.put({ ...w, error: undefined }))
  changed()
  await flush()
}
export async function saveField(path: string, options: RequestInit) {
  if (!current) throw Error('Please sign in again.')
  const body = JSON.parse(String(options.body))
  // Queue only the intended mutation. Version/status preconditions travel with the draft.
  const w: Write = { path, body, scope: current, role, request_id: newId(), at: Date.now() }
  const existing = await listWrites()
  if (
    existing.some(
      (x) =>
        stream(x) === stream(w) &&
        (x.error ||
          (path.startsWith('/care/') && x.body.revision === body.revision) ||
          (path.includes('/referrals/') && x.body.expected_status === body.expected_status) ||
          (path.endsWith('/measurements') && body.measurement_date === x.body.measurement_date) ||
          path.includes('/actions/')),
    )
  )
    throw Error('Review the pending change first.')
  await store('queue', (s) => s.add(w))
  changed()
  await flush(false)
  const left: Write = await store('queue', (s) => s.get(w.request_id))
  if (left?.error) {
    reload()
    throw Error(left.error)
  }
  return { queued: !!left }
}
function project(path: string, data: any, w: Write) {
  const b = w.body
  if (path.startsWith('/care?') && w.path.startsWith('/care')) {
    if (
      w.path === '/care' &&
      Number(new URLSearchParams(path.split('?')[1]).get('centre_id')) !== b.centre_id
    )
      return
    try {
      localCare(data.records, w.path, b, w.role, true)
    } catch {}
    return
  }
  const children = path.startsWith('/admin/children') ? data : data.children
  if (w.path.endsWith('/measurements') && children) {
    const c = children.find((item: any) => item.id === Number(w.path.split('/')[3]))
    if (c?.measurements && !c.measurements.some((m: any) => m.date === b.measurement_date)) {
      c.measurements.push({ ...b, date: b.measurement_date, provenance: 'pending' })
      c.measurements.sort((x: any, y: any) => x.date.localeCompare(y.date))
    }
  }
  const refs = path.startsWith('/admin/referrals') ? data : data.referrals
  if (w.path === '/worker/referrals' && refs && children) {
    const c = children.find((item: any) => item.id === b.child_id)
    if (c)
      refs.unshift({
        ...b,
        id: -w.at,
        child_code: c.pseudonymous_id,
        referred_on: new Date(w.at).toISOString(),
        status: 'referred',
        provenance: 'pending',
      })
  }
  const actions = path.startsWith('/admin/actions') ? data : data.actions
  const rows = w.path.includes('/actions/') ? actions : w.path.includes('/referrals/') ? refs : null
  const target = rows?.find((x: any) => x.id === Number(w.path.split('/')[3]))
  if (target && target.status === b.expected_status)
    Object.assign(target, { status: b.status, provenance: 'pending', outcome_note: b.outcome_note })
}
export async function readView(path: string, load: () => Promise<any>) {
  if (
    !current ||
    !/^\/(worker\/(overview|reports)|care\?|admin\/(children|overview|centres|actions|referrals|dcs\/history))/.test(
      path,
    )
  )
    return load()
  const scope = current,
    key = scope + '|' + path
  let data: any
  try {
    if (!navigator.onLine) throw Error('Offline')
    data = await load()
    if (scope !== current) throw Error('Please sign in again.')
    await store('views', (s) => s.put(data, key))
  } catch (e: any) {
    if (scope !== current || (e.status && e.status < 500)) throw e
    data = await store('views', (s) => s.get(key))
    if (!data) throw e
    window.dispatchEvent(new Event('cachedview'))
  }
  const blocked = new Set<string>()
  for (const w of await listWrites(scope)) {
    if (w.error) blocked.add(stream(w))
    if (!blocked.has(stream(w))) project(path, data, w)
  }
  if (path.startsWith('/worker/overview') || path.startsWith('/worker/reports')) {
    data.actions = data.actions.filter((a: any) => ['open', 'in_progress'].includes(a.status))
    data.referrals = data.referrals.filter((r: any) => !['closed', 'cancelled'].includes(r.status))
  }
  return data
}
export function startSync() {
  const run = () => void flush().catch(() => {})
  const poll = window.setInterval(run, 30000)
  window.addEventListener('online', run)
  window.addEventListener('focus', run)
  run()
  return () => {
    clearInterval(poll)
    window.removeEventListener('online', run)
    window.removeEventListener('focus', run)
  }
}

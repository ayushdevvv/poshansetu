import { newId } from './care'
import type { Centre, Child, Action, Referral, Overview } from './types'
import { isoDay, localCare, type Pregnancy } from './care'
export type GuestRole = 'admin' | 'worker' | 'asha' | 'anm'
const initialCases = (): Pregnancy[] =>
  (['asha', 'worker', 'anm'] as const).map((assigned_to, i) => ({
    id: newId(),
    code: 'MAT-00' + (i + 1),
    assigned_to,
    centre_id: 1,
    child_id: 100 + i,
    registered_on: isoDay(-10),
    expected_on: isoDay(80 + i * 10),
    due: isoDay(i - 1),
    revision: 1,
    events: [
      {
        role: 'worker',
        service: 'registration',
        performed_on: isoDay(-10),
        note: '',
        assigned_to,
        due: isoDay(i - 1),
      },
    ],
  }))
let records: Pregnancy[] = []
let role: GuestRole | null = null
export const guestRole = () => role
export function setGuestRole(value: GuestRole | null) {
  role = value
}
const provenance = 'synthetic_demo'
const period = new Date().toISOString().slice(0, 7)
const dateAgo = (days: number) => isoDay(-days)
const centres: Centre[] = Array.from({ length: 500 }, (_, i) => ({
  id: i + 1,
  code: `AWC-${String(i + 1).padStart(3, '0')}`,
  name: `Anganwadi centre ${i + 1}`,
  district: 'Nandurbar',
  block: `Block ${1 + Math.floor(i / 84)}`,
  map_x: 5 + (i % 25) * 3.6,
  map_y: 5 + Math.floor(i / 25) * 4.5,
  enrolled_children: 20,
  child_count: 20,
  aww_count: 1,
  asha_count: 1,
  anm_count: 1,
  operational_awc: true,
  dcs: null,
  dcs_status: 'illustrative',
  components: {},
  component_count: 0,
  flags: [],
  open_actions: 0,
  provenance,
}))
const children: Child[] = []
const generateChildren = () =>
  centres.flatMap((c) =>
    Array.from({ length: 20 }, (_, i) => ({
      id: c.id * 100 + i,
      pseudonymous_id: `CH-${String(c.id).padStart(3, '0')}-${String(i + 1).padStart(2, '0')}`,
      centre_id: c.id,
      centre_name: c.name,
      age_months: 15 + i,
      sex: i % 2 ? 'F' : 'M',
      measurements: [330, 300, 270, 240, 210, 180, 150, 120, 90, 60, 30, 0].map((d, j) => ({
        date: dateAgo(d + (i % 11 === 0 ? 61 : 1)),
        weight_kg: +(
          7 +
          i * 0.42 +
          (i % 7 === 0 ? 0 : j * 0.19) +
          (i % 13 === 0 && j === 5 ? 2.8 : 0)
        ).toFixed(2),
        height_cm: 70 + i * 1.8 + j * 0.4,
        provenance,
      })),
      provenance,
    })),
  )
const actions: Action[] = []
const referrals: Referral[] = []
function assess(c: Child) {
  const m = c.measurements
  const last = m[m.length - 1]
  const flags: string[] = []
  if (!last || Date.now() - Date.parse(last.date) > 45 * 86400000)
    flags.push('Missing recent measurement')
  if (new Set(m.map((x) => x.date)).size < m.length) flags.push('Duplicate date')
  if (m.some((x, i) => i > 0 && Math.abs(x.weight_kg - m[i - 1].weight_kg) > 2))
    flags.push('Large weight change')
  if (m.length >= 3 && m.slice(-3).every((x) => x.weight_kg === last?.weight_kg))
    flags.push('Repeated weight')
  return flags
}
function assign(c: Child, initial = false) {
  const flags = assess(c)
  if (
    !flags.length ||
    (!initial && actions.some((a) => a.child_id === c.id && ['open', 'in_progress'].includes(a.status)))
  )
    return
  actions.push({
    id: (actions[actions.length - 1]?.id || 0) + 1,
    child_id: c.id,
    child_code: c.pseudonymous_id,
    centre_id: c.centre_id,
    centre_name: c.centre_name,
    title: 'Joint AWW / ASHA verification visit',
    description: flags.join('; '),
    severity: 'amber',
    owner_role: 'worker',
    due_at: dateAgo(-7),
    status: 'open',
    escalation_level: 0,
    provenance,
  })
}
const model = { available: true, message: 'Experimental estimates for fictional records.' }
const overview: Overview = {
  district: 'Nandurbar',
  state: 'Maharashtra',
  centre_count: 500,
  child_count: 10000,
  open_actions: 1,
  open_referrals: 0,
  average_dcs: 74,
  period,
  dcs_history: [{ period, score: 74 }],
  provenance,
  centres,
  actions,
  referrals,
  model,
}
export function guestRead(path: string): unknown {
  const p = path.split('?')[0]
  if (p === '/care') {
    const id = Number(new URLSearchParams(path.split('?')[1]).get('centre_id'))
    if (!centres[id - 1] || (role !== 'admin' && id !== 1))
      throw Error('This action is outside your assignment.')
    return structuredClone({
      centre: centres[id - 1].name,
      records: records.filter((p) => p.centre_id === id),
      children: children
        .filter((c) => c.centre_id === id)
        .map(({ id, pseudonymous_id }) => ({ id, pseudonymous_id })),
      referrals: referrals.filter(
        (r) => r.centre_id === id && !['closed', 'cancelled'].includes(r.status),
      ),
    })
  }
  if (role !== 'admin' && p.startsWith('/admin/')) throw Error('This action is outside your assignment.')
  switch (p) {
    case '/admin/overview':
      return overview
    case '/admin/centres':
      return centres
    case '/admin/children':
      return children
    case '/admin/actions':
      return actions
    case '/admin/referrals':
      return referrals
    case '/admin/dcs/history':
      return overview.dcs_history
    case '/admin/metrics':
      return []
    case '/admin/model/status':
    case '/worker/model/status':
      return model
    case '/worker/reports':
    case '/worker/overview':
      return {
        centre: centres[0],
        children: children.filter((c) => c.centre_id === 1),
        actions: actions.filter(
          (a) =>
            (!['asha', 'anm'].includes(role || '') || a.owner_role === role) &&
            a.centre_id === 1 &&
            ['open', 'in_progress'].includes(a.status),
        ),
        referrals: referrals.filter(
          (r) => r.centre_id === 1 && !['closed', 'cancelled'].includes(r.status),
        ),
        pending_count: actions.filter((a) => a.centre_id === 1 && a.status === 'open').length,
      }
    case '/worker/children':
      return children.filter((c) => c.centre_id === 1)
    default:
      if (p.endsWith('/forecast'))
        throw new Error('Growth estimates are not available in the sample workspace.')
      throw new Error('Sign in to access this feature.')
  }
}

// Device-local fictional records; never sent to authenticated endpoints.
let history: { period: string; score: number }[] = []
function openGuest() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('poshan-fictional-v3', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('snapshots')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
let ready: Promise<void> | undefined
let guestDB: IDBDatabase | undefined
function snapshot(key: string) {
  return new Promise<any>((resolve, reject) => {
    const r = guestDB!.transaction('snapshots').objectStore('snapshots').get(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
async function restore() {
  let saved: any, care: Pregnancy[] | undefined
  try {
    guestDB = await openGuest()
    ;[saved, care] = await Promise.all([snapshot('latest'), snapshot('care')])
  } catch {
    /* Browsing examples still works when storage is unavailable. */
  }
  records = care || saved?.records || initialCases()
  if (saved) {
    children.push(...saved.children)
    actions.push(...saved.actions)
    referrals.push(...saved.referrals)
    history = saved.history || []
    // Migrate earlier generated references without losing local visits or measurements.
    const codes = new Map<number, string>()
    for (const c of children) {
      if (c.pseudonymous_id.startsWith('SAMPLE-')) {
        c.pseudonymous_id =
          'CH-' + String(c.centre_id).padStart(3, '0') + '-' + String((c.id % 100) + 1).padStart(2, '0')
        c.centre_name = centres[c.centre_id - 1].name
      }
      codes.set(c.id, c.pseudonymous_id)
    }
    for (const entry of [...referrals, ...actions]) {
      entry.child_code = codes.get(entry.child_id) || entry.child_code
      entry.centre_name = centres[entry.centre_id - 1].name
    }
  } else {
    children.push(...generateChildren())
    children.forEach((child) => assign(child, true))
    for (const a of actions.filter((_, i) => i % 8 === 0)) {
      a.status = 'completed'
      referrals.push({
        id: referrals.length + 1,
        child_id: a.child_id,
        child_code: a.child_code,
        centre_id: a.centre_id,
        centre_name: a.centre_name,
        facility_name: 'Sample health centre',
        reason: 'Fictional follow-up',
        status: [
          'referred',
          'acknowledged',
          'follow_up',
          'closed',
          'referred',
          'acknowledged',
          'referred',
        ][referrals.length % 7],
        referred_on: dateAgo(6),
        acknowledged_at: [0, 4, 6].includes(referrals.length % 7) ? null : dateAgo(5),
        followup_at: [2, 3].includes(referrals.length % 7) ? dateAgo(3) : null,
        closed_at: referrals.length % 7 === 3 ? dateAgo(2) : null,
        outcome_note: referrals.length % 7 === 3 ? 'Follow-up recorded' : '',
        provenance,
      })
    }
  }
  sync()
}
export function guestReady() {
  return (ready ??= restore())
}
async function persist(careOnly = false) {
  const db = guestDB
  if (!db) throw Error('Storage unavailable')
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite')
    const snapshots = tx.objectStore('snapshots')
    if (careOnly) snapshots.put(records, 'care')
    else snapshots.put({ children, actions, referrals, history }, 'latest')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}
// Recompute after a mutation, never once per read of the same snapshot.
function sync() {
  const groups = new Map<number, Child[]>()
  for (const child of children) {
    const group = groups.get(child.centre_id) || []
    group.push(child)
    groups.set(child.centre_id, group)
  }
  const counts = new Map<number, number>()
  for (const a of actions)
    if (['open', 'in_progress'].includes(a.status))
      counts.set(a.centre_id, (counts.get(a.centre_id) || 0) + 1)
  for (const c of centres) {
    const rows = groups.get(c.id) || []
    const all = rows.flatMap((x) => x.measurements)
    const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0)
    const valid = all.filter(
      (m) =>
        m.weight_kg > 0 &&
        m.weight_kg <= 40 &&
        (m.height_cm == null || (m.height_cm > 30 && m.height_cm <= 140)),
    )
    const velocity = rows.filter((x) => !assess(x).includes('Large weight change'))
    const timely = rows.filter((x) => !assess(x).includes('Missing recent measurement'))
    const rounded = all.filter(
      (m) => Math.abs(m.weight_kg * 2 - Math.round(m.weight_kg * 2)) < 1e-6,
    ).length
    const unique = rows.filter(
      (x) => !assess(x).includes('Duplicate date') && !assess(x).includes('Repeated weight'),
    )
    c.components = {
      plausibility: pct(valid.length, all.length),
      velocity: pct(velocity.length, rows.length),
      timeliness: pct(timely.length, rows.length),
      digit_heaping: Math.max(0, 100 - pct(rounded, all.length)),
      consistency: pct(unique.length, rows.length),
    }
    c.dcs = Math.round(Object.values(c.components).reduce<number>((sum, v) => sum + (v ?? 0), 0) / 5)
    c.component_count = 5
    c.dcs_status = 'illustrative'
    c.open_actions = counts.get(c.id) || 0
  }
  overview.average_dcs = Math.round(centres.reduce((s, c) => s + (c.dcs || 0), 0) / centres.length)
  overview.open_actions = actions.filter((a) => ['open', 'in_progress'].includes(a.status)).length
  overview.open_referrals = referrals.filter((r) => !['closed', 'cancelled'].includes(r.status)).length
  overview.dcs_history = history
}
export function guestForecastBody(id: number) {
  const c = children.find((x) => x.id === id)
  if (!c) throw new Error('Sample record not found.')
  return JSON.stringify({
    age_months: c.age_months,
    measurements: c.measurements.map((m) => ({
      date: m.date,
      weight_kg: m.weight_kg,
      height_cm: m.height_cm,
    })),
  })
}
export async function guestWrite(path: string, options: RequestInit): Promise<unknown> {
  const p = path.split('?')[0],
    method = options.method?.toUpperCase(),
    b = JSON.parse(typeof options.body === 'string' ? options.body : '{}')
  let result: unknown
  if (!role || (role !== 'admin' && p.startsWith('/admin/')))
    throw Error('This action is outside your assignment.')
  if (p.startsWith('/care')) {
    const id = p === '/care' ? b.centre_id : records.find((x) => x.id === p.split('/')[2])?.centre_id
    if (
      !id ||
      !centres[id - 1] ||
      (role !== 'admin' && id !== 1) ||
      (b.child_id && children.find((c) => c.id === b.child_id)?.centre_id !== id)
    )
      throw Error('This action is outside your assignment.')
    const copy = structuredClone(records)
    const row = localCare(copy, p, b, role)
    const old = records
    records = copy
    try {
      await persist(true)
    } catch (e) {
      records = old
      throw e
    }
    return row
  }
  if (
    (role === 'asha' || role === 'anm') &&
    (!p.startsWith('/worker/referrals') ||
      (method === 'PATCH' &&
        (role === 'asha' ? b.status !== 'follow_up' : !['acknowledged', 'closed'].includes(b.status))))
  )
    throw Error('This action is outside your assignment.')
  const child = (id: number) => {
    const c = children.find((x) => x.id === id)
    if (!c || (role !== 'admin' && c.centre_id !== 1)) throw new Error('Sample record not found.')
    return c
  }
  let match = p.match(/^\/worker\/children\/(\d+)\/measurements$/)
  if (match && method === 'POST') {
    const c = child(Number(match[1]))
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(b.measurement_date) ||
      b.measurement_date > dateAgo(0) ||
      b.measurement_date < dateAgo(c.age_months * 30) ||
      !Number.isFinite(b.weight_kg) ||
      b.weight_kg <= 0 ||
      b.weight_kg > 40 ||
      (b.height_cm != null && (!Number.isFinite(b.height_cm) || b.height_cm <= 30 || b.height_cm > 140))
    )
      throw new Error('Check the measurement date, weight and height.')
    if (c.measurements.some((m) => m.date === b.measurement_date))
      throw new Error('A measurement already exists for this date.')
    c.measurements.push({
      date: b.measurement_date,
      weight_kg: b.weight_kg,
      height_cm: b.height_cm ?? null,
      provenance,
    })
    c.measurements.sort((a, b) => a.date.localeCompare(b.date))
    assign(c)
    result = { message: 'Sample measurement saved.' }
  } else if (p === '/worker/referrals' && method === 'POST') {
    const c = child(Number(b.child_id))
    if (!b.facility_name?.trim() || !b.reason?.trim()) throw new Error('Enter a facility and reason.')
    const r: Referral = {
      id: Math.max(0, ...referrals.map((x) => x.id)) + 1,
      child_id: c.id,
      child_code: c.pseudonymous_id,
      centre_id: c.centre_id,
      centre_name: c.centre_name,
      facility_name: b.facility_name,
      reason: b.reason,
      status: 'referred',
      referred_on: new Date().toISOString(),
      acknowledged_at: null,
      followup_at: null,
      closed_at: null,
      outcome_note: '',
      provenance,
    }
    referrals.push(r)
    result = r
  } else if ((match = p.match(/^\/(admin|worker)\/(actions|referrals)\/(\d+)$/)) && method === 'PATCH') {
    const id = Number(match[3])
    if (match[2] === 'actions') {
      const a = actions.find((x) => x.id === id)
      if (!a) throw new Error('Task not found.')
      child(a.child_id)
      if (!['open', 'in_progress', 'completed', 'cancelled'].includes(b.status))
        throw new Error('Invalid status.')
      a.status = b.status
      result = a
    } else {
      const r = referrals.find((x) => x.id === id)
      if (!r) throw new Error('Referral not found.')
      child(r.child_id)
      if (!['referred', 'acknowledged', 'follow_up', 'closed', 'cancelled'].includes(b.status))
        throw new Error('Invalid status.')
      if (b.status === 'closed' && (b.outcome_note || '').trim().length < 5)
        throw new Error('Enter a follow-up outcome.')
      if (
        b.status !== 'cancelled' &&
        b.status !== r.status &&
        ['referred', 'acknowledged', 'follow_up', 'closed'].indexOf(b.status) !==
          ['referred', 'acknowledged', 'follow_up', 'closed'].indexOf(r.status) + 1
      )
        throw new Error('Complete the previous referral stage first.')
      r.status = b.status
      r.outcome_note = b.outcome_note || ''
      const now = new Date().toISOString()
      if (b.status === 'acknowledged') r.acknowledged_at = now
      if (b.status === 'follow_up') r.followup_at = now
      if (b.status === 'closed') r.closed_at = now
      result = r
    }
  } else if (p === '/admin/dcs/recalculate' && method === 'POST') {
    const selected = new URLSearchParams(path.split('?')[1]).get('period') || period
    const score = Math.round(centres.reduce((s, c) => s + (c.dcs || 0), 0) / centres.length)
    history = history.filter((h) => h.period !== selected)
    history.push({ period: selected, score })
    result = { results: centres, message: 'Illustrative scores refreshed.' }
  } else throw new Error('This action is available only for authorised accounts.')
  sync()
  await persist()
  return result
}

import type { Referral, Child } from './types'
export type Owner = 'asha' | 'anm' | 'worker'
export type CareEvent = {
  service: string
  performed_on: string
  role: string
  note: string
  assigned_to: Owner | null
  due: string | null
}
export type Pregnancy = {
  id: string
  code: string
  centre_id: number
  child_id: number | null
  registered_on: string
  expected_on: string
  assigned_to: Owner | null
  due: string | null
  revision: number
  provenance?: string
  events: CareEvent[]
  pending?: boolean
}
export type Register = {
  centre: string
  records: Pregnancy[]
  children: Pick<Child, 'id' | 'pseudonymous_id'>[]
  referrals: Referral[]
}
export const roles: Record<string, string> = {
  asha: 'ASHA',
  anm: 'ANM',
  worker: 'Anganwadi Worker',
  admin: 'District Administrator',
  supervisor: 'Supervisor',
  cdpo: 'CDPO',
  district_officer: 'District Officer',
}
export const services: Record<string, string[]> = {
  worker: ['nutrition', 'follow_up'],
  asha: ['home_visit', 'follow_up'],
  anm: ['immunisation', 'review', 'follow_up', 'close'],
  admin: ['nutrition', 'home_visit', 'immunisation', 'review', 'follow_up', 'close'],
}
export const labels: Record<string, string> = {
  home_visit: 'Home visit',
  follow_up: 'Follow up',
  nutrition: 'Nutrition service',
  immunisation: 'Immunisation',
  review: 'Antenatal review',
  close: 'Close pregnancy record',
  registration: 'Registration',
}
export const nextStep: Record<string, string> = {
  referred: 'acknowledged',
  acknowledged: 'follow_up',
  follow_up: 'closed',
}
export const isoDay = (d = 0) =>
  new Date(Date.now() + 19800000 + 86400000 * d).toISOString().slice(0, 10)
export function localCare(records: Pregnancy[], path: string, b: any, role: string, pending = false) {
  const service = path === '/care' ? 'registration' : b.service
  const event: CareEvent = {
    service,
    performed_on: b.performed_on || b.registered_on,
    role,
    note: b.note,
    assigned_to: b.assigned_to,
    due: b.due,
  }
  if (path === '/care') {
    if (records.some((x) => x.id === b.id || (x.code === b.code && x.centre_id === b.centre_id)))
      throw Error('This pregnancy reference already exists.')
    const record: Pregnancy = { ...b, revision: 1, events: [event], pending }
    records.unshift(record)
    return record
  }
  const p = records.find((x) => x.id === path.split('/')[2])
  if (!p || (!p.assigned_to && role !== 'admin') || p.revision !== b.revision)
    throw Error('This record has changed. Review the latest version.')
  if ((p.assigned_to !== role && role !== 'admin') || !services[role]?.includes(service))
    throw Error('This action is outside your assignment.')
  p.events.push(event)
  Object.assign(p, {
    assigned_to: b.assigned_to,
    due: b.due,
    child_id: b.child_id || p.child_id,
    revision: p.revision + 1,
    pending,
  })
  return p
}

// getRandomValues also works when a developer opens the guest demo over local HTTP.
export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  return Array.from(
    b,
    (v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0'),
  ).join('')
}

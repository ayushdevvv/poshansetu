import type { Child } from './types'
import type { Piece } from '../components/Voice'
export function review(c: Child) {
  const m = c.measurements
  const last = m[m.length - 1]
  const flags: { label: string; voice: Piece }[] = []
  if (!last || Date.now() - Date.parse(last.date) > 45 * 86400000)
    flags.push({ label: 'Missing recent measurement', voice: 'gap' })
  if (new Set(m.map((v) => v.date)).size < m.length)
    flags.push({ label: 'Duplicate date', voice: 'duplicate' })
  if (m.some((v, i) => i > 0 && Math.abs(v.weight_kg - m[i - 1].weight_kg) > 2))
    flags.push({ label: 'Large weight change', voice: 'delta' })
  if (m.length >= 3 && m.slice(-3).every((v) => v.weight_kg === last.weight_kg))
    flags.push({ label: 'Repeated weight', voice: 'same' })
  const warning = m.length >= 3 && last.weight_kg <= m[m.length - 3].weight_kg
  return {
    flags,
    warning,
    all: warning ? [...flags, { label: 'No gain across three records', voice: 'flat' as Piece }] : flags,
  }
}

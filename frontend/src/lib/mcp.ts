import schema from './mcp_schema.json'
import { tr } from './language'
export type Kind = 'maternal' | 'child'
export type Values = Record<string, string>
export type Field = (typeof schema.fields)[number]
export type Reading = { text: string; low: boolean }
export type Candidate = { key: string; value: string; source: string; low: boolean; page: number }
export type Page = { image: string; lines: Reading[]; embedded?: Reading[]; error?: string }
export const languages: Record<string, string[]> = schema.languages
export function cardFields(kind: Kind) {
  return schema.fields.filter((f) => kind === 'maternal' || !f.maternalOnly)
}
export function groupsFor(fields: Field[]) {
  const grouped: Record<string, Field[]> = {}
  for (const f of fields) (grouped[f.group] ||= []).push(f)
  return grouped
}
const numeric = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[.\s’'()/–_-]+/g, ' ')
    .trim()
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
const labels = (child: boolean) => {
  const map = new Map<string, Field>()
  for (const f of schema.fields) for (const name of f.aliases) map.set(norm(name), f)
  if (child)
    for (const name of ['dob', 'date of birth', 'जन्म तिथि', 'जन्म दिनांक'])
      map.set(
        name,
        schema.fields.find((f) => f.key === 'child_date_of_birth')!,
      )
  const keys = [...map.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => esc(s).replace(/ /g, "[.\\s’'()/–_-]+"))
  return { map, pattern: new RegExp('(?:^|[\\s|,;])(' + keys.join('|') + ')(?=[\\s.:#|=–-]|$)', 'giu') }
}
const models = { child: labels(true), maternal: labels(false) }
const dates = new Set(['registration_date', 'lmp', 'edd', 'mother_date_of_birth', 'child_date_of_birth'])
export const hint = (key: string) =>
  dates.has(key)
    ? 'DD/MM/YYYY'
    : key === 'blood_pressure'
      ? 'For example, 120/80'
      : key === 'birth_weight'
        ? 'Record the value and unit shown on the card.'
        : ''
export function issue(k: string, raw: string) {
  const v = numeric(raw.trim())
  if (!v) return ''
  const invalid = 'Check the format'
  if (v.length > (k === 'card_number' ? 80 : 2000)) return 'Entry too long'
  if (dates.has(k)) {
    const match = v.match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})$/)
    if (!match) return 'Check the date'
    const [a, m, b] = match.slice(1).map(Number)
    const [day, y] = match[1].length === 4 ? [b, a] : [a, b]
    const dt = new Date(Date.UTC(y, m - 1, day))
    if (
      y < 1000 ||
      y > 9999 ||
      dt.getUTCDate() !== day ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCFullYear() !== y
    )
      return 'Check the date'
  }
  if (['gravida', 'para'].includes(k) && !/^\d{1,2}$/.test(v)) return invalid
  if (k === 'mother_age' && !/^\d{1,3}\s*(?:years?|yrs?|वर्ष|साल|वर्षे)?$/i.test(v)) return invalid
  if (k === 'blood_pressure' && !/^\d{2,3}\s*\/\s*\d{2,3}\s*(?:mm\s*hg)?$/i.test(v)) return invalid
  if (k === 'blood_group' && !/^(?:AB|A|B|O)\s*(?:[+-]|positive|negative|[+-]ve)?$/i.test(v))
    return invalid
  if (
    ['birth_weight', 'mother_weight', 'mother_height', 'haemoglobin'].includes(k) &&
    !/^\d{1,5}(?:[.,]\d+)?\s*(?:kg|kgs|g|gm|grams?|cm|g\s*\/\s*d[l1]|gm%|g%|किलो|किग्रा|ग्राम|सेमी|किलो ग्रॅम|कि\.?ग्रॅ\.?)?$/iu.test(
      v,
    )
  )
    return invalid
  return ''
}
export function analyse(lines: Reading[], kind: Kind, page = 1) {
  const { map, pattern } = models[kind]
  const candidates: Candidate[] = [],
    unmatched: string[] = []
  for (const { text, low } of lines) {
    const line = text
      .trim()
      .replace(/：/g, ':')
      .replace(/^mother\s*:/i, 'Mother name:')
      .replace(/^(?:age)\s*:/i, kind === 'maternal' ? 'Mother age:' : 'Age:')
    if (!line) continue
    const hits = [...line.matchAll(pattern)].filter(
      (m) => norm(m[1]) !== 'ward' || /^\s*[:#=–\d०-९-]/.test(line.slice(m.index! + m[0].length)),
    )
    if (!hits.length) {
      if (
        /^(BCG|OPV|DPT|IPV|Penta(?:valent)?|Hep B|fIPV|MR|Td|TT|PCV|Rotavirus|Measles)\b.*\d{1,4}[/-]\d{1,2}/i.test(
          line,
        )
      ) {
        candidates.push({ key: 'immunisation_history', value: line, source: text, low, page })
      } else unmatched.push(line)
      continue
    }
    if (hits[0].index! > 1) unmatched.push(line.slice(0, hits[0].index).trim())
    hits.forEach((m, i) => {
      const field = map.get(norm(m[1]))
      if (!field || (kind === 'child' && field.maternalOnly)) {
        unmatched.push(text)
        return
      }
      const k = field.key
      let value = line
        .slice(m.index! + m[0].length, hits[i + 1]?.index)
        .trim()
        .replace(/^[.:#=–|-]+\s*/, '')
        .replace(/\s*[,;|]+$/, '')
        .trim()
      if (!value || /^[_ .…-]+$/.test(value)) return
      if (!field.multiline && !k.endsWith('name')) value = numeric(value)
      if (
        (k === 'card_number' && !/\d/.test(value)) ||
        (dates.has(k) && !/^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(value)) ||
        ([
          'blood_pressure',
          'mother_age',
          'gravida',
          'para',
          'haemoglobin',
          'birth_weight',
          'mother_weight',
          'mother_height',
        ].includes(k) &&
          !/\d/.test(value)) ||
        (k === 'blood_group' && issue(k, value)) ||
        value.length > (k === 'card_number' ? 80 : 2000)
      ) {
        unmatched.push(text)
        return
      }
      candidates.push({ key: k, value, source: text, low: low || !!issue(k, value), page })
    })
  }
  return { candidates, unmatched: [...new Set(unmatched)].filter(Boolean) }
}
export function suggestions(pages: Page[], kind: Kind) {
  const fields = cardFields(kind)
  const entries: Record<string, Candidate[]> = {}
  const unmatched: string[] = []
  pages.forEach((p, i) => {
    const a = analyse(p.lines, kind, i + 1)
    for (const c of a.candidates) {
      const list = (entries[c.key] ||= [])
      if (!list.some((e) => e.value === c.value)) list.push(c)
    }
    unmatched.push(...a.unmatched)
  })
  const data: Values = {}
  for (const f of fields) {
    const items = entries[f.key] || []
    const value = items.map((i) => i.value).join('\n')
    if (items.length === 1 || (items.length && f.multiline && value.length <= 2000)) data[f.key] = value
  }
  return { entries, unmatched, data }
}
export function title(data: Values, kind: Kind) {
  return (
    (kind === 'child' ? data.child_name || data.mother_name : data.mother_name || data.child_name) ||
    data.card_number ||
    data.rch_id ||
    tr('MCP Card')
  )
}

import { useState, useEffect, useRef } from 'react'
import {
  MapPin,
  Baby,
  Search,
  ClipboardPlus,
  Ruler,
  Scale,
  CalendarDays,
  ChevronRight,
  HeartPulse,
  History,
} from 'lucide-react'
import { Dictate, Listen, latinDigits, sayDate, silence, spell, type Piece } from '../components/Voice'
import { tr, lang } from '../lib/language'
import { review } from '../lib/review'
import type { Register } from '../lib/care'
import type { Child, Measurement } from '../lib/types'
import type { WorkerData } from './WorkerWorkspace'
import { Timeline } from './Care'
import { useToast } from '../components/Toast'
import { Button } from '../components/Feedback'

function reading(m: Measurement | undefined): Piece[] {
  return !m
    ? ['none']
    : [
        'measured',
        ...sayDate(m.date),
        'mass',
        m.weight_kg,
        'kg',
        ...(m.height_cm == null ? [] : (['stature', m.height_cm, 'cm'] as Piece[])),
      ]
}
function places(c: WorkerData['centre']): Piece[] {
  const known = [
    'Akrani North AWC',
    'Dhadgaon Central AWC',
    'Akkalkuwa East AWC',
    'Taloda Community AWC',
    'Shahada South AWC',
    'Nandurbar Rural AWC',
  ].indexOf(c.name)
  if (known >= 0 && c.provenance === 'synthetic_demo')
    return ['place', 'centre', ('c' + (known + 1)) as Piece, 'district', 'nandurbar']
  if (
    c.name.startsWith('Anganwadi centre ') &&
    c.district === 'Nandurbar' &&
    /^Block \d+$/.test(c.block)
  )
    return ['place', 'centre', c.id, 'block', Number(c.block.split(' ')[1]), 'district', 'nandurbar']
  return ['place', 'siteCode', ...spell(c.code)]
}
export function Place({ centre: c }: { centre: WorkerData['centre'] }) {
  const text = [c.name, c.block, c.district].map(tr).filter(Boolean).join(', ')
  return (
    <div className="ps-place">
      <MapPin size={19} />
      <div>
        <small>{tr('Service location')}</small>
        <strong>
          {text} · {c.code}
        </strong>
      </div>
      <Listen
        label="Hear location"
        spoken={tr('Service location') + '. ' + text + '. ' + c.code}
        parts={places(c)}
      />
    </div>
  )
}
export default function Reports({
  data,
  maternal,
  readOnly,
  measure,
  refer,
  estimate,
  estimating,
  predict,
  initialId,
}: {
  data: WorkerData
  maternal?: Register
  readOnly: boolean
  measure: (c: Child) => void
  refer: (c: Child) => void
  estimate: any
  estimating: boolean
  predict: (c: Child) => void
  initialId: number
}) {
  const [id, setId] = useState(initialId),
    [search, setSearch] = useState(''),
    [history, setHistory] = useState(false),
    [heard, setHeard] = useState('')
  const { show } = useToast()
  const ref = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState('all')
  const q = latinDigits(search).replace(/[\s-]/g, '').toLowerCase()
  const matches = data.children
    .filter(
      (c) =>
        filter === 'all' ||
        (filter === 'flags'
          ? review(c).all.length > 0
          : data.referrals.some((r) => r.child_id === c.id)),
    )
    .filter(
      (c) =>
        c.pseudonymous_id.toLowerCase().replace(/[\s-]/g, '').includes(q) ||
        tr(c.centre_name).toLowerCase().includes(search.toLowerCase()),
    )
  const c = matches.find((c) => c.id === id) || matches[0]
  useEffect(() => {
    const save = () => {
      if (c) sessionStorage.setItem('ps-report', String(c.id))
    }
    window.addEventListener('before-language', save)
    return () => window.removeEventListener('before-language', save)
  }, [c?.id])
  function select(n: number) {
    silence()
    setId(n)
    setHeard('')
    setHistory(false)
  }
  function lookup(text: string) {
    setFilter('all')
    const digits = latinDigits(text).replace(/\D/g, '')
    const found =
      digits && data.children.filter((x) => x.pseudonymous_id.replace(/\D/g, '').endsWith(digits))
    if (found && found.length === 1) {
      setSearch('')
      select(found[0].id)
    } else {
      select(0)
      setSearch(digits || text)
    }
  }
  function command(text: string) {
    setHeard(text)
    if (/location|where|place|centre|center|ठिकाण|स्थान|जगह|पता|पत्ता|केंद्र|कुठे|कहाँ|लोकेशन/i.test(text))
      ref.current?.querySelector<HTMLButtonElement>('.ps-place .listen')?.click()
    else if (/history|previous|इतिहास|पुराने|मागील|हिस्ट्री/i.test(text)) setHistory(true)
    else if (!readOnly && /measure|वजन|वज़न|माप|मोजमाप/i.test(text)) measure(c)
    else if (/report|read|summary|रिपोर्ट|अहवाल|सुनाओ|वाचा|ऐका|पढ़/i.test(text))
      ref.current?.querySelector<HTMLButtonElement>('.ps-read .listen')?.click()
    else show('Try speaking again', 'Say report, location or history.', 'info')
  }
  const latest = c?.measurements[c.measurements.length - 1]
  const flags = c ? review(c).all : []
  const tasks = data.actions.filter((a) => a.child_id === c?.id),
    refs = data.referrals.filter((r) => r.child_id === c?.id)
  return (
    <div className="report-wrap">
      <section className="panel report-list">
        <div className="ps-row">
          <h3>{tr('Child register')}</h3>
          <span className="soft-count">{matches.length}</span>
        </div>
        <select
          className="report-filter"
          value={filter}
          aria-label={tr('Child register')}
          onChange={(e) => {
            setFilter(e.target.value)
            select(0)
          }}
        >
          <option value="all">{tr('All records')}</option>
          <option value="flags">{tr('Verification flags')}</option>
          <option value="refs">{tr('Open referrals')}</option>
        </select>
        <div className="ps-search">
          <Search size={16} />
          <input
            type="search"
            placeholder={tr('Search reference')}
            aria-label={tr('Search reference')}
            value={search}
            onChange={(e) => {
              select(0)
              setSearch(e.target.value)
            }}
          />
        </div>
        <Dictate label="Speak child code" receive={lookup} />
        <select
          className="report-picker"
          aria-label={tr('Choose child')}
          value={c?.id || ''}
          onChange={(e) => select(+e.target.value)}
        >
          {matches.map((x) => (
            <option key={x.id} value={x.id}>
              {x.pseudonymous_id}
            </option>
          ))}
        </select>
        <div className="ps-children">
          {matches.map((x) => (
            <button key={x.id} aria-pressed={x.id === c?.id} onClick={() => select(x.id)}>
              <Baby size={17} />
              <span>
                {x.pseudonymous_id}
                <small>
                  {x.age_months} {tr('months')}
                </small>
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      </section>
      {!c ? (
        <div className="panel">{tr('No matching children')}</div>
      ) : (
        <article className="panel report" ref={ref} key={c.id}>
          <div className="ps-row">
            <h2>{c.pseudonymous_id}</h2>
            <span>
              {c.age_months} {tr('months')} · {tr(c.sex)}
            </span>
          </div>
          <div className="ps-voice">
            <div className="care-line ps-read">
              <Listen
                label="Hear report"
                parts={[
                  'child',
                  ...spell(c.pseudonymous_id),
                  'age',
                  c.age_months,
                  'months',
                  ...reading(latest),
                  ...flags.map((f) => f.voice),
                  'tasks',
                  tasks.length,
                  'refs',
                  refs.length,
                ]}
              />
              <Dictate label="Ask by voice" receive={command} translateToEnglish />
            </div>
            <small>
              {tr('Say report, location or history.')}
              {heard ? ' · ' + heard : ''}
            </small>
          </div>
          <Place centre={data.centre} />
          <div className="ps-measures">
            <div>
              <Scale />
              <small>{tr('Latest weight')}</small>
              <strong>{latest ? latest.weight_kg + ' ' + tr('kg') : '—'}</strong>
            </div>
            <div>
              <Ruler />
              <small>{tr('Height')}</small>
              <strong>{latest?.height_cm ? latest.height_cm + ' ' + tr('cm') : '—'}</strong>
            </div>
            <div>
              <CalendarDays />
              <small>{tr('Last recorded')}</small>
              <strong>{latest?.date || '—'}</strong>
            </div>
          </div>
          {flags.length > 0 && (
            <div className="ps-flags">
              <strong>{tr('Verification flags')}</strong>
              <p>{flags.map((f) => tr(f.label)).join(' · ')}</p>
            </div>
          )}
          {!readOnly && (
            <div className="care-line">
              <Button onClick={() => measure(c)}>
                <ClipboardPlus size={16} />
                {tr('Add measurement')}
              </Button>
              <Button variant="secondary" onClick={() => refer(c)}>
                {tr('New referral')}
              </Button>
              <Button variant="secondary" loading={estimating} onClick={() => predict(c)}>
                {tr('Growth estimate')}
              </Button>
            </div>
          )}
          {estimate?.child_id === c.id && (
            <div className="ps-voice">
              <strong>
                {tr('30-day estimated weight:')} {estimate.predicted_weight_kg} {tr('kg')} ·{' '}
                {estimate.forecast_date}
              </strong>
              <small>{tr('Experimental estimate · Not a clinical assessment.')}</small>
              <Listen parts={['research', 'estimated', estimate.predicted_weight_kg, 'kg']} />
            </div>
          )}
          {tasks.map((a) => (
            <div className="ps-row" key={a.id}>
              <div>
                {tr(a.title)}
                <p>{tr(a.description)}</p>
              </div>
              <Listen parts={['check']} />
            </div>
          ))}
          {refs.map((r) => (
            <div className="ps-row" key={r.id}>
              <div>
                {tr(r.facility_name)} · {tr(r.status)}
                <p>{tr(r.reason)}</p>
              </div>
              <Listen parts={[r.status as 'referred' | 'acknowledged' | 'follow_up']} />
            </div>
          ))}
          <button className="ps-history" aria-expanded={history} onClick={() => setHistory(!history)}>
            <History size={17} />
            {tr('Measurement history')} ({c.measurements.length})<ChevronRight />
          </button>
          {history &&
            [...c.measurements].reverse().map((m, i) => (
              <div className="ps-row history-line" key={i}>
                <span>{m.date}</span>
                <strong>
                  {m.weight_kg} {tr('kg')}{' '}
                  {m.height_cm != null ? ' · ' + m.height_cm + ' ' + tr('cm') : ''}
                </strong>
                <Listen parts={reading(m)} />
              </div>
            ))}
          {maternal?.records
            .filter((p) => p.child_id === c.id)
            .map((p) => (
              <section key={p.id}>
                <h3>
                  {tr('Maternal care')} · {p.code}
                </h3>
                <Timeline record={p} />
              </section>
            ))}
        </article>
      )}
    </div>
  )
}

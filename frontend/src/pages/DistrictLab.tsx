import { useMemo, useEffect, useState } from 'react'
import { tr } from '../lib/language'
import { api } from '../lib/api'
import { review } from '../lib/review'
import type { Register } from '../lib/care'
import type { Action, Child, Referral, Centre } from '../lib/types'
import { Timeline } from './Care'
import { GrowthChart, Workload } from './AdminOverview'
import { useToast } from '../components/Toast'
import { Button } from '../components/Feedback'

export function DistrictLab({
  page,
  children,
  actions,
  referrals,
  centres,
}: {
  page: string
  children: Child[]
  actions: Action[]
  referrals: Referral[]
  centres: Centre[]
}) {
  const [query, search] = useState(''),
    [id, select] = useState(0),
    [limit, setLimit] = useState(40),
    [register, set] = useState<Register>()
  const rows = useMemo(
    () =>
      children
        .map((c) => ({
          c,
          flags: page === 'timeline' ? [] : page === 'quality' ? review(c).flags : review(c).all,
        }))
        .filter((row) => page === 'timeline' || row.flags.length),
    [children, page],
  )
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const filtered = rows.filter((r) => matches(r.c.pseudonymous_id + ' ' + tr(r.c.centre_name)))
  const row = filtered.find((r) => r.c.id === id) || filtered[0]
  const c = row?.c
  const { show } = useToast()
  useEffect(() => {
    let alive = true
    set(undefined)
    if (c && ['timeline', 'warning', 'quality'].includes(page))
      api<Register>('/care?centre_id=' + c.centre_id)
        .then((d) => {
          if (alive) set(d)
        })
        .catch((e) => {
          if (alive) show('Could not load your centre', e.message, 'error')
        })
    return () => {
      alive = false
    }
  }, [page, c?.centre_id])
  const refs = referrals.filter((r) =>
    matches(r.child_code + ' ' + tr(r.facility_name) + ' ' + tr(r.centre_name)),
  )
  const sites = centres.filter((s) => matches(s.code + ' ' + tr(s.name) + ' ' + tr(s.block)))
  const count = page === 'monitor' ? sites.length : page === 'recovery' ? refs.length : filtered.length
  const more = limit < count && (
    <Button variant="secondary" onClick={() => setLimit(limit + 40)}>
      {tr('Show more')}
    </Button>
  )
  const filter = (
    <div className="ps-row">
      <input
        className="ps-filter"
        type="search"
        aria-label={tr('Search')}
        placeholder={tr('Search')}
        value={query}
        onChange={(e) => {
          search(e.target.value)
          setLimit(40)
          select(0)
        }}
      />
      <small>
        {count} {tr('records in this view')}
      </small>
    </div>
  )
  const stats = (items: [string, number | string][]) => <div className="outcome-grid lab-stats">{items.map(([label,value]) => <div key={label}><small>{tr(label)}</small><b>{typeof value === 'number' ? value.toLocaleString() : value}</b></div>)}</div>
  if (page === 'monitor')
    return (
      <div className="page-stack">
        {stats([['Centres',centres.length],['Centres with scores',centres.filter(s=>s.dcs != null).length],['Open tasks',centres.reduce((n,s)=>n+s.open_actions,0)],['Average confidence',centres.some(s=>s.dcs != null)?(centres.reduce((n,s)=>n+(s.dcs??0),0)/centres.filter(s=>s.dcs!=null).length).toFixed(1):'—']])}
        <Workload centres={centres} actions={actions} />
        <section className="ps-card">
          {filter}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    'Centre',
                    'Block',
                    'Children',
                    'ASHA',
                    'ANM',
                    'Anganwadi Worker',
                    'Data confidence',
                    'Pending tasks',
                  ].map((t) => (
                    <th key={t}>{tr(t)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sites.slice(0, limit).map((s) => (
                  <tr key={s.id}>
                    <td>{tr(s.name)}</td>
                    <td>{tr(s.block)}</td>
                    <td>{s.child_count}</td>
                    <td>{s.asha_count}</td>
                    <td>{s.anm_count}</td>
                    <td>{s.aww_count}</td>
                    <td>{s.dcs ?? '—'}</td>
                    <td>{s.open_actions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {more}
        </section>
      </div>
    )
  if (page === 'recovery')
    return (
      <section className="ps-card recovery-board">
        <h2>{tr('Referral stages')}</h2>
        {stats(['referred','acknowledged','follow_up','closed'].map(s=>[s,referrals.filter(r=>r.status===s).length]))}
        {filter}
        {refs.slice(0, limit).map((r) => (
          <div className="lab-ref" key={r.id}>
            <strong>
              {r.child_code} · {tr(r.facility_name)}
            </strong>
            <p>
              {tr(r.centre_name)} · {tr(r.reason)} · {tr(r.status)}
            </p>
            <div className="lab-pipeline">
              {['referred', 'acknowledged', 'follow_up', 'closed'].map((s, i) => (
                <span
                  key={s}
                  className={
                    i <= ['referred', 'acknowledged', 'follow_up', 'closed'].indexOf(r.status)
                      ? 'done'
                      : ''
                  }
                >
                  {tr(s)}{' '}
                  {[r.referred_on, r.acknowledged_at, r.followup_at, r.closed_at][i]?.slice(0, 10)}
                </span>
              ))}
            </div>
            <p>{tr(r.outcome_note)}</p>
          </div>
        ))}
        {!count && <p>{tr('No referrals')}</p>}
        {more}
      </section>
    )
  return (
    <div className="page-stack">
      <div className="ps-row">
        <h2>{tr(page === 'timeline' ? 'Mother & Child Timeline' : 'Evidence requiring review')}</h2>
        {filter}
      </div>
      {page !== 'timeline' && stats([['Loaded children',children.length],['Growth concerns',children.filter(c=>review(c).warning).length],['Records requiring verification',children.filter(c=>review(c).flags.length>0).length]])}
      {!c ? (
        <section className="panel">
          {tr(query ? 'No matching records' : 'No flags in loaded records')}
        </section>
      ) : (
        <div className="report-wrap">
          <section className="panel report-list">
            <div className="ps-review-index">
              {filtered.slice(0, limit).map((r) => (
                <button key={r.c.id} aria-pressed={r === row} onClick={() => select(r.c.id)}>
                  <span>
                    {r.c.pseudonymous_id}
                    <small>{tr(r.c.centre_name)}</small>
                  </span>
                </button>
              ))}
              {more}
            </div>
          </section>
          <article className="panel report">
            <h2>{c.pseudonymous_id}</h2>
            <p>
              {tr(c.centre_name)} · {c.age_months} {tr('months')}
            </p>
            {!!row.flags.length && (
              <div className="ps-flags">{row.flags.map((f) => tr(f.label)).join(' · ')}</div>
            )}
            {page === 'warning' && stats([['Open tasks',actions.filter(a=>a.child_id===c.id && a.status!=='closed' && a.status!=='completed').length],['Referral',referrals.filter(r=>r.child_id===c.id).length]])}
            <h3>{tr('Weight (kg)')}</h3>
            <GrowthChart child={c} />
            {register?.records
              .filter((p) => p.child_id === c.id)
              .map((p) => (
                <section key={p.id}>
                  <h3>
                    {tr('Maternal care')} · {p.code}
                  </h3>
                  <Timeline record={p} />
                </section>
              ))}
            {referrals
              .filter((r) => r.child_id === c.id)
              .map((r) => (
                <div key={r.id}>
                  {tr(r.facility_name)} · {tr(r.status)}
                </div>
              ))}
            {page === 'timeline' && <section className="journey-board"><h3>{tr('Care journey')}</h3>{[
              ...c.measurements.map(m=>({date:m.date,label:tr('Measurement'),detail:`${m.weight_kg} ${tr('kg')} · ${m.height_cm??'—'} ${tr('cm')}`})),
              ...referrals.filter(r=>r.child_id===c.id).flatMap(r=>[[r.referred_on,'referred'],[r.acknowledged_at,'acknowledged'],[r.followup_at,'follow_up'],[r.closed_at,'closed']].filter(([date])=>date).map(([date,status])=>({date:date!,label:tr('Referral')+' · '+tr(status!),detail:tr(r.facility_name)}))),
              ...actions.filter(a=>a.child_id===c.id && a.due_at).map(a=>({date:a.due_at!,label:tr('Task')+' · '+tr(a.status),detail:tr(a.title)}))
            ].sort((a,b)=>b.date.localeCompare(a.date)).map((e,i)=><div className="journey-event" key={i}><small>{e.date.slice(0,10)}</small><strong>{e.label}</strong><span>{e.detail}</span></div>)}</section>}
            <details>
              <summary>
                {tr('Measurement history')} ({c.measurements.length})
              </summary>
              {[...c.measurements].reverse().map((m, i) => (
                <div className="ps-row history-line" key={i}>
                  {m.date}
                  <strong>
                    {m.weight_kg} {tr('kg')} · {m.height_cm == null ? '—' : m.height_cm + ' ' + tr('cm')}
                  </strong>
                </div>
              ))}
            </details>
          </article>
        </div>
      )}
    </div>
  )
}

import { Briefing, Listen } from '../components/Voice'
import { Timeline } from './Care'
import type { Register } from '../lib/care'
import { isoDay } from '../lib/care'
import FieldScene from '../components/FieldScene'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { tr } from '../lib/language'
import type { Child, Action, Referral, Centre } from '../lib/types'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts'
import { useToast } from '../components/Toast'
export const modules = [
  ['quality', 'Data Quality Checker'],
  ['warning', 'Early Warning System'],
  ['tasks', 'Automatic Task Assignment'],
  ['recovery', 'Referral & Recovery'],
  ['timeline', 'Mother & Child Timeline'],
  ['field', 'Field Assistant'],
  ['resources', 'Resource Allocation'],
  ['monitor', 'Government Monitoring'],
] as const
export function DistrictLab({
  page,
  worker,
  centreId,
  guest,
}: {
  page: string
  worker: boolean
  centreId: string
  guest: boolean
}) {
  const [data, setData] = useState<{
      children: Child[]
      actions: Action[]
      referrals: Referral[]
      centres: Centre[]
    }>({ children: [], actions: [], referrals: [], centres: [] }),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [selected, setSelected] = useState(0),
    [register, setRegister] = useState<Register>()
  const { show } = useToast()
  async function load() {
    setBusy(true)
    setError('')
    try {
      if (worker) {
        const d = await api<any>('/worker/overview' + (centreId ? '?centre_id=' + centreId : ''))
        setData({
          children: d.children,
          actions: d.actions,
          referrals: d.referrals,
          centres: [d.centre],
        })
      } else {
        const [children, actions, referrals, centres] = await Promise.all([
          api<Child[]>('/admin/children?limit=500'),
          api<Action[]>('/admin/actions'),
          api<Referral[]>('/admin/referrals'),
          api<Centre[]>('/admin/centres'),
        ])
        setData({ children, actions, referrals, centres })
      }
    } catch (e) {
      setError(tr((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [worker, centreId])
  useEffect(() => {
    const cb = () => void load()
    window.addEventListener('recordschange', cb)
    return () => window.removeEventListener('recordschange', cb)
  }, [worker, centreId])
  const rows = data.children.map((c) => {
    const m = [...c.measurements].sort((a, b) => a.date.localeCompare(b.date))
    const flags: string[] = []
    if (new Set(m.map((x) => x.date)).size < m.length) flags.push(tr('Duplicate date'))
    if (m.some((x, i) => i > 0 && Math.abs(x.weight_kg - m[i - 1].weight_kg) > 2))
      flags.push(tr('Large weight change'))
    if (m.length >= 3 && m.slice(-3).every((x) => x.weight_kg === m[m.length - 1].weight_kg))
      flags.push(tr('Repeated weight'))
    if (!m.length || Date.now() - Date.parse(m[m.length - 1].date) > 45 * 86400000)
      flags.push(tr('Missing recent measurement'))
    return {
      c,
      m,
      flags,
      warning: m.length >= 3 && m[m.length - 1].weight_kg <= m[m.length - 3].weight_kg,
    }
  })
  const child = rows.find((r) => r.c.id === selected) || rows[0]
  const pending = data.actions.filter((a) => ['open', 'in_progress'].includes(a.status))
  const open = data.referrals.filter((r) => !['closed', 'cancelled'].includes(r.status))
  const chart = data.centres.map((c) => ({
    name: tr(c.name),
    score: c.dcs ?? 0,
    tasks: pending.filter((a) => a.centre_id === c.id).length,
  }))
  const title = modules.find((m) => m[0] === page)
  useEffect(() => {
    let alive = true
    setRegister(undefined)
    if ((page === 'field' || page === 'timeline') && child)
      api<Register>('/care?centre_id=' + child.c.centre_id)
        .then((d) => {
          if (alive) setRegister(d)
        })
        .catch((e) => show('Could not load your centre', e.message, 'error'))
    return () => {
      alive = false
    }
  }, [page, child?.c.centre_id])
  if (busy)
    return (
      <div className="page-loading">
        <div className="spinner" />
        {tr('Loading')}
      </div>
    )
  if (error)
    return (
      <div className="card">
        {error}
        <button onClick={load}>{tr('Try again')}</button>
      </div>
    )
  return (
    <section className="district-lab">
      <div className="lab-heading">
        <div>
          <small>{guest ? tr('FICTIONAL DEMONSTRATION') : tr('ASSIGNED RECORDS')}</small>
          <h1>{tr(title?.[1] || '')}</h1>
          <p>{tr('Review evidence and coordinate professional follow-up. Not a diagnosis.')}</p>
        </div>
        <Listen
          label="Play briefing"
          parts={[
            'brief',
            'tasks',
            pending.length,
            'refs',
            open.length,
            'due',
            pending.filter((a) => a.due_at && a.due_at.slice(0, 10) <= isoDay()).length,
          ]}
        />
      </div>
      <div className="lab-kpis">
        {[
          [tr('Children'), rows.length],
          [tr('Verification flags'), rows.filter((r) => r.flags.length).length],
          [tr('Pending tasks'), pending.length],
          [tr('Open referrals'), open.length],
        ].map(([label, value]) => (
          <article key={label} className="lab-card">
            <small>{label}</small>
            <h2>{value}</h2>
          </article>
        ))}
      </div>
      {['quality', 'warning', 'monitor', 'resources'].includes(page) && (
        <article className="lab-card">
          <h3>{tr('Centre confidence and workload')}</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chart}>
              <XAxis dataKey="name" hide />
              <YAxis />
              <Tooltip />
              <Bar name={tr('Data confidence')} dataKey="score" fill="#0d9488" radius={[5, 5, 0, 0]} />
              <Bar name={tr('Pending tasks')} dataKey="tasks" fill="#64748b" />
            </BarChart>
          </ResponsiveContainer>
        </article>
      )}
      {['quality', 'warning'].includes(page) && (
        <article className="lab-card">
          <h3>{tr('Evidence requiring review')}</h3>
          {rows
            .filter((r) => (page === 'quality' ? r.flags.length : r.warning || r.flags.length))
            .slice(0, 100)
            .map((r) => (
              <div className="lab-row" key={r.c.id}>
                <strong>{r.c.pseudonymous_id}</strong>
                <span>{tr(r.c.centre_name)}</span>
                <span>{r.flags.join(' · ') || tr('No gain across three records')}</span>
              </div>
            ))}
          {!rows.some((r) => r.flags.length || r.warning) && <p>{tr('No flags in loaded records')}</p>}
        </article>
      )}
      {['timeline', 'field', 'warning'].includes(page) && child && (
        <article className="lab-card">
          <select value={child.c.id} onChange={(e) => setSelected(+e.target.value)}>
            {rows.map((r) => (
              <option key={r.c.id} value={r.c.id}>
                {r.c.pseudonymous_id}
              </option>
            ))}
          </select>
          <p>{tr(child.c.centre_name)}</p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={child.m}>
              <XAxis dataKey="date" />
              <YAxis />
              <Tooltip />
              <Line name={tr('Weight (kg)')} dataKey="weight_kg" stroke="#0d9488" strokeWidth={3} />
            </LineChart>
          </ResponsiveContainer>
          {child.m.map((m) => (
            <div className="lab-row" key={m.date}>
              {m.date}
              <strong>
                {m.weight_kg} {tr('kg')}
              </strong>
            </div>
          ))}
          {data.referrals
            .filter((r) => r.child_id === child.c.id)
            .map((r) => (
              <div className="lab-row" key={r.id}>
                {tr(r.facility_name)} · {tr(r.status)}
              </div>
            ))}
        </article>
      )}
      {page === 'timeline' &&
        register?.records
          .filter((p) => p.child_id === child?.c.id)
          .map((p) => (
            <article className="panel" key={p.id}>
              <h3>
                {tr('Maternal care')} · {p.code}
              </h3>
              <Timeline record={p} />
            </article>
          ))}
      {['tasks', 'field'].includes(page) && (
        <article className="lab-card">
          <h3>{tr('Assigned work')}</h3>
          {data.actions.slice(0, 100).map((a) => (
            <div className="lab-row" key={a.id}>
              <span>
                {a.child_code} · {tr(a.title)}
              </span>
              <span>
                {tr(a.status)} · {a.due_at}
              </span>
              {pending.includes(a) && <Listen label="Task instructions" parts={['check']} />}
              {pending.includes(a) && (
                <button
                  className="button button-secondary"
                  onClick={async () => {
                    try {
                      await api(`/${worker ? 'worker' : 'admin'}/actions/${a.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          status: 'completed',
                          expected_status: a.status,
                          expected_version: a.version,
                        }),
                      })
                      await load()
                    } catch (e) {
                      show('Could not update task', (e as Error).message, 'error')
                    }
                  }}
                >
                  {tr('Complete')}
                </button>
              )}
            </div>
          ))}
        </article>
      )}
      {page === 'recovery' && (
        <article className="lab-card">
          {data.referrals.map((r) => (
            <div key={r.id} className="lab-ref">
              <strong>
                {r.child_code} · {tr(r.facility_name)}
              </strong>
              <div className="lab-pipeline">
                {[tr('Referred'), tr('Acknowledged'), tr('Follow up'), tr('Closed')].map((s, i) => (
                  <span
                    key={s}
                    className={
                      i <= ['referred', 'acknowledged', 'follow_up', 'closed'].indexOf(r.status)
                        ? 'done'
                        : ''
                    }
                  >
                    {s}
                  </span>
                ))}
              </div>
              <p>{r.outcome_note}</p>
            </div>
          ))}
        </article>
      )}
      {page === 'resources' && <FieldScene />}
    </section>
  )
}

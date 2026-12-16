import { useMemo, useState } from 'react'
import './dit.css'
import './cp.css'
import './ap.css'
import { tr } from '../lib/language'
import { Listen, spell } from '../components/Voice'
import type { Action } from '../lib/types'

type Props = { actions: Action[]; busy: number | null; onComplete: (id: number) => void }
const SEV: Record<string, [string, string]> = { red: ['High', 'r'], amber: ['Medium', 'y'], green: ['Low', 'g'] }
const STATUS: Record<string, string> = { open: 'Pending', in_progress: 'In progress', completed: 'completed' }
const isOpen = (a: Action) => ['open', 'in_progress'].includes(a.status)
const day = (v: string | null) => (v ? new Date(v) : null)
const fmt = (d: Date | null) => (d ? d.toLocaleDateString(document.documentElement.lang + '-IN', { day: '2-digit', month: 'short' }) : tr('not set'))

export default function ActionsPremium({ actions, busy, onComplete }: Props) {
  const [view, setView] = useState<'board' | 'list'>('board'), [q, setQ] = useState(''), [sev, setSev] = useState('all'), [limit, setLimit] = useState(30)
  const now = Date.now()
  const late = (a: Action) => isOpen(a) && !!day(a.due_at) && (day(a.due_at) as Date).getTime() < now

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return actions.filter((a) => (sev === 'all' || a.severity === sev) && (!s || (a.child_code + ' ' + a.centre_name + ' ' + a.title + ' ' + a.owner_role).toLowerCase().includes(s)))
  }, [actions, q, sev])
  const order = (a: Action, b: Action) => (['red', 'amber', 'green'].indexOf(a.severity) - ['red', 'amber', 'green'].indexOf(b.severity)) || (+(day(a.due_at) || 9e15) - +(day(b.due_at) || 9e15))
  const open = filtered.filter(isOpen).sort(order)
  const cols: [string, string, Action[]][] = [
    ['open', 'Pending', open.filter((a) => a.status === 'open')],
    ['in_progress', 'In progress', open.filter((a) => a.status === 'in_progress')],
    ['completed', 'completed', filtered.filter((a) => a.status === 'completed')],
  ]
  const focus = open.slice(0, 3)
  const all = actions
  const kpis: [string, number, string][] = [
    ['Pending tasks', all.filter(isOpen).length, 'g'],
    ['High priority', all.filter((a) => isOpen(a) && a.severity === 'red').length, 'r'],
    ['Overdue', all.filter(late).length, 'y'],
    ['completed', all.filter((a) => a.status === 'completed').length, 'n'],
  ]
  const done = all.length ? Math.round((all.filter((a) => a.status === 'completed').length / all.length) * 100) : 0

  const card = (a: Action) => {
    const [label, tone] = SEV[a.severity] || ['Medium', 'y']
    return (
      <article key={a.id} className={'ap-card sev-' + tone}>
        <div className="ap-row"><b className="ap-code">{a.child_code}</b><span className={'chip ' + tone}>{tr(label)}</span></div>
        <strong>{tr(a.title)}</strong>
        <small>{tr(a.centre_name)} · {tr(a.owner_role)}</small>
        <div className="ap-row ap-meta">
          <span className={late(a) ? 'ap-late' : ''}>{tr('Due')} {fmt(day(a.due_at))}{late(a) ? ' · ' + tr('Overdue') : ''}</span>
          <span className="chip">{tr(STATUS[a.status] || a.status)}</span>
        </div>
        {isOpen(a) && (
          <div className="ap-row ap-do">
            <Listen parts={['child', ...spell(a.child_code), 'check']} spoken={a.child_code + '. ' + tr(a.title) + '. ' + tr(a.description)} />
            <button className="go" disabled={busy === a.id} onClick={() => onComplete(a.id)}>{busy === a.id ? '…' : '✓ ' + tr('Complete')}</button>
          </div>
        )}
      </article>
    )
  }

  return (
    <div className="dit ap">
      <header>
        <div><small>{tr('District workspace')}</small><h1>{tr('Actions & Tasks')}</h1><p className="cp-sub">{tr('Triage priority actions and coordinate the district’s open work.')}</p></div>
        <span className="chip">{tr('Generated records')}</span>
      </header>

      <div className="ap-hero">
        <div className="ap-ring" style={{ ['--p' as string]: done + '%' }}><div><b>{done}%</b><span>{tr('completed')}</span></div></div>
        <div className="kpis ap-kpis">{kpis.map(([k, v, tone]) => <div className="card" key={k}><span>{tr(k)}</span><h2>{v.toLocaleString('en-IN')}</h2><i className={'ap-bar ' + tone} /></div>)}</div>
      </div>

      {!!focus.length && (
        <section>
          <div className="bar"><b>{tr('Focus queue')}</b><span className="cp-note">{tr('Highest priority and earliest due first')}</span></div>
          <div className="ap-focus">{focus.map(card)}</div>
        </section>
      )}

      <section className="card">
        <div className="bar">
          <div className="tabs">
            <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}>{tr('Board')}</button>
            <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>{tr('List')}</button>
          </div>
          <div className="tabs ap-sev">
            {[['all', 'All records'], ['red', 'High'], ['amber', 'Medium'], ['green', 'Low']].map(([k, l]) => <button key={k} className={sev === k ? 'on' : ''} onClick={() => setSev(k)}>{tr(l)}</button>)}
          </div>
          <input type="search" aria-label={tr('Search')} placeholder={tr('Filter records...')} value={q} onChange={(e) => { setQ(e.target.value); setLimit(30) }} />
        </div>

        {view === 'board' ? (
          <div className="ap-board">
            {cols.map(([k, title, list]) => (
              <div className="ap-col" key={k}>
                <div className="ap-col-head"><b>{tr(title)}</b><span className="chip">{list.length}</span></div>
                {list.slice(0, 12).map(card)}
                {!list.length && <p className="ap-empty">{tr('No open actions')}</p>}
                {list.length > 12 && <p className="ap-empty">+{list.length - 12} · {tr('Switch to list view')}</p>}
              </div>
            ))}
          </div>
        ) : (
          <div className="cp-scroll">
            <table>
              <thead><tr><th>{tr('Centre')}</th><th>{tr('Concern')}</th><th>{tr('Assigned role')}</th><th>{tr('Due')}</th><th>{tr('Priority')}</th><th>{tr('Current status')}</th><th></th></tr></thead>
              <tbody>
                {[...open, ...cols[2][2]].slice(0, limit).map((a) => {
                  const [label, tone] = SEV[a.severity] || ['Medium', 'y']
                  return (
                    <tr key={a.id}>
                      <td><b className="cp-code">{a.child_code}</b><br /><small>{tr(a.centre_name)}</small></td>
                      <td>{tr(a.title)}</td>
                      <td>{tr(a.owner_role)}</td>
                      <td className={late(a) ? 'ap-late' : ''}>{fmt(day(a.due_at))}</td>
                      <td><span className={'chip ' + tone}>{tr(label)}</span></td>
                      <td><span className="chip">{tr(STATUS[a.status] || a.status)}</span></td>
                      <td>{isOpen(a) && <button className="go" disabled={busy === a.id} onClick={() => onComplete(a.id)}>{'✓ ' + tr('Complete')}</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {limit < open.length + cols[2][2].length && <div className="bar cp-pager"><button onClick={() => setLimit(limit + 30)}>{tr('Show more')}</button></div>}
          </div>
        )}
      </section>

      <footer><span>PoshanSetu · Team NAVKALP · India @71/100 Challenge</span><span>{tr('Prototype · No live clinical or government data')}</span></footer>
    </div>
  )
}

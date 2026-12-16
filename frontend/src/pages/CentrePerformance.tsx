import { memo, useEffect, useMemo, useState } from 'react'
import './dit.css'
import './cp.css'
import TwinMap3D from './TwinMap3D'
import { tr } from '../lib/language'
import type { Action, Centre, Referral } from '../lib/types'

const PAGE = 20
const CLASS: Record<string, [string, string]> = {
  adequate: ['Adequate', 'g'],
  watch: ['Watch', 'y'],
  support_review: ['Support review', 'r'],
}
const cls = (c: Centre) => CLASS[c.dcs_status] || ['Not calculated', 'n']
const workers = (c: Centre) => c.aww_count + c.asha_count + c.anm_count

// The map keeps its own clock so the walking workers never re-render the directory table.
const LiveMap = memo(function LiveMap({ open, queue, active, flat, routes, heat, zoom }: { open: number; queue: number; active: number; flat: boolean; routes: boolean; heat: boolean; zoom: number }) {
  const [t, setT] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setT((v) => v + 0.02), 100)
    return () => clearInterval(id)
  }, [])
  return <TwinMap3D s={{ open, queue, active }} zoom={zoom} flat={flat} routes={routes} heat={heat} t={t} />
})

export default function CentrePerformance({ centres, actions = [], referrals = [] }: { centres: Centre[]; actions?: Action[]; referrals?: Referral[] }) {
  const [q, setQ] = useState(''), [filter, setFilter] = useState('all'), [block, setBlock] = useState('all'), [page, setPage] = useState(0)
  const [sel, setSel] = useState<number | null>(centres[0]?.id ?? null)
  const [zoom, setZoom] = useState(1), [flat, setFlat] = useState(false), [routes, setRoutes] = useState(true), [heat, setHeat] = useState(false)

  const blocks = useMemo(() => {
    const m = new Map<string, Centre[]>()
    centres.forEach((c) => m.set(c.block, [...(m.get(c.block) || []), c]))
    return [...m.entries()].map(([name, list]) => {
      const scored = list.filter((c) => c.dcs !== null)
      return { name, count: list.length, avg: scored.length ? scored.reduce((s, c) => s + (c.dcs as number), 0) / scored.length : null, staff: list.reduce((s, c) => s + workers(c), 0) }
    })
  }, [centres])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return centres.filter((c) => (block === 'all' || c.block === block) && (filter === 'all' || c.dcs_status === filter || (filter === 'not_calculated' && !CLASS[c.dcs_status])) && (!s || (c.code + ' ' + c.name + ' ' + c.block).toLowerCase().includes(s)))
  }, [centres, q, filter, block])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE)

  const scope = block === 'all' ? centres : centres.filter((c) => c.block === block)
  const roles: [string, number][] = [
    ['AWW', scope.reduce((s, c) => s + c.aww_count, 0)],
    ['ASHA', scope.reduce((s, c) => s + c.asha_count, 0)],
    ['ANM', scope.reduce((s, c) => s + c.anm_count, 0)],
  ]
  const total = roles.reduce((s, r) => s + r[1], 0)
  const ids = new Set(scope.map((c) => c.id))
  const openActions = actions.filter((a) => ids.has(a.centre_id) && ['open', 'in_progress'].includes(a.status)).length || scope.reduce((s, c) => s + c.open_actions, 0)
  const openRefs = referrals.filter((r) => ids.has(r.centre_id) && !['closed', 'cancelled'].includes(r.status)).length
  const needSupport = scope.filter((c) => c.dcs_status === 'support_review').length
  const centre = centres.find((c) => c.id === sel)
  const n = (v: number) => v.toLocaleString('en-IN')

  return (
    <div className="dit cp">
      <header>
        <div>
          <small>{tr('District workspace')}</small>
          <h1>{tr('Centre Performance')}</h1>
          <p className="cp-sub">{tr('Compare centre coverage, data quality and the field workforce in one view.')}</p>
        </div>
        <span className="chip">{tr(centres[0]?.provenance === 'synthetic_demo' ? 'Generated records' : 'Imported centre information')}</span>
      </header>

      <div className="kpis cp-blocks">
        <button className={'card cp-block' + (block === 'all' ? ' on' : '')} onClick={() => { setBlock('all'); setPage(0) }}>
          <span>{tr('All blocks')}</span>
          <b>{n(centres.length)} {tr('centres')}</b>
          <em>{n(centres.reduce((s, c) => s + workers(c), 0))} {tr('field workers')}</em>
        </button>
        {blocks.slice(0, 4).map((b) => (
          <button key={b.name} className={'card cp-block' + (block === b.name ? ' on' : '')} onClick={() => { setBlock(b.name); setPage(0) }}>
            <span>{tr(b.name)}</span>
            <b>{n(b.count)} {tr('centres')} · {b.avg === null ? '—' : Math.round(b.avg) + '/100'}</b>
            <em>{n(b.staff)} {tr('field workers')}</em>
          </button>
        ))}
      </div>

      <div className="cp-top">
        <section className="card">
          <div className="bar">
            <b>{tr('Village operations map')}</b>
            <button className={heat ? 'on' : ''} onClick={() => setHeat(!heat)}>{tr('Heatmap')}</button>
            <button className={routes ? 'on' : ''} onClick={() => setRoutes(!routes)}>{tr('Routes')}</button>
          </div>
          <LiveMap open={openActions} queue={openRefs} active={Math.round(total * 0.62)} flat={flat} routes={routes} heat={heat} zoom={zoom} />
          <div className="bar">
            <button aria-label={tr('Zoom in')} onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))}>＋</button>
            <button aria-label={tr('Zoom out')} onClick={() => setZoom((z) => Math.max(0.7, z - 0.15))}>－</button>
            <button aria-label={tr('Reset view')} onClick={() => setZoom(1)}>◎</button>
            <button onClick={() => setFlat(!flat)}>{flat ? '3D' : '2D'}</button>
            <span className="cp-note">{tr('Schematic positions. Individual child records are never plotted.')}</span>
          </div>
        </section>

        <aside className="card">
          <h3>{tr('Workers overview')}</h3>
          <p className="cp-sub">{block === 'all' ? tr('All blocks') : tr(block)} · {n(scope.length)} {tr('centres')}</p>
          <div className="cp-total"><b>{n(total)}</b><span>{tr('field workers')}</span></div>
          {roles.map(([name, v]) => (
            <div key={name} className="cp-role">
              <span><i className={'cp-dot ' + name.toLowerCase()} />{name}</span>
              <b>{n(v)}</b>
              <div className="cp-track"><div className={'meter ' + name.toLowerCase()} style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div>
            </div>
          ))}
          <div className="stat"><span>{tr('Pending assignments')}</span><b>{n(openActions)}</b></div>
          <div className="stat"><span>{tr('Open referrals')}</span><b>{n(openRefs)}</b></div>
          <div className="stat"><span>{tr('Support review')}</span><b>{n(needSupport)}</b></div>
          {centre && (
            <div className="box cp-sel">
              <small>{tr('Selected centre')}</small>
              <b>{centre.code} · {tr(centre.name)}</b>
              <span>{tr(centre.block)} · {n(centre.enrolled_children)} {tr('children')}</span>
              <span>AWW {centre.aww_count} · ASHA {centre.asha_count} · ANM {centre.anm_count}</span>
              <span>{tr('DCS')} {centre.dcs === null ? tr('Not set') : `${centre.dcs}/100`} · {n(centre.open_actions)} {tr('Open actions')}</span>
            </div>
          )}
        </aside>
      </div>

      <section className="card">
        <div className="bar">
          <div className="cp-head"><h3>{tr('Centre Directory')}</h3><p className="cp-sub">{n(rows.length)} {tr('centres')}</p></div>
          <input type="search" aria-label={tr('Search')} placeholder={tr('Search centre or block...')} value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          <select aria-label={tr('Classification')} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(0) }}>
            <option value="all">{tr('All classifications')}</option>
            <option value="adequate">{tr('Adequate')}</option>
            <option value="watch">{tr('Watch')}</option>
            <option value="support_review">{tr('Support review')}</option>
            <option value="not_calculated">{tr('Not calculated')}</option>
          </select>
        </div>
        <div className="cp-scroll">
          <table>
            <thead><tr><th>{tr('Centre')}</th><th>{tr('Name')}</th><th>{tr('Block')}</th><th>{tr('Registered children')}</th><th>{tr('Workers')}</th><th>{tr('DCS')}</th><th>{tr('Classification')}</th></tr></thead>
            <tbody>
              {shown.map((c) => {
                const [label, tone] = cls(c)
                return (
                  <tr key={c.id} className={sel === c.id ? 'cp-on' : ''} onClick={() => setSel(c.id)}>
                    <td><b className="cp-code">{c.code}</b></td>
                    <td>{tr(c.name)}</td>
                    <td>{tr(c.block)}</td>
                    <td>{c.enrolled_children}</td>
                    <td>{workers(c)}</td>
                    <td>{c.dcs === null ? '—' : `${c.dcs}/100`}</td>
                    <td><span className={'chip ' + tone}>{tr(label)}</span></td>
                  </tr>
                )
              })}
              {!shown.length && <tr><td colSpan={7}>{tr('No matching centres')}</td></tr>}
            </tbody>
          </table>
        </div>
        {rows.length > PAGE && (
          <div className="bar cp-pager">
            <button disabled={!page} onClick={() => setPage(page - 1)}>{tr('Previous')}</button>
            <span>{page + 1} / {pages}</span>
            <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{tr('Next')}</button>
          </div>
        )}
      </section>

      <footer><span>PoshanSetu · Team NAVKALP · India @71/100 Challenge</span><span>{tr('Prototype · No live clinical or government data')}</span></footer>
    </div>
  )
}

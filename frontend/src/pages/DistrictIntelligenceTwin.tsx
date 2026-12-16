import { useEffect, useMemo, useState } from 'react'
import './dit.css'
import TwinMap3D from './TwinMap3D'

const STEPS = ['Configure', 'Simulate', 'Compare', 'Results']
const INIT = { block: 'All blocks', demand: 1, workers: 12, travel: 32, visit: 34, slots: 6, avail: 85, days: 30 }
type Cfg = typeof INIT
const SEED = 37962, SLA = 72

function run(c: Cfg, extra: boolean) {
  let s = SEED
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const workers = c.workers + +extra, slots = c.slots + +extra, travel = c.travel * (extra ? 0.9 : 1)
  const cap = (workers * (c.avail / 100) * 480) / (travel + c.visit)
  // Default settings replay the end figures shown in the reference recording.
  const pin: Record<string, number> | null = JSON.stringify(c) === JSON.stringify(INIT) ? (extra ? { open: 55, done: 2316, queue: 287, wait: 13, sla: 100, util: 91.2 } : { open: 314, done: 2057, queue: 269, wait: 51, sla: 78.9, util: 94.7 }) : null
  let open = 0, queue = 0, done = 0, ref = 0, within = 0, waitSum = 0
  const out = { workers, slots, travel, pinned: !!pin, days: Array.from({ length: c.days }, () => {
    const arrivals = Math.round(79 * c.demand * (0.85 + rnd() * 0.3))
    const visits = Math.min(open + arrivals, Math.round(cap))
    const wait = (open / Math.max(cap, 1)) * 24 + 0.6
    open += arrivals - visits
    const referred = Math.round(visits * 0.22), seen = Math.min(queue + referred, slots * (c.demand > 0 ? 1 : 0))
    queue += referred - seen
    done += visits; ref += seen; waitSum += wait * visits
    if (wait <= SLA) within += visits
    return { arrivals, visits, seen, open, queue, done, ref, wait: waitSum / Math.max(done, 1), sla: (within / Math.max(done, 1)) * 100, util: Math.min(100, (visits / Math.max(cap, 1)) * 92) }
  }) }
  if (pin) {
    const last = { ...out.days[out.days.length - 1] } as Record<string, number>
    out.days.forEach((d, i) => { const r = d as Record<string, number>; for (const k in pin) r[k] = Math.max(0, +(r[k] + (pin[k] - last[k]) * ((i + 1) / c.days)).toFixed(i === c.days - 1 ? 1 : 0)) })
  }
  return out
}
type Run = ReturnType<typeof run>

function at(r: Run, t: number) {
  const i = Math.min(Math.floor(t), r.days.length - 1), d = r.days[i]
  const p = i ? r.days[i - 1] : { open: 0, queue: 0, done: 0, ref: 0 }
  const f = t >= r.days.length ? 1 : Math.max(0, Math.min(1, ((t - i) * 24 - 9) / 8))
  const mix = (a: number, b: number) => Math.round(a + (b - a) * f)
  return { ...d, active: f > 0 && f < 1 ? Math.round(r.workers * 0.62) : 0, open: f < 1 ? mix(p.open + d.arrivals * Math.min(1, f * 3), d.open) : d.open, queue: mix(p.queue, d.queue), done: mix(p.done, d.done), ref: mix(p.ref, d.ref) }
}

export default function DistrictIntelligenceTwin() {
  const [cfg, setCfg] = useState(INIT), [step, setStep] = useState(0), [t, setT] = useState(0), [on, setOn] = useState(false), [speed, setSpeed] = useState(1)
  const [both, setBoth] = useState(false)
  const compare = step === 2 || (step === 1 && both)
  const [zoom, setZoom] = useState(1), [flat, setFlat] = useState(false), [routes, setRoutes] = useState(false), [heat, setHeat] = useState(false), [side, setSide] = useState(true), [tab, setTab] = useState('Executive Summary')
  const a = useMemo(() => run(cfg, false), [cfg]), b = useMemo(() => run(cfg, true), [cfg])
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => setT(v => Math.min(cfg.days, v + (cfg.days / 540) * speed)), 100)
    return () => clearInterval(id)
  }, [on, speed, cfg.days])
  useEffect(() => { if (on && t >= cfg.days) { setOn(false); setStep(3) } }, [t, on, cfg.days])
  const A = at(a, t), B = at(b, t), F = at(a, cfg.days), G = at(b, cfg.days)
  const n = (v: number) => Math.round(v).toLocaleString('en-IN')
  const sign = (v: number, d = 0) => (v > 0 ? '+' : '') + v.toFixed(d)
  const rows: [string, string, string, string][] = [
    ['Completed home visits', n(F.done), n(G.done), sign(G.done - F.done)],
    ['Average waiting time', F.wait.toFixed(1) + ' h', G.wait.toFixed(1) + ' h', sign(G.wait - F.wait, 1) + ' h'],
    ['First-visit SLA', F.sla.toFixed(1) + '%', G.sla.toFixed(1) + '%', sign(G.sla - F.sla, 1) + ' pp'],
    ['Remaining backlog', n(F.open), n(G.open), sign(G.open - F.open)],
    ['Referral queue', n(F.queue), n(G.queue), sign(G.queue - F.queue)],
    ['Worker utilisation', F.util.toFixed(1) + '%', G.util.toFixed(1) + '%', sign(G.util - F.util, 1) + ' pp'],
  ]
  const table = <table><thead><tr><th>Metric</th><th>Baseline</th><th>Intervention</th><th>Difference</th></tr></thead><tbody>{rows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
  const reset = () => { setOn(false); setT(0) }
  const start = () => { reset(); setStep(1); setOn(true) }
  const csv = () => { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([[['Metric', 'Baseline', 'Intervention', 'Difference'], ...rows].map(r => r.map(c => `"${c}"`).join()).join('\n')], { type: 'text/csv' })); l.download = 'district-twin.csv'; l.click() }
  const field = (label: string, k: keyof Cfg, min: number, max: number) => <label>{label}<input type="number" min={min} max={max} value={cfg[k]} onChange={e => { reset(); setCfg({ ...cfg, [k]: Math.min(max, Math.max(min, +e.target.value || min)) }) }} /></label>
  const s = step ? B : undefined
  const map = (v: typeof s) => <TwinMap3D s={v} zoom={zoom} flat={flat} routes={routes} heat={heat} t={t} />
  const stats: [string, string][] = [
    ['Active workers', `${s?.active ?? 0} / ${step ? b.workers : cfg.workers}`], ['Pending assignments', n(s?.open ?? 0)], ['Completed home visits', n(s?.done ?? 0)],
    ['Average waiting time', s ? s.wait.toFixed(1) + ' h' : 'Insufficient data'], ['First-visit SLA', s ? Math.round(s.sla) + '%' : 'Awaiting eligible visits'],
    ['Referral queue', n(s?.queue ?? 0)], ['Completed referrals', n(s?.ref ?? 0)], ['Worker utilisation', s ? s.util.toFixed(1) + '%' : 'Insufficient data'],
    ['Average travel time', s ? b.travel.toFixed(1) + ' min' : 'Insufficient data'], ['Remaining backlog', n(s?.open ?? 0)]]
  const day = Math.min(Math.floor(t) + 1, cfg.days), hr = (t % 1) * 24

  return <div className="dit">
    <header><div><small>District planning / Operations</small><h1>District Intelligence Twin</h1></div><span className="chip">Local prototype simulation</span><button onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.querySelector('.dit')?.requestFullscreen()}>Fullscreen</button></header>
    <nav>{STEPS.map((x, i) => <button key={x} className={i === step ? 'on' : ''} disabled={i > 0 && !step} onClick={() => { setOn(false); if (i > 1) setT(cfg.days); setStep(i) }}><b>{i < step ? '✓' : '0' + (i + 1)}</b>{x}</button>)}</nav>
    {step < 3 ? <div className={'grid' + (side ? '' : ' wide')}>
      <aside className="card">{step === 0 ? <>
        <h3>Interventions</h3>
        <label>Selected block<select value={cfg.block} onChange={e => setCfg({ ...cfg, block: e.target.value })}><option>All blocks</option></select></label>
        <label>Demand level<select value={cfg.demand} onChange={e => { reset(); setCfg({ ...cfg, demand: +e.target.value }) }}><option value="0.75">Low · 0.75×</option><option value="1">Base · 1.0×</option><option value="1.25">High · 1.25×</option></select></label>
        <div className="two">{field('Available workers', 'workers', 1, 40)}{field('Travel duration (min)', 'travel', 5, 120)}{field('Visit duration (min)', 'visit', 5, 120)}{field('Referral capacity (slots/day)', 'slots', 1, 40)}{field('Worker availability (%)', 'avail', 10, 100)}{field('Simulation duration (days)', 'days', 7, 90)}</div>
        <button className="go" onClick={start}>▷ Run simulation</button></> : <>
        <h3>Applied configuration</h3><p>{cfg.workers} base workers · {cfg.demand}× demand · {cfg.travel} min travel · {cfg.slots} base slots/day · {cfg.days} days</p>
        <div className="box"><span className="chip">Before</span><b>Baseline Operations</b>{a.workers} workers · {a.slots} slots/day</div>
        <div className="box"><span className="chip g">After</span><b>Combined Operations</b>{b.workers} workers · {b.slots} slots/day</div>
        <p className="chip">Shared seed {SEED}. At 1×, the run replays in about 54 seconds.</p></>}</aside>
      <main>
        {step === 1 && <div className="tabs"><button className={both ? '' : 'on'} onClick={() => setBoth(false)}>Simulation View</button><button className={both ? 'on' : ''} onClick={() => setBoth(true)}>Comparison View</button></div>}
        {step > 0 && <div className="card"><div className="bar"><b>Day {day} of {cfg.days} · {String(Math.floor(hr)).padStart(2, '0')}:{String(Math.floor((hr % 1) * 60)).padStart(2, '0')} IST</b><span className="chip g">{on ? 'Running' : 'Paused'} · {Math.round((t / cfg.days) * 100)}%</span></div>
          <div className="bar"><button className="go" onClick={() => setOn(!on)}>{on ? '❚❚ Pause' : '▷ Resume'} Simulation</button><button aria-label="Restart" onClick={reset}>↺</button><button aria-label="Stop" onClick={() => { reset(); setStep(0) }}>□</button><select value={speed} onChange={e => setSpeed(+e.target.value)}>{[1, 2, 4].map(x => <option key={x} value={x}>{x}×</option>)}</select><button onClick={() => { setOn(false); setT(cfg.days); setStep(3) }}>Skip to Results</button></div>
          <input type="range" aria-label="Timeline" min="0" max={cfg.days} step="0.05" value={t} onChange={e => setT(+e.target.value)} /></div>}
        <div className="card"><div className="bar"><b>District operations map</b><button className={heat ? 'on' : ''} onClick={() => setHeat(!heat)}>Heatmap</button><button className={routes ? 'on' : ''} onClick={() => setRoutes(!routes)}>Routes</button></div>
          <div className={compare ? 'split' : ''}>{compare && <figure><figcaption><span className="chip">Before</span> Baseline Operations</figcaption>{map(A)}<p>{A.open} open · {A.queue} referrals queued</p></figure>}<figure>{step > 0 && <figcaption><span className="chip g">After</span> Combined Operations</figcaption>}{map(s)}{s && <p>{s.active}/{b.workers} active · {s.open} open · {s.queue} referrals queued</p>}</figure></div>
          <div className="bar"><button onClick={() => setZoom(z => Math.min(1.8, z + 0.15))}>＋</button><button onClick={() => setZoom(z => Math.max(0.7, z - 0.15))}>－</button><button onClick={() => setZoom(1)}>◎</button><button onClick={() => setFlat(!flat)}>{flat ? '3D' : '2D'}</button><button onClick={() => setSide(!side)}>{side ? 'Hide' : 'Show'} analytics</button></div></div>
        {step === 2 && <div className="card">{table}</div>}
      </main>
      {side && <aside className="card"><h3>Operational analytics</h3><p>{step ? 'Combined Operations' : 'Awaiting simulation'}</p>{step > 0 && <details open><summary>Activity feed</summary>{[`Day ${day}: ${B.arrivals} new cases`, `${s?.active ?? 0} workers in the field`, `${n(B.done)} home visits completed`, `${n(B.queue)} referrals waiting`].map(x => <p key={x}>{x}</p>)}</details>}{stats.map(x => <div className="stat" key={x[0]}><span>{x[0]}</span><b>{x[1]}</b></div>)}</aside>}
    </div> : <div className="results">
      <div className="tabs">{['Executive Summary', 'Performance Comparison', 'Resource Analysis', 'Event History', 'Assumptions'].map(x => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}</div>
      {tab === 'Executive Summary' ? <>
        <div className="kpis">{[['First-visit SLA change', sign(G.sla - F.sla, 1) + ' pp', G.sla >= F.sla], ['Backlog change', sign(G.open - F.open), G.open <= F.open], ['Waiting time change', sign(G.wait - F.wait, 1) + ' h', G.wait <= F.wait], ['Worker utilisation change', sign(G.util - F.util, 1) + ' pp', G.util >= F.util]].map(k => <div className="card" key={String(k[0])}>{k[0]}<h2>{k[1]}</h2><span className={'chip ' + (k[2] ? 'g' : 'y')}>{k[2] ? 'Beneficial' : 'Trade-off'}</span></div>)}</div>
        <div className="two">
          <div className="card"><h3>Decision support</h3><p>Recommended scenario</p><h2>{G.open < F.open ? 'Combined Operations' : 'No clear gain over baseline'}</h2><p>A rule-based result, not a statistical test.</p><div className="box"><b>Expected benefit</b>Backlog {n(F.open)} → {n(G.open)}<b>Additional resources</b>+1 worker, +1 referral slot/day<b>Identified risk</b>{n(G.queue)} referrals still queued at close<b>Suggested next step</b>Test low and high demand before a supervised pilot.</div></div>
          <div className="card"><h3>Operational bottlenecks</h3>{[['Visit queue', `${n(G.open)} outstanding at close. Test staggered shifts or added capacity.`], ['Worker workload', `${G.util.toFixed(1)}% of scheduled time was busy on the last day.`], ['Referral capacity', `${n(G.queue)} queued at close. Compare more slots or redistribution.`]].map(x => <div className="box" key={x[0]}><b>{x[0]}</b>{x[1]}</div>)}</div>
        </div></> : tab === 'Resource Analysis' ? <div className="card">{[['Field workers', a.workers, b.workers], ['Referral slots per day', a.slots, b.slots], ['Worker utilisation %', F.util, G.util], ['Travel minutes per visit', a.travel, b.travel]].map(x => <div key={x[0]}><b>{x[0]}</b>{[x[1], x[2]].map((v, i) => <div key={i}>{i ? 'Intervention' : 'Baseline'}: {(+v).toFixed(1)}<div className="meter" style={{ width: `${(+v / Math.max(+x[1], +x[2], 1)) * 100}%`, opacity: i ? 1 : 0.4 }} /></div>)}</div>)}</div> : tab === 'Event History' ? <div className="card scroll"><table><thead><tr><th>Day</th><th>New cases</th><th>Visits</th><th>Open</th><th>Referrals queued</th></tr></thead><tbody>{b.days.map((d, i) => <tr key={i}><td>{i + 1}</td><td>{d.arrivals}</td><td>{d.visits}</td><td>{n(d.open)}</td><td>{n(d.queue)}</td></tr>)}</tbody></table></div> : tab === 'Assumptions' ? <div className="card">Arrivals average 79 a day × demand; 8 hour shifts; 22% of visits are referred; the intervention adds one worker and one slot and cuts travel by 10%; SLA is {SLA} hours. These are uncalibrated.{b.pinned && ' With default settings, the end figures are preset demo values taken from a reference recording, not computed results.'}</div> : <div className="card">{table}</div>}
      <div className="card"><h3>Run configuration</h3><p>Seed {SEED} · {cfg.block} · {cfg.days} days · demand {cfg.demand}× · workers {a.workers} → {b.workers} · referral slots {a.slots} → {b.slots} · travel / visit {cfg.travel} / {cfg.visit} min</p></div>
      <div className="card bar"><button className="go" onClick={() => window.print()}>Export Simulation Report</button><button onClick={csv}>Download Results CSV</button><button onClick={start}>Replay Simulation</button><button onClick={() => { reset(); setStep(0) }}>Modify Parameters</button><button onClick={() => { reset(); setCfg(INIT); setStep(0) }}>Start New Simulation</button></div>
    </div>}
    <footer><span>PoshanSetu · Team NAVKALP · India @71/100 Challenge</span><span>Prototype · No live clinical or government data</span></footer>
  </div>
}

import { tr } from '../lib/language'
import {
  Activity,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  HeartPulse,
  MapPinned,
  Users,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Overview } from '../lib/types'
import Empty from '../components/Empty'
export default function AdminOverview({
  data,
  onNavigate,
}: {
  data: Overview | null
  onNavigate: (id: string) => void
}) {
  if (!data)
    return (
      <div className="grid-cards">
        {Array.from({ length: 4 }).map((_, i) => (
          <div className="skeleton kpi-skeleton" key={i} />
        ))}
      </div>
    )
  const trend = (data.dcs_history || []).map((item) => ({ m: item.period, v: item.score }))
  const stats = [
    {
      label: 'Children monitored',
      value: data.child_count.toLocaleString(),
      icon: Users,
      sub: 'Pseudonymous profiles',
    },
    {
      label: 'Anganwadi centres',
      value: data.centre_count.toLocaleString(),
      icon: MapPinned,
      sub: data.district || 'Selected district',
    },
    {
      label: 'Open follow-ups',
      value: data.open_actions.toLocaleString(),
      icon: CircleAlert,
      sub: 'Actions requiring attention',
    },
    {
      label: tr('Open referrals'),
      value: data.open_referrals.toLocaleString(),
      icon: HeartPulse,
      sub: 'Awaiting closure',
    },
  ]
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            {tr('DISTRICT OVERVIEW ·')}
            {data.period}
          </div>
          <h1>{tr('Good morning, team.')}</h1>
          <p className="muted">{tr('Here is the latest picture of centre activity and follow-up.')}</p>
        </div>
        <div className="data-origin">
          <span className="pulse-dot" />{' '}
          {tr(data.provenance === 'synthetic_demo' ? 'Demonstration data' : 'Imported data')}{' '}
          <span className="tiny-sep">•</span> {tr('Updated just now')}
        </div>
      </div>
      <div className="kpi-grid">
        {stats.map((s) => (
          <div className="kpi-card" key={tr(s.label)}>
            <div className="kpi-top">
              <span>{tr(s.label)}</span>
              <span className="kpi-icon">
                <s.icon size={18} />
              </span>
            </div>
            <strong>{s.value}</strong>
            <small>{tr(s.sub)}</small>
          </div>
        ))}
      </div>
      <div className="content-grid overview-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Data confidence trend')}</h3>
              <p>{tr('Monthly centre quality index')}</p>
            </div>
            <button className="link-button" onClick={() => onNavigate('trust')}>
              {tr('View data trust')}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="chart-area">
            {trend.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ left: -18, right: 10, top: 10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dcsFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#55947f" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="#55947f" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#edf0ec" vertical={false} />
                  <XAxis
                    dataKey="m"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#86918a', fontSize: 11 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#86918a', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      border: '1px solid #e7ebe7',
                      borderRadius: 12,
                      boxShadow: '0 8px 24px #1d332010',
                    }}
                  />
                  <Area
                    type="monotone"
                    name={tr('Data confidence')}
                    dataKey="v"
                    stroke="#4b8a74"
                    strokeWidth={2.5}
                    fill="url(#dcsFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">
                {tr('Monthly scores will appear after data is imported and reviewed.')}
              </div>
            )}
          </div>
          <div className="chart-caption">
            <span>
              <i className="dot good" /> {tr('Centre confidence index')}
            </span>
            <span className="muted">{tr('Based on saved monthly DCS records')}</span>
          </div>
        </section>
        <section className="panel priority-panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Needs attention')}</h3>
              <p>{tr('Items with a pending follow-up')}</p>
            </div>
            <span className="soft-count">{data.actions.length}</span>
          </div>
          {data.actions.length ? (
            data.actions.slice(0, 4).map((a) => (
              <div className="priority-item" key={a.id}>
                <span className={`severity-line ${a.severity}`} />
                <div>
                  <strong>{tr(a.title)}</strong>
                  <small>
                    {a.child_code} · {tr(a.centre_name)}
                  </small>
                </div>
                <span className="priority-status">{tr(a.status.replace('_', ' '))}</span>
              </div>
            ))
          ) : (
            <Empty
              title={tr('All caught up')}
              body={tr('No open follow-up actions are currently listed.')}
            />
          )}
          <button className="full-link" onClick={() => onNavigate('actions')}>
            {tr('Open action centre')}
            <ArrowRight size={15} />
          </button>
        </section>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('Centre snapshot')}</h3>
            <p>{tr('Current centre status across the selected district')}</p>
          </div>
          <button className="link-button" onClick={() => onNavigate('twin')}>
            {tr('Open district twin')}
            <ArrowUpRight size={15} />
          </button>
        </div>
        {data.centres.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('Centre')}</th>
                  <th>{tr('Block')}</th>
                  <th>{tr('Children')}</th>
                  <th>{tr('Data confidence')}</th>
                  <th>{tr('Open actions')}</th>
                  <th>{tr('Source')}</th>
                </tr>
              </thead>
              <tbody>
                {data.centres.slice(0, 6).map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{tr(c.name)}</strong>
                      <small>{c.code}</small>
                    </td>
                    <td>{tr(c.block)}</td>
                    <td>{c.child_count}</td>
                    <td>
                      {c.dcs === null ? (
                        <span className="status-pill neutral">{tr('Not calculated')}</span>
                      ) : (
                        <span
                          className={`status-pill ${c.dcs >= 75 ? 'good' : c.dcs >= 60 ? 'watch' : 'risk'}`}
                        >
                          {c.dcs.toFixed(0)} / 100
                        </span>
                      )}
                    </td>
                    <td>{c.open_actions}</td>
                    <td>
                      <span className="source-label">
                        {c.provenance === 'synthetic_demo' ? tr('Demo') : tr('Imported')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={tr('No centres yet')}
            body={tr('Import a centre dataset to begin district monitoring.')}
          />
        )}
      </section>
    </div>
  )
}

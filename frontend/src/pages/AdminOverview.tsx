import { useMemo, useState } from 'react'
import {
  AreaChart,
  Area,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Line,
  ComposedChart,
} from 'recharts'
import {
  Baby,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  Route,
  SlidersHorizontal,
  ShieldCheck,
  Activity,
  ClipboardCheck,
  UsersRound,
  ArrowRight,
} from 'lucide-react'
import { tr, lang } from '../lib/language'
import type { Child, Action, Referral, Overview, Centre } from '../lib/types'
import { isoDay } from '../lib/care'
import { review } from '../lib/review'

const teal = '#088678',
  blue = '#5078ce',
  amber = '#f2aa56',
  purple = '#8770ca'
const fmt = (n: number) => n.toLocaleString(lang + '-IN')
const axis = { axisLine: false, tickLine: false, tick: { fontSize: 11, fill: '#64768a' }, tickMargin: 9 }
const tip = {
  contentStyle: {
    borderRadius: 12,
    border: '1px solid #e0e6ec',
    fontSize: 13,
    boxShadow: '0 6px 22px #203c5312',
  },
}
const month = (s: string) =>
  new Date(s + '-01T12:00:00').toLocaleDateString(lang + '-IN', { month: 'short', year: '2-digit' })
const gradient = (id: string, tone: string) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stopColor={tone} stopOpacity=".24" />
    <stop offset="100%" stopColor={tone} stopOpacity=".01" />
  </linearGradient>
)

export function GrowthChart({ child, estimate }: { child: Child; estimate?: any }) {
  const rows = child.measurements.map((m, i) => ({
    date: m.date,
    value: m.weight_kg,
    forecast: undefined as number | undefined,
  }))
  const anchor = rows.find((r) => r.date === estimate?.as_of)
  if (anchor) anchor.forecast = anchor.value
  const data = anchor
    ? [...rows, { date: estimate.forecast_date, forecast: estimate.predicted_weight_kg }]
    : rows
  if (!rows.length) return null
  return (
    <div className="ps-plot">
      <ResponsiveContainer width="100%" height={230}>
        <ComposedChart data={data} margin={{ left: -16, right: 22, top: 17, bottom: 5 }}>
          <defs>{gradient('weightShade', teal)}</defs>
          <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="#dce6eb" />
          <XAxis {...axis} dataKey="date" minTickGap={40} tickFormatter={(s) => s.slice(5)} />
          <YAxis {...axis} domain={['auto', 'auto']} />
          <Tooltip
            {...tip}
            formatter={(value, name, entry) =>
              entry.dataKey === 'forecast' && entry.payload?.value != null ? null : [value, name]
            }
          />
          <Area
            name={tr('Weight (kg)')}
            dataKey="value"
            stroke={teal}
            strokeWidth={2.5}
            fill="url(#weightShade)"
            dot={{ r: 3, fill: teal }}
            isAnimationActive={false}
          />
          <Line
            dataKey="forecast"
            name={tr('Growth estimate')}
            stroke={purple}
            strokeDasharray="5 4"
            strokeWidth={3}
            dot={{ r: 4, fill: purple }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export function Workload({ centres, actions }: { centres: Centre[]; actions: Action[] }) {
  const [metric, setMetric] = useState('tasks')
  const rows = useMemo(() => {
    const groups = new Map<string, { name: string; tasks: number; children: number; staff: number }>()
    for (const c of centres) {
      const k = c.block || c.district
      const b = groups.get(k) || { name: tr(k), tasks: 0, children: 0, staff: 0 }
      b.tasks += c.open_actions
      b.children += c.child_count
      b.staff += c.aww_count + c.asha_count + c.anm_count
      groups.set(k, b)
    }
    return [...groups.values()]
  }, [centres])
  const label = tr(
    metric === 'tasks' ? 'Pending tasks' : metric === 'children' ? 'Children' : 'Field team',
  )
  return (
    <section className="ps-card">
      <div className="ps-row">
        <h3>{tr('Block comparison')}</h3>
        <select
          aria-label={tr('Block comparison')}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          <option value="tasks">{tr('Pending tasks')}</option>
          <option value="children">{tr('Children')}</option>
          <option value="staff">{tr('Field team')}</option>
        </select>
      </div>
      <div className="ps-plot">
        <ResponsiveContainer width="100%" height={222}>
          <BarChart data={rows} margin={{ left: -14, right: 7, top: 16, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="#e8eef1" strokeDasharray="3 5" />
            <XAxis dataKey="name" {...axis} minTickGap={3} />
            <YAxis {...axis} allowDecimals={false} />
            <Tooltip {...tip} cursor={{ fill: '#eef3f8' }} />
            <Bar
              dataKey={metric}
              name={label}
              radius={[7, 7, 2, 2]}
              maxBarSize={40}
              fill={blue}
              isAnimationActive={false}
            >
              {rows.map((r, i) => (
                <Cell key={i} fill={i % 2 ? '#769ce1' : '#466ec1'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export default function AdminOverview({
  data,
  children,
  actions,
  referrals,
  onNavigate,
}: {
  data: Overview
  children: Child[]
  actions: Action[]
  referrals: Referral[]
  onNavigate: (id: string) => void
}) {
  const [range, setRange] = useState(12)
  const kpis = [
    { label: 'Children', amount: data.child_count, icon: Baby, tab: 'children' },
    { label: 'Centres', amount: data.centre_count, icon: Building2, tab: 'twin' },
    { label: 'Pending tasks', amount: data.open_actions, icon: CalendarCheck, tab: 'actions' },
    { label: 'Open referrals', amount: data.open_referrals, icon: Route, tab: 'referrals' },
  ]
  const months = useMemo(() => {
    if (data.monthly_measurements)
      return data.monthly_measurements.map((m) => ({ ...m, period: month(m.period) }))
    const buckets = new Map<string, { n: number; sum: number }>()
    for (const c of children)
      for (const m of c.measurements) {
        const k = m.date.slice(0, 7)
        const b = buckets.get(k) || { n: 0, sum: 0 }
        b.n++
        b.sum += m.weight_kg
        buckets.set(k, b)
      }
    return [...buckets.keys()].sort().map((k) => {
      const b = buckets.get(k)!
      return { period: month(k), n: b.n, value: +(b.sum / b.n).toFixed(2) }
    })
  }, [children, data.monthly_measurements])
  const [series, setSeries] = useState('value')
  const stages = ['referred', 'acknowledged', 'follow_up', 'closed', 'cancelled']
    .map((k, i) => ({
      name: tr(k),
      value: data.referral_stages
        ? data.referral_stages[k] || 0
        : referrals.filter((r) => r.status === k).length,
      color: [teal, blue, amber, purple, '#94a3b8'][i],
    }))
    .filter((r, i) => i < 4 || r.value)
  const flags = useMemo(() => {
    const marks = [
      'Missing recent measurement',
      'Repeated weight',
      'Large weight change',
      'Duplicate date',
      'No gain across three records',
    ].map((label) => ({ label, n: 0 }))
    for (const child of children)
      for (const f of review(child).all) marks.find((x) => x.label === f.label)!.n++
    return marks.sort((a, b) => b.n - a.n)
  }, [children])
  const pending = actions
    .filter((a) => ['open', 'in_progress'].includes(a.status))
    .sort((a, b) => (a.due_at || 'z').localeCompare(b.due_at || 'z'))
  const confidence = data.dcs_history.slice().sort((a, b) => a.period.localeCompare(b.period))
  const trend =
    series === 'score' ? confidence.map((d) => ({ period: month(d.period), score: d.score })) : months
  const seriesLabel = tr(
    series === 'value' ? 'Mean weight (kg)' : series === 'score' ? 'Data confidence' : 'Measurements',
  )
  return (
    <div className="ps-overview">
      <div className="ps-row">
        <div>
          <div className="ps-kicker">
            {tr(data.district)} · {tr(data.state)}
          </div>
          <h1>{tr('District overview')}</h1>
        </div>
        <button className="ps-enter" onClick={() => onNavigate('warning')}>
          <Activity size={17} />
          {tr('Review flags')}
        </button>
      </div>
      <div className="ps-counts">
        {kpis.map((k, i) => (
          <button key={k.tab} onClick={() => onNavigate(k.tab)}>
            <i>
              <k.icon />
            </i>
            <span>{tr(k.label)}</span>
            <strong>{fmt(k.amount)}</strong>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      <div className="ps-charts">
        <section className="ps-card">
          <div className="ps-row">
            <h3>{tr('Monthly trends')}</h3>
            <div className="ps-range">
              {[6, 12].map((n) => (
                <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>
                  {n} {tr('months')}
                </button>
              ))}
            </div>
          </div>
          <div className="ps-row ps-series">
            <select
              value={series}
              aria-label={tr('Monthly trends')}
              onChange={(e) => setSeries(e.target.value)}
            >
              <option value="value">{tr('Mean weight (kg)')}</option>
              <option value="n">{tr('Measurements')}</option>
              {!!confidence.length && <option value="score">{tr('Data confidence')}</option>}
            </select>
            <small>
              {series !== 'score' ? fmt(data.child_count) + ' ' + tr('Children') : tr('Data confidence')}
            </small>
          </div>
          {trend.length ? (
            <div className="ps-plot">
              <ResponsiveContainer width="100%" height={210}>
                <AreaChart
                  data={trend.slice(-range)}
                  margin={{ left: -12, right: 19, top: 18, bottom: 7 }}
                >
                  <defs>{gradient('meanFill', teal)}</defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="#dee6eb" />
                  <XAxis dataKey="period" {...axis} minTickGap={12} />
                  <YAxis
                    {...axis}
                    width={58}
                    domain={
                      series === 'value' ? ['auto', 'auto'] : series === 'score' ? [0, 100] : [0, 'auto']
                    }
                  />
                  <Tooltip {...tip} />
                  <Area
                    type="monotone"
                    name={seriesLabel}
                    dataKey={series}
                    stroke={teal}
                    strokeWidth={2.6}
                    fill="url(#meanFill)"
                    dot={{ fill: '#fff', strokeWidth: 2, r: 3 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p>{tr('No matching records')}</p>
          )}
        </section>
        <section className="ps-card">
          <div className="ps-row">
            <h3>{tr('Referral stages')}</h3>
            <button
              className="ps-short"
              aria-label={tr('Referral & Recovery')}
              onClick={() => onNavigate('referrals')}
            >
              <ArrowUpRight />
            </button>
          </div>
          <div className="ps-ring">
            <ResponsiveContainer width="100%" height={159}>
              <PieChart>
                <Pie
                  data={stages.filter((s) => s.value)}
                  nameKey="name"
                  dataKey="value"
                  paddingAngle={2}
                  innerRadius={57}
                  outerRadius={74}
                  startAngle={90}
                  endAngle={-270}
                  cornerRadius={4}
                  isAnimationActive={false}
                >
                  {stages
                    .filter((s) => s.value)
                    .map((s) => (
                      <Cell key={s.name} fill={s.color} />
                    ))}
                </Pie>
                <Tooltip {...tip} />
              </PieChart>
            </ResponsiveContainer>
            <strong>
              {fmt(stages.reduce((n, r) => n + r.value, 0))}
              <small>{tr('Referrals')}</small>
            </strong>
          </div>
          <div className="ps-legend">
            {stages.map((s) => (
              <div key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}
                <b>{fmt(s.value)}</b>
              </div>
            ))}
          </div>
        </section>
        <Workload centres={data.centres} actions={actions} />
        <section className="ps-card">
          <div className="ps-row">
            <h3>{tr('Verification flags')}</h3>
            <button
              className="ps-short"
              aria-label={tr('Early Warning System')}
              onClick={() => onNavigate('warning')}
            >
              <ArrowUpRight />
            </button>
          </div>
          <small>
            {fmt(children.length)} {tr('records in this view')}
          </small>
          <div className="ps-bars">
            {flags.map((f, i) => (
              <div key={f.label}>
                <span>
                  {tr(f.label)}
                  <b>{fmt(f.n)}</b>
                </span>
                <div>
                  <i
                    style={{
                      width: (f.n * 100) / Math.max(children.length, 1) + '%',
                      background: [teal, blue, purple, amber, '#a65067'][i],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="ps-charts">
        <section className="ps-card">
          <div className="ps-row">
            <h3>{tr('Upcoming follow-ups')}</h3>
            <button
              className="ps-short"
              aria-label={tr('Actions & referrals')}
              onClick={() => onNavigate('actions')}
            >
              <ArrowUpRight />
            </button>
          </div>
          {!pending.length && <p>{tr('No pending tasks')}</p>}
          {pending.slice(0, 5).map((a) => (
            <button key={a.id} className="ps-next" onClick={() => onNavigate('actions')}>
              <ClipboardCheck />
              <span>
                {a.child_code}
                <small>
                  {tr(a.title)} · {tr(a.centre_name)}
                </small>
              </span>
              <small>{a.due_at?.slice(0, 10) || '—'}</small>
            </button>
          ))}
        </section>
        <section className="ps-card">
          <div className="ps-row">
            <h3>{tr('Data confidence')}</h3>
            <ShieldCheck color={teal} />
          </div>
          <h2 className="ps-score">
            {data.average_dcs ?? '—'} <small>/ 100</small>
          </h2>
          <p>
            {tr('Centres')} · {fmt(data.centres.filter((c) => c.dcs != null).length)} /{' '}
            {fmt(data.centre_count)}
          </p>
          <button className="ps-next" onClick={() => onNavigate('trust-lab')}>
            {tr('Data Trust Lab')}
            <ArrowRight />
          </button>
          <button className="ps-next" onClick={() => onNavigate('monitor')}>
            {tr('Government Monitoring')}
            <ArrowRight />
          </button>
        </section>
      </div>
    </div>
  )
}

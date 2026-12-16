import { GrowthChart } from './AdminOverview'
import { Listen, spell } from '../components/Voice'
import { useRef } from 'react'
import { Playback } from '../components/FieldScene'
import { nextStep } from '../lib/care'
import { tr } from '../lib/language'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  CircleAlert,
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BadgeCheck,
  CalendarClock,
  Check,
  ChevronDown,
  Database,
  FileSpreadsheet,
  Filter,
  Gauge,
  HeartPulse,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
  Users,
  Waypoints,
} from 'lucide-react'
import { api } from '../lib/api'
import { Button, Spinner } from '../components/Feedback'
import { useToast } from '../components/Toast'
import Empty from '../components/Empty'
import DistrictTwin from '../components/DistrictTwin'
import ActionsPremium from './ActionsPremium'
import type { Action, Centre, Child, Referral } from '../lib/types'

const pctLabel = (value: number) => {
  const rounded = Math.round(Number(value))
  return rounded >= 100 ? tr('On target') : `${rounded}%`
}

const CSV_TEMPLATES: Record<string, string> = {
  centres:
    'centre_code,centre_name,district,state,block_name,enrolled_children,aww_count,asha_count,anm_count,operational_awc,map_x,map_y\nNDB-001,Example Anganwadi Centre,Nandurbar,Maharashtra,Akrani,24,1,1,1,true,22,35\n',
  district_metrics:
    'district,district_code,period,indicator,value,unit,source,source_url\nNandurbar,MH-497,2025-02,children_measured_0_5,12500,children,Official public report,https://example.gov.in/report.pdf\n',
  measurements:
    'centre_code,pseudonymous_id,measurement_date,weight_kg,age_months,sex,height_cm,device_resolution_kg\nNDB-001,PSEUDO-001,2025-02-15,8.2,14,F,72.5,0.1\n',
}

export function DataTrust({
  centres,
  onRefresh,
  canRecalculate = true,
}: {
  centres: Centre[]
  onRefresh: () => Promise<void>
  canRecalculate?: boolean
}) {
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7)),
    [loading, setLoading] = useState(false),
    [history, setHistory] = useState<any[]>([])
  const { show } = useToast()
  async function load() {
    try {
      setHistory(await api<any[]>('/admin/dcs/history'))
    } catch (e: any) {
      show('Could not load DCS history', e.message, 'error')
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function recalc() {
    setLoading(true)
    try {
      const r = await api<any>(`/admin/dcs/recalculate?period=${period}`, { method: 'POST' })
      show('Data confidence refreshed', `${r.results.length} ${tr('centres reviewed.')}`)
      await onRefresh()
      await load()
    } catch (e: any) {
      show('Could not refresh scores', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('DATA TRUST')}</div>
          <h1>{tr('Data Trust Lab')}</h1>
          <p className="muted">{tr('Review data confidence, quality signals and monthly evidence.')}</p>
        </div>
        {canRecalculate && (
          <div className="inline-control">
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
            <Button loading={loading} onClick={recalc}>
              <RefreshCw size={15} /> {tr('Recalculate')}
            </Button>
          </div>
        )}
      </div>
      <div className="notice notice-soft">
        <ShieldCheck size={18} />
        <div>
          <strong>{tr('A supportive quality signal, not a performance penalty.')}</strong>
          <p>
            {tr(
              'Scores are provisional engineering indicators. Benchmark fit and calibrated WHO/device checks remain unavailable until verified reference data and expert approval are supplied.',
            )}
          </p>
        </div>
      </div>
      <div className="kpi-grid three">
        {[
          { label: 'Centres', value: centres.length, sub: 'In current workspace' },
          {
            label: 'Adequate',
            value: centres.filter((x) => (x.dcs ?? 0) >= 75).length,
            sub: 'DCS at or above 75',
          },
          {
            label: 'Needs review',
            value: centres.filter((x) => x.dcs !== null && x.dcs < 60).length,
            sub: 'Supportive verification',
          },
        ].map((x) => (
          <div className="kpi-card" key={tr(x.label)}>
            <span>{tr(x.label)}</span>
            <strong>{x.value}</strong>
            <small>{tr(x.sub)}</small>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('Centre quality overview')}</h3>
            <p>{tr('Latest saved period for each centre')}</p>
          </div>
          <span className="source-label">{tr('Monthly index')}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{tr('Centre')}</th>
                <th>{tr('DCS')}</th>
                <th>{tr('Plausibility')}</th>
                <th>{tr('Heaping')}</th>
                <th>{tr('Velocity')}</th>
                <th>{tr(centres[0]?.dcs_status === 'illustrative' ? 'Consistency' : 'Benchmark')}</th>
                <th>{tr('Timeliness')}</th>
                <th>{tr('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {centres.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{tr(c.name)}</strong>
                    <small>{tr(c.block)}</small>
                  </td>
                  <td>
                    {c.dcs === null ? (
                      '—'
                    ) : (
                      <>
                        <strong>{c.dcs.toFixed(0)}</strong>
                        <small>
                          {c.component_count}
                          {tr('/5 available')}
                        </small>
                      </>
                    )}
                  </td>
                  {[
                    'plausibility',
                    'digit_heaping',
                    'velocity',
                    c.dcs_status === 'illustrative' ? 'consistency' : 'benchmark_fit',
                    'timeliness',
                  ].map((k) => (
                    <td key={k}>
                      {c.components?.[k] === null || c.components?.[k] === undefined
                        ? tr('Not available')
                        : `${pctLabel(Math.round(c.components[k] * (c.dcs_status === 'illustrative' ? 1 : 100)))}`}
                    </td>
                  ))}
                  <td>
                    <span
                      className={`status-pill ${c.dcs_status === 'adequate' ? 'good' : c.dcs_status === 'watch' ? 'watch' : c.dcs_status === 'support_review' ? 'risk' : 'neutral'}`}
                    >
                      {tr(c.dcs_status === 'illustrative' ? 'Provisional' : c.dcs_status.replace(/_/g, ' '))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('Monthly DCS history')}</h3>
            <p>{tr('Historical records are shown only after monthly recalculation.')}</p>
          </div>
        </div>
        {history.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('Centre ID')}</th>
                  <th>{tr('Period')}</th>
                  <th>{tr('Score')}</th>
                  <th>{tr('Status')}</th>
                  <th>{tr('Flags')}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i}>
                    <td>{h.centre_id || tr('District')}</td>
                    <td>{h.period}</td>
                    <td>{h.score ?? '—'}</td>
                    <td>{tr(h.status === 'illustrative' || !h.status ? 'Provisional' : h.status.replace(/_/g, ' '))}</td>
                    <td>{(h.flags || []).map(tr).join(', ') || tr('None')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={tr('No monthly history yet')}
            body={tr('Choose a month and recalculate to create a saved quality snapshot.')}
          />
        )}
      </section>
    </div>
  )
}

export function ChildDirectory({ children, onReload }: { children: Child[]; onReload: () => void }) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<Child | null>(null)
  const [forecast, setForecast] = useState<any>(null),
    [forecastLoading, setForecastLoading] = useState(false)
  const { show } = useToast()
  const [page, setPage] = useState(0)
  const filtered = useMemo(
    () =>
      children.filter(
        (c) =>
          c.pseudonymous_id.toLowerCase().includes(query.toLowerCase()) ||
          tr(c.centre_name).toLowerCase().includes(query.toLowerCase()),
      ),
    [children, query],
  )
  const request = useRef(0)
  async function getForecast(ch: Child) {
    const ticket = ++request.current
    window.scrollTo(0, 0)
    setSelected(ch)
    setForecast(null)
    setForecastLoading(true)
    try {
      const f = await api<any>(`/worker/child/${ch.id}/forecast`)
      if (ticket === request.current) setForecast(f)
    } catch (e: any) {
      if (ticket === request.current) setForecast({ error: e.message })
    } finally {
      if (ticket === request.current) setForecastLoading(false)
    }
  }
  useEffect(() => {
    const target = Number(sessionStorage.getItem('ps-district-child') || 0)
    if (!target) return
    const child = children.find((entry) => entry.id === target)
    if (child) {
      sessionStorage.removeItem('ps-district-child')
      void getForecast(child)
    }
  }, [children])
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('CHILD RECORDS')}</div>
          <h1>{tr('Child health predictor')}</h1>
          <p className="muted">
            {tr(
              '30-day weight estimates use eligible generated records up to age two. Review the recorded history first.',
            )}
          </p>
        </div>
      </div>
      <form
        className="panel predict-hero"
        onSubmit={(e) => {
          e.preventDefault()
          const id = query.trim().toLowerCase()
          const hit = children.find((c) => c.pseudonymous_id.toLowerCase() === id) || (filtered.length === 1 ? filtered[0] : undefined)
          if (hit) void getForecast(hit)
          else show('Child not found', 'Check the child ID and try again.', 'info')
        }}
      >
        <div>
          <h3>{tr('Predict growth by child ID')}</h3>
          <p className="muted">{tr('Type a child ID to predict the 30-day weight. The full list is below.')}</p>
        </div>
        <div className="predict-row">
          <div className="search-box">
            <Search size={16} />
            <input
              list="child-ids"
              aria-label={tr('Child ID')}
              placeholder={tr('Enter child ID, e.g.') + ' ' + (children[0]?.pseudonymous_id || 'CH-1001')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(0)
              }}
            />
            <datalist id="child-ids">
              {children.slice(0, 200).map((c) => (
                <option key={c.id} value={c.pseudonymous_id} />
              ))}
            </datalist>
          </div>
          <Button type="submit" loading={forecastLoading}>
            <HeartPulse size={15} /> {tr('Predict')}
          </Button>
        </div>
      </form>
      {selected && (
        <section className="panel detail-panel">
          <div className="panel-head">
            <div>
              <h3>{selected.pseudonymous_id}</h3>
              <p>
                {tr(selected.centre_name)} · {selected.age_months} {tr('months')}
              </p>
            </div>
            <button className="button button-secondary" onClick={() => setSelected(null)}>
              {tr('Close')}
            </button>
          </div>
          <GrowthChart
            child={selected}
            estimate={forecast?.predicted_weight_kg ? forecast : undefined}
          />
          <details>
            <summary>{tr('Measurement history')}</summary>
            <div className="timeline-measures">
              {selected.measurements.map((m) => (
                <div className="measure-point" key={m.date}>
                  <span>{m.date}</span>
                  <strong>
                    {m.weight_kg.toFixed(2)} {tr('kg')}
                  </strong>
                </div>
              ))}
            </div>
          </details>
          <div className="forecast-box">
            {forecastLoading ? (
              <Spinner label={tr('Checking growth estimate')} />
            ) : forecast?.error ? (
              <>
                <strong>{tr('Forecast not available')}</strong>
                <p>{tr(forecast.error)}</p>
              </>
            ) : forecast ? (
              <>
                <strong>
                  {tr('30-day estimated weight:')} {forecast.predicted_weight_kg} {tr('kg')} ·{' '}
                  {forecast.forecast_date}
                </strong>
                <p>{tr('Experimental estimate · Not a clinical assessment.')}</p>
              </>
            ) : (
              <span className="muted">{tr('Select a forecast to view the available result.')}</span>
            )}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('Child profiles')}</h3>
            <p>
              {filtered.length} {tr('records in this view')}
            </p>
          </div>
          <span className="source-label">{tr('Minimum necessary data')}</span>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('Child reference')}</th>
                  <th>{tr('Centre')}</th>
                  <th>{tr('Age')}</th>
                  <th>{tr('Sex')}</th>
                  <th>{tr('Latest weight')}</th>
                  <th>{tr('Latest measurement')}</th>
                  <th>{tr('Source')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(page * 75, page * 75 + 75).map((ch) => {
                  const m = ch.measurements[ch.measurements.length - 1]
                  return (
                    <tr key={ch.id}>
                      <td>
                        <strong>{ch.pseudonymous_id}</strong>
                      </td>
                      <td>{tr(ch.centre_name)}</td>
                      <td>
                        {ch.age_months} {tr('months')}
                      </td>
                      <td>{tr(ch.sex)}</td>
                      <td>{m ? `${m.weight_kg.toFixed(2)} ${tr('kg')}` : '—'}</td>
                      <td>{m?.date || '—'}</td>
                      <td>
                        <span className="source-label">
                          {ch.provenance === 'synthetic_demo' ? tr('Generated') : tr('Imported')}
                        </span>
                      </td>
                      <td>
                        <button className="link-button" onClick={() => getForecast(ch)}>
                          {tr('Growth estimate')}
                          <ChevronDown size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={tr('No matching children')}
            body={tr('Try another search term or import an approved pseudonymous dataset.')}
          />
        )}
        {filtered.length > 75 && (
          <div className="care-line spread">
            <Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>
              {tr('Previous')}
            </Button>
            <small>
              {page + 1} / {Math.ceil(filtered.length / 75)}
            </small>
            <Button
              variant="secondary"
              disabled={(page + 1) * 75 >= filtered.length}
              onClick={() => setPage(page + 1)}
            >
              {tr('Next')}
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

export function ImportData({ onImported }: { onImported: () => Promise<void> }) {
  const [kind, setKind] = useState('centres'),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<any>(null),
    [loading, setLoading] = useState(false),
    [committing, setCommitting] = useState(false),
    [sourceUrl, setSourceUrl] = useState('')
  const { show } = useToast()
  async function doPreview() {
    if (!file) return
    setLoading(true)
    setPreview(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('kind', kind)
      const p = await api<any>('/admin/import/preview', { method: 'POST', body: fd })
      setPreview(p)
      show('File checked', `${p.valid_rows} ${tr('usable rows found.')}`)
    } catch (e: any) {
      show('Could not check file', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  async function commit() {
    if (!file || !preview?.ready) return
    setCommitting(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('kind', kind)
      fd.append('source_url', sourceUrl)
      const r = await api<any>('/admin/import/commit', { method: 'POST', body: fd })
      show('Import completed', `${r.imported} ${tr('records added or refreshed.')}`)
      setFile(null)
      setPreview(null)
      try {
        await onImported()
      } catch (e: any) {
        show(
          'Records saved',
          'The import completed, but this page could not refresh. Use Refresh to load the latest view.',
          'info',
        )
      }
    } catch (e: any) {
      show('Import failed', e.message, 'error')
    } finally {
      setCommitting(false)
    }
  }
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('DATA INTAKE')}</div>
          <h1>{tr('Import records')}</h1>
          <p className="muted">
            {tr('Bring in public district aggregates or authorised pseudonymous measurements.')}
          </p>
        </div>
        <span className="source-label">{tr('CSV · UTF 8 · 10 MB max')}</span>
      </div>
      <section className="panel import-panel">
        <div className="import-icon">
          <FileSpreadsheet size={24} />
        </div>
        <h3>{tr('Choose a dataset')}</h3>
        <p className="muted">
          {tr(
            'Direct identifiers are rejected. Please remove names, phone numbers, addresses and Aadhaar fields before selecting a file.',
          )}
        </p>
        <label className="form-label">
          {tr('Dataset type')}
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              setPreview(null)
            }}
          >
            <option value="centres">{tr('Anganwadi centre register')}</option>
            <option value="district_metrics">{tr('District level aggregate indicators')}</option>
            <option value="measurements">{tr('Pseudonymous child measurements')}</option>
          </select>
        </label>
        <label className="form-label">
          {tr('Source URL (optional but recommended)')}
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder={tr('https://official-source.gov.in/report.csv')}
          />
        </label>
        <label className="file-drop">
          <UploadCloud size={24} />
          <strong>{file ? file.name : tr('Choose a CSV file')}</strong>
          <span>
            {file ? `${(file.size / 1024).toFixed(1)} KB` : tr('Browse files from your device')}
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null)
              setPreview(null)
            }}
          />
        </label>
        <div className="button-row">
          <Button variant="secondary" disabled={!file} loading={loading} onClick={doPreview}>
            {tr('Check file')}
          </Button>
          <Button disabled={!preview?.ready} loading={committing} onClick={commit}>
            <ArrowUpFromLine size={15} /> {tr('Import records')}
          </Button>
        </div>
        {preview && (
          <div className={`preview-result ${preview.ready ? 'success' : 'warning'}`}>
            <strong>{tr(preview.ready ? 'Ready to import' : 'Please review this file')}</strong>
            <div className="preview-stats">
              <span>
                {preview.total_rows} {tr('total')}
              </span>
              <span>
                {preview.valid_rows} {tr('valid')}
              </span>
              <span>
                {preview.duplicate_rows} {tr('duplicates')}
              </span>
              <span>
                {preview.error_rows} {tr('errors')}
              </span>
            </div>
            {preview.errors?.slice(0, 5).map((x: any) => (
              <small key={x.row}>
                {tr('Row')}
                {x.row}: {tr(x.message)}
              </small>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('CSV column guide')}</h3>
            <p>
              {tr('Download the matching template, then replace the example row with verified data.')}
            </p>
          </div>
          <a
            className="button button-secondary"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATES[kind])}`}
            download={`poshansetu_${kind}_template.csv`}
          >
            {tr('Download template')}
          </a>
        </div>
        {kind === 'centres' ? (
          <code className="csv-example">
            {tr(
              'centre_code,centre_name,district,state,block_name,enrolled_children,aww_count,asha_count,anm_count,operational_awc,map_x,map_y',
            )}
          </code>
        ) : kind === 'district_metrics' ? (
          <code className="csv-example">
            {tr('district,district_code,period,indicator,value,unit,source,source_url')}
          </code>
        ) : (
          <code className="csv-example">
            {tr(
              'centre_code,pseudonymous_id,measurement_date,weight_kg,age_months,sex,height_cm,device_resolution_kg',
            )}
          </code>
        )}
        <p className="muted small">
          {tr(
            'Import centres first, then district aggregates and authorised pseudonymous measurements. map_x and map_y are optional schematic positions from 0 to 100, not geographic coordinates.',
          )}
        </p>
      </section>
    </div>
  )
}

export function ActionCentre({
  actions,
  referrals,
  onReload,
  view = 'actions',
}: {
  actions: Action[]
  referrals: Referral[]
  onReload: () => Promise<void>
  view?: 'actions' | 'referrals'
}) {
  const [busy, setBusy] = useState<number | null>(null)
  const tab = view
  const { show } = useToast()
  const [limit, setLimit] = useState(30)
  const [state, setState] = useState('open')
  const [q, setQuery] = useState('')
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase())
  const tasks = actions.filter(
    (a) =>
      match(a.child_code + ' ' + tr(a.centre_name) + ' ' + tr(a.title)) &&
      (state === 'all' ||
        (state === 'open' ? ['open', 'in_progress'].includes(a.status) : a.status === state)),
  )
  const cases = referrals.filter((r) =>
    match(r.child_code + ' ' + tr(r.centre_name) + ' ' + tr(r.facility_name)),
  )
  async function changeAction(id: number, status: string) {
    setBusy(id)
    try {
      const saved = await api<any>(`/admin/actions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          expected_status: actions.find((a) => a.id === id)?.status,
          expected_version: actions.find((a) => a.id === id)?.version,
        }),
      })
      show(saved?.queued ? 'Saved on device' : 'Action updated', tr(status))
      await onReload()
    } catch (e: any) {
      show('Could not update action', e.message, 'error')
    } finally {
      setBusy(null)
    }
  }
  if ((view as string) === 'actions')
    return <ActionsPremium actions={actions} busy={busy} onComplete={(id) => changeAction(id, 'completed')} />
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('FIELD FOLLOW UP')}</div>
          <h1>{tr(tab === 'actions' ? 'Actions' : 'Referrals')}</h1>
          <p className="muted">{tr(tab === 'actions' ? 'Review assigned work and follow-up tasks.' : 'Track referral journeys and verified outcomes.')}</p>
        </div>
      </div>
      <div className="outcome-grid two action-referral-summary">
        {tab === 'actions' ? <div><small>{tr('Assigned tasks')}</small><b>{actions.length}</b><span>{tr('Actions')}</span></div> : <div><small>{tr('Referral journeys')}</small><b>{referrals.length}</b><span>{tr('Referrals')}</span></div>}
        <div><small>{tr('Current view')}</small><b>{tr(tab === 'actions' ? 'Actions' : 'Referrals')}</b><span>{tr('Separate workspace page')}</span></div>
      </div>
      <div className="ps-row">
        <input
          type="search"
          className="ps-filter"
          aria-label={tr('Search')}
          placeholder={tr('Search')}
          value={q}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(30)
          }}
        />
        {tab === 'actions' && (
          <select
            value={state}
            aria-label={tr('Status')}
            onChange={(e) => {
              setState(e.target.value)
              setLimit(30)
            }}
          >
            <option value="open">{tr('Pending tasks')}</option>
            <option value="completed">{tr('completed')}</option>
            <option value="all">{tr('All records')}</option>
          </select>
        )}
      </div>
      {tab === 'actions' ? (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>
                {tr('Automatic Task Assignment')} · {tasks.length}
              </h3>
              <p>{tr('Update status after the activity is completed.')}</p>
            </div>
          </div>
          {tasks.length ? (
            tasks.slice(0, limit).map((a) => (
              <div className="work-row" key={a.id}>
                <span className={`severity-icon ${a.severity}`}>
                  <Activity size={17} />
                </span>
                <div className="work-copy">
                  <strong>{tr(a.title)}</strong>
                  <span>
                    {a.child_code} · {tr(a.centre_name)}
                  </span>
                  <small>{tr(a.description)}</small>
                  <small>
                    {tr('Due')}
                    {a.due_at
                      ? new Date(a.due_at).toLocaleDateString(document.documentElement.lang + '-IN')
                      : tr('not set')}{' '}
                    {tr('· Owner:')}
                    {tr(a.owner_role)}
                  </small>
                </div>
                <div className="work-actions">
                  <span className={`status-pill ${a.status === 'completed' ? 'good' : 'watch'}`}>
                    {tr(a.status)}
                  </span>
                  {['open', 'in_progress'].includes(a.status) && (
                    <Listen
                      parts={['child', ...spell(a.child_code), 'check']}
                      spoken={a.child_code + '. ' + tr(a.title) + '. ' + tr(a.description)}
                    />
                  )}
                  {['open', 'in_progress'].includes(a.status) && (
                    <Button
                      variant="secondary"
                      loading={busy === a.id}
                      onClick={() => changeAction(a.id, 'completed')}
                    >
                      <Check size={14} /> {tr('Complete')}
                    </Button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <Empty title={tr('No open actions')} body={tr('New review tasks will appear here.')} />
          )}
        </section>
      ) : (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Referral register')}</h3>
              <p>{tr('See the latest status and outstanding follow-ups.')}</p>
            </div>
          </div>
          {cases.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr('Child')}</th>
                    <th>{tr('Centre')}</th>
                    <th>{tr('Facility')}</th>
                    <th>{tr('Referred')}</th>
                    <th>{tr('Status')}</th>
                    <th>{tr('Last follow-up')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cases.slice(0, limit).map((r) => (
                    <tr key={r.id}>
                      <td>{r.child_code}</td>
                      <td>{tr(r.centre_name)}</td>
                      <td>{tr(r.facility_name)}</td>
                      <td>
                        {new Date(r.referred_on).toLocaleDateString(
                          document.documentElement.lang + '-IN',
                        )}
                      </td>
                      <td>
                        <select
                          className="small-select"
                          value={r.status}
                          onChange={async (e) => {
                            const status = e.target.value
                            let outcome = ''
                            if (status === 'closed') {
                              const entered = window.prompt(tr('Enter the verified outcome'))
                              if (!entered || entered.trim().length < 5) {
                                show(
                                  'Outcome required',
                                  'Add a short verified outcome before closing the referral.',
                                  'info',
                                )
                                return
                              }
                              outcome = entered.trim()
                            }
                            try {
                              const saved = await api<any>(`/admin/referrals/${r.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status,
                                  outcome_note: outcome,
                                  expected_status: r.status,
                                }),
                              })
                              show(saved?.queued ? 'Saved on device' : 'Referral updated', tr(status))
                              await onReload()
                            } catch (err: any) {
                              show('Could not update referral', err.message, 'error')
                            }
                          }}
                        >
                          <option
                            disabled={r.status !== 'referred' && nextStep[r.status] !== 'referred'}
                            value="referred"
                          >
                            {tr('Referred')}
                          </option>
                          <option
                            disabled={
                              r.status !== 'acknowledged' && nextStep[r.status] !== 'acknowledged'
                            }
                            value="acknowledged"
                          >
                            {tr('Acknowledged')}
                          </option>
                          <option
                            disabled={r.status !== 'follow_up' && nextStep[r.status] !== 'follow_up'}
                            value="follow_up"
                          >
                            {tr('Follow up')}
                          </option>
                          <option
                            disabled={r.status !== 'closed' && nextStep[r.status] !== 'closed'}
                            value="closed"
                          >
                            {tr('Closed')}
                          </option>
                          <option
                            disabled={['closed', 'cancelled'].includes(r.status)}
                            value="cancelled"
                          >
                            {tr('Cancelled')}
                          </option>
                        </select>
                      </td>
                      <td>
                        {r.followup_at
                          ? new Date(r.followup_at).toLocaleDateString(
                              document.documentElement.lang + '-IN',
                            )
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title={tr('No referrals')}
              body={tr('Referral records will appear here when created.')}
            />
          )}
        </section>
      )}
      {limit < (tab === 'actions' ? tasks.length : cases.length) && (
        <Button variant="secondary" onClick={() => setLimit(limit + 30)}>
          {tr('Show more')}
        </Button>
      )}
    </div>
  )
}

export function ModelReadiness() {
  const [status, setStatus] = useState<any>(null),
    [loading, setLoading] = useState(true)
  useEffect(() => {
    api<any>('/admin/model/status')
      .then(setStatus)
      .catch(() => setStatus({ available: false }))
      .finally(() => setLoading(false))
  }, [])
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('GROWTH INTELLIGENCE')}</div>
          <h1>{tr('Growth estimates')}</h1>
          <p className="muted">{tr('Review the availability of 30-day weight estimates.')}</p>
        </div>
      </div>
      {loading ? (
        <div className="panel">
          <Spinner />
        </div>
      ) : (
        <div className="panel model-card">
          <div className="model-state">
            <span className={`model-status-dot ${status?.available ? 'good' : 'pending'}`} />
            <div>
              <strong>
                {tr(
                  status?.available
                    ? 'Growth estimates available'
                    : 'Growth estimates not yet available',
                )}
              </strong>
              <p>
                {tr(
                  status?.available
                    ? 'Open an eligible generated record to view a research estimate.'
                    : 'You can continue reviewing recorded measurements and follow-ups.',
                )}
              </p>
            </div>
          </div>
          <p className="muted">
            {tr('Estimates support professional review and do not establish a diagnosis.')}
          </p>
        </div>
      )}
    </div>
  )
}

export function TwinPage({ centres }: { centres: Centre[] }) {
  const [selected, setSelected] = useState<number | null>(centres[0]?.id ?? null)
  const centre = centres.find((x) => x.id === selected)
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('DISTRICT DIGITAL TWIN')}</div>
          <h1>{tr('District operations view')}</h1>
          <p className="muted">{tr('Explore centre status and operational coverage.')}</p>
        </div>
        <span className="source-label">{tr('Schematic locations')}</span>
      </div>
      <div className="twin-layout">
        <div className="panel twin-panel">
          <DistrictTwin centres={centres} selected={selected} onSelect={setSelected} />
        </div>
        <div className="panel twin-details">
          <div className="eyebrow">{tr('SELECTED CENTRE')}</div>
          {centre ? (
            <>
              <h3>{tr(centre.name)}</h3>
              <p className="muted">
                {tr(centre.block)} · {tr(centre.district)}
              </p>
              <div className="twin-detail-grid">
                <div>
                  <small>{tr('Enrolled children')}</small>
                  <strong>{centre.enrolled_children}</strong>
                </div>
                <div>
                  <small>{tr('Open actions')}</small>
                  <strong>{centre.open_actions}</strong>
                </div>
                <div>
                  <small>{tr('AWW count')}</small>
                  <strong>{centre.aww_count}</strong>
                </div>
                <div>
                  <small>{tr('DCS')}</small>
                  <strong>{centre.dcs === null ? tr('Not set') : `${centre.dcs}/100`}</strong>
                </div>
              </div>
              <span className="source-label">
                {tr(
                  centre.provenance === 'synthetic_demo'
                    ? 'Generated records'
                    : 'Imported centre information',
                )}
              </span>
            </>
          ) : (
            <Empty title={tr('Select a centre')} body={tr('Choose a marker in the district view.')} />
          )}
        </div>
      </div>
      <div className="notice notice-soft">
        <Waypoints size={18} />
        <div>
          <strong>{tr('Geographic accuracy notice')}</strong>
          <p>
            {tr(
              'Marker positions are schematic until verified public geographic coordinates are loaded. Individual child records are never plotted on this view.',
            )}
          </p>
        </div>
      </div>
    </div>
  )
}

function NandurbarEvidence() {
  const [data, setData] = useState<any>(null),
    [loading, setLoading] = useState(false),
    [level, setLevel] = useState('base')
  const { show } = useToast()
  async function load() {
    setLoading(true)
    try {
      setData(await api<any>('/public/nandurbar'))
    } catch (e: any) {
      show('Could not open district study', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>{tr('Nandurbar district study')}</h3>
          <p>{tr('Historical public observations and assumption-based scenario comparisons')}</p>
        </div>
        <Button loading={loading} onClick={load}>
          {tr('Explore district study')}
        </Button>
      </div>
      {data && (
        <>
          <div className="notice notice-warning">{tr(data.notice)}</div>
          <div className="scenario-table">
            {data.observations
              .filter((r: any) =>
                [
                  'functional_awcs',
                  'aww_in_position',
                  'supervisors_in_position',
                  'children_weighed',
                  'moderately_underweight_MUW',
                  'severely_underweight_SUW',
                ].includes(r.metric),
              )
              .map((r: any) => (
                <div className="scenario-row" key={r.id}>
                  <div>
                    <strong>{tr(r.metric).replace(/_/g, ' ')}</strong>
                    <small>
                      {tr(r.source)} · {r.report_month}
                    </small>
                  </div>
                  <strong>
                    {Number(r.value).toLocaleString(document.documentElement.lang + '-IN')}
                  </strong>
                </div>
              ))}
          </div>
          <label className="form-label">
            {tr('Demand assumptions')}
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="low">{tr('Low')}</option>
              <option value="base">{tr('Typical')}</option>
              <option value="high">{tr('High')}</option>
            </select>
          </label>
          <div className="scenario-table">
            {data.scenarios
              .filter((r: any) => r.load_level === level)
              .map((r: any) => (
                <div className="scenario-row" key={r.scenario}>
                  <div>
                    <strong>{tr(r.scenario).replace(/_/g, ' ')}</strong>
                    <small>{tr('20 repeated runs')}</small>
                  </div>
                  <div>
                    <strong>{pctLabel(r.sla_completed_pct_median)}</strong>
                    <small>{tr('within target')}</small>
                  </div>
                  <div>
                    <strong>
                      {r.median_alert_to_first_visit_hours_median}
                      {tr('h')}
                    </strong>
                    <small>{tr('median first visit')}</small>
                  </div>
                  <div>
                    <strong>{r.pending_backlog_median}</strong>
                    <small>{tr('pending tasks')}</small>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  )
}

export function SimulationPage() {
  const [form, setForm] = useState({
    alerts_per_day: 8,
    workers: 5,
    referral_slots: 1,
    visit_duration_hours: 0.5,
    round_trip_travel_hours: 1,
    referral_processing_hours: 2,
    referral_rate: 0.12,
    urgent_share: 0.25,
    sla_hours: 72,
    horizon_days: 30,
    district: 'Nandurbar',
  })
  const [result, setResult] = useState<any>(null),
    [loading, setLoading] = useState(false),
    [demand, setDemand] = useState('Typical demand')
  const { show } = useToast()
  type NumericField =
    | 'alerts_per_day'
    | 'workers'
    | 'referral_slots'
    | 'visit_duration_hours'
    | 'round_trip_travel_hours'
    | 'referral_processing_hours'
    | 'referral_rate'
    | 'urgent_share'
    | 'sla_hours'
  const field = (name: NumericField, label: string, min: number, max: number, step: number) => (
    <label className="range-field">
      <span>
        {tr(label)}
        <b>{form[name]}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={form[name] as number}
        onChange={(e) => setForm((v) => ({ ...v, [name]: Number(e.target.value) }))}
      />
    </label>
  )
  async function run() {
    setLoading(true)
    try {
      const r = await api<any>('/admin/simulation/run', { method: 'POST', body: JSON.stringify(form) })
      setResult(r)
      show('Scenarios completed', 'Eight scenarios were compared across three demand levels.')
    } catch (e: any) {
      show('Simulation could not run', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  const selected = (result?.scenarios ?? []).filter((s: any) => s.demand_level === demand)
  const baseline = selected.find((s: any) => s.scenario === 'Baseline')
  const best = [...selected].sort((a: any,b: any) => b.first_visit_sla_pct-a.first_visit_sla_pct || a.mean_first_visit_hours-b.mean_first_visit_hours)[0]
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('WHAT IF LAB')}</div>
          <h1>{tr('Explore operational scenarios')}</h1>
          <p className="muted">
            {tr('Adjust workload and resource assumptions to compare possible service patterns.')}
          </p>
        </div>
        <span className="status-pill watch">{tr('Assumption-based scenario')}</span>
      </div>
      <NandurbarEvidence />
      <div className="simulation-layout">
        <section className="panel controls-panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Scenario assumptions')}</h3>
              <p>{tr('Change one or more operating conditions.')}</p>
            </div>
            <SlidersHorizontal size={18} />
          </div>
          {field('alerts_per_day', 'New follow-up cases per day', 1, 40, 1)}
          {field('workers', 'Available field workers', 1, 25, 1)}
          {field('referral_slots', 'Referral capacity slots', 1, 10, 1)}
          {field('visit_duration_hours', 'Visit duration (hours)', 0.25, 3, 0.25)}
          {field('round_trip_travel_hours', 'Round-trip travel (hours)', 0, 5, 0.25)}
          {field('referral_processing_hours', 'Referral processing (hours)', 0.5, 12, 0.5)}
          {field('referral_rate', 'Share requiring referral', 0, 0.5, 0.01)}
          {field('urgent_share', 'Urgent share of cases', 0, 0.8, 0.05)}
          {field('sla_hours', 'First visit target (hours)', 12, 168, 12)}
          <label className="form-label">
            {tr('Simulation horizon')}
            <select
              value={form.horizon_days}
              onChange={(e) => setForm((v) => ({ ...v, horizon_days: Number(e.target.value) }))}
            >
              <option value={14}>{tr('14 days')}</option>
              <option value={30}>{tr('30 days')}</option>
              <option value={60}>{tr('60 days')}</option>
            </select>
          </label>
          <Button loading={loading} onClick={run}>
            {tr('Run scenario comparison')}
            <Activity size={15} />
          </Button>
        </section>
        <section className="panel results-panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Scenario comparison')}</h3>
              <p>{tr('Eight scenarios · three demand levels · repeated scenario runs')}</p>
            </div>
            <span className="source-label">{tr('Scenario analysis')}</span>
          </div>
          {loading ? (
            <div className="simulation-loading">
              <Spinner label={tr('Running scenarios')} />
              <div className="skeleton kpi-skeleton" />
              <div className="skeleton kpi-skeleton" />
            </div>
          ) : result ? (
            <>
              <div className="notice notice-warning">
                <CircleAlert size={17} />
                <div>{tr(result.notice)}</div>
              </div>
              <label className="form-label">
                {tr('Demand level')}
                <select value={demand} onChange={(e) => setDemand(e.target.value)}>
                  {['Low demand', 'Typical demand', 'High demand'].map((v) => (
                    <option key={v} value={v}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
              </label>
              {baseline && best && (() => {
                const coverageDelta = Number((best.first_visit_sla_pct - baseline.first_visit_sla_pct).toFixed(1))
                const timeDelta = Number((best.mean_first_visit_hours - baseline.mean_first_visit_hours).toFixed(1))
                const recommendation = coverageDelta > 0 && timeDelta < 0
                  ? tr('This option improves target coverage while reducing average first-visit time in the selected scenario.')
                  : coverageDelta > 0
                    ? tr('This option improves target coverage, but average first-visit time should be reviewed before choosing it.')
                    : timeDelta < 0
                      ? tr('This option reduces average first-visit time without increasing target coverage.')
                      : tr('The tested options do not improve both target coverage and average first-visit time. Review the assumptions or add capacity.')
                return (
                  <section className="outcome-board decision-brief">
                    <div className="decision-brief-head">
                      <div>
                        <span className="brief-label">{tr('DECISION BRIEF')}</span>
                        <h3>{tr('Recommended operating scenario')}</h3>
                      </div>
                      <span className="recommendation-name">{tr(best.scenario)}</span>
                    </div>
                    <p className="decision-copy">{recommendation}</p>
                    <div className="outcome-grid">
                      <div><small>{tr('Baseline visits within target')}</small><b>{pctLabel(baseline.first_visit_sla_pct)}</b></div>
                      <div><small>{tr('Recommended visits within target')}</small><b>{pctLabel(best.first_visit_sla_pct)}</b></div>
                      <div><small>{tr('Coverage change (percentage points)')}</small><b className={coverageDelta >= 0 ? 'positive-value' : 'negative-value'}>{coverageDelta > 0 ? '+' : ''}{coverageDelta.toFixed(1)}</b></div>
                      <div><small>{tr('Mean first-visit time change')}</small><b className={timeDelta <= 0 ? 'positive-value' : 'negative-value'}>{timeDelta > 0 ? '+' : ''}{timeDelta.toFixed(1)} {tr('h')}</b></div>
                    </div>
                    <div className="decision-footnote">{tr('Compared under the selected demand level using the same repeat-run seed set. Validate inputs with district operating records before adopting a staffing or referral plan.')}</div>
                  </section>
                )
              })()}
              {result.playback && (
                <Playback trace={result.playback.find((t: any) => t.level === demand)} />
              )}
              <div className="ps-bars ps-scenarios">
                <h3>{tr('Visits within target')}</h3>
                {result.scenarios
                  .filter((s: any) => s.demand_level === demand)
                  .map((s: any, i: number) => (
                    <div key={s.scenario}>
                      <span>
                        {tr(s.scenario)}
                        <b>{pctLabel(s.first_visit_sla_pct)}</b>
                      </span>
                      <div>
                        <i
                          style={{
                            width: s.first_visit_sla_pct + '%',
                            background: i === 0 ? '#5078ce' : '#088678',
                          }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
              <div className="scenario-table">
                {result.scenarios
                  .filter((s: any) => s.demand_level === demand)
                  .map((s: any, i: number) => (
                    <div
                      className={`scenario-row ${i === 0 ? 'baseline' : ''}`}
                      key={`${s.demand_level}-${s.scenario}`}
                    >
                      <div>
                        <strong>{tr(s.scenario)}</strong>
                        <small>
                          {s.cases} {tr('cases ·')}
                          {s.runs} {tr('runs')}
                        </small>
                      </div>
                      <div>
                        <strong>{pctLabel(s.first_visit_sla_pct)}</strong>
                        <small>{tr('within target')}</small>
                      </div>
                      <div>
                        <strong>
                          {s.mean_first_visit_hours}
                          {tr('h')}
                        </strong>
                        <small>{tr('mean first visit')}</small>
                      </div>
                      <div>
                        <strong>{pctLabel(s.worker_utilisation_estimate_pct)}</strong>
                        <small>{tr('worker use est.')}</small>
                      </div>
                    </div>
                  ))}
              </div>
              <div className="small muted">
                {tr(
                  'Scenario order uses the same seed set for a fair comparison. Change assumptions and rerun to explore sensitivity.',
                )}
              </div>
            </>
          ) : (
            <Empty
              title={tr('No scenario run yet')}
              body={tr(
                'Choose your assumptions and run the comparison to see the baseline and alternative operating scenarios.',
              )}
            />
          )}
        </section>
      </div>
    </div>
  )
}

export function UserAccess({ centres }: { centres: Centre[] }) {
  const [users, setUsers] = useState<any[]>([]),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [form, setForm] = useState({
      full_name: '',
      email: '',
      password: '',
      role: 'worker',
      centre_id: '',
      scope_district: '',
      scope_block: '',
    })
  const { show } = useToast()
  const districts = Array.from(new Set(centres.map((c) => c.district))).sort()
  const blocks = Array.from(
    new Set(
      centres
        .filter((c) => !form.scope_district || c.district === form.scope_district)
        .map((c) => c.block),
    ),
  ).sort()
  async function load() {
    setLoading(true)
    try {
      setUsers(await api<any[]>('/admin/users'))
    } catch (e: any) {
      show('Could not load accounts', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function create(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await api('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          centre_id: form.centre_id ? Number(form.centre_id) : null,
          scope_district: form.scope_district || null,
          scope_block: form.scope_block || null,
        }),
      })
      show('Account created', 'The team member can now sign in.')
      setForm({
        full_name: '',
        email: '',
        password: '',
        role: 'worker',
        centre_id: '',
        scope_district: '',
        scope_block: '',
      })
      await load()
    } catch (e: any) {
      show('Could not create account', e.message, 'error')
    } finally {
      setSaving(false)
    }
  }
  const roleLabel = (role: string) =>
    (
      ({
        admin: 'District Administrator',
        supervisor: 'Supervisor',
        cdpo: 'CDPO',
        district_officer: 'District Officer',
        worker: 'Anganwadi Worker',
        asha: 'ASHA',
        anm: 'ANM',
      }) as Record<string, string>
    )[role] || role
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('TEAM ACCESS')}</div>
          <h1>{tr('People & access')}</h1>
          <p className="muted">{tr('Create accounts and assign each person to the right workspace.')}</p>
        </div>
        <span className="source-label">{tr('Administrator managed')}</span>
      </div>
      <div className="content-grid access-grid">
        <section className="panel">
          <h3>{tr('Create an account')}</h3>
          <p className="muted small">
            {tr(
              'Use a unique email and a strong password. Worker accounts need a centre. CDPO accounts are limited to one district and block.',
            )}
          </p>
          <form className="access-form" onSubmit={create}>
            <label>
              {tr('Full name')}
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm((v) => ({ ...v, full_name: e.target.value }))}
                placeholder={tr('Team member name')}
              />
            </label>
            <label>
              {tr('Email address')}
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((v) => ({ ...v, email: e.target.value }))}
                placeholder={tr('name@example.org')}
              />
            </label>
            <label>
              {tr('Temporary password')}
              <input
                type="password"
                minLength={12}
                required
                value={form.password}
                onChange={(e) => setForm((v) => ({ ...v, password: e.target.value }))}
                placeholder={tr('At least 12 characters')}
              />
            </label>
            <label>
              {tr('Role')}
              <select
                value={form.role}
                onChange={(e) =>
                  setForm((v) => ({
                    ...v,
                    role: e.target.value,
                    centre_id: '',
                    scope_district: '',
                    scope_block: '',
                  }))
                }
              >
                <option value="asha">{tr('ASHA')}</option>
                <option value="anm">{tr('ANM')}</option>
                <option value="worker">{tr('Anganwadi Worker')}</option>
                <option value="supervisor">{tr('Supervisor')}</option>
                <option value="cdpo">{tr('CDPO')}</option>
                <option value="district_officer">{tr('District Officer')}</option>
                <option value="admin">{tr('District Administrator')}</option>
              </select>
            </label>
            {['worker', 'asha', 'anm'].includes(form.role) && (
              <label>
                {tr('Assigned centre')}
                <select
                  required
                  value={form.centre_id}
                  onChange={(e) => setForm((v) => ({ ...v, centre_id: e.target.value }))}
                >
                  <option value="">{tr('Choose a centre')}</option>
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {tr(c.name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {['cdpo', 'district_officer'].includes(form.role) && (
              <label>
                {tr('Assigned district')}
                <select
                  required
                  value={form.scope_district}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, scope_district: e.target.value, scope_block: '' }))
                  }
                >
                  <option value="">{tr('Choose a district')}</option>
                  {districts.map((d) => (
                    <option key={d} value={d}>
                      {tr(d)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {form.role === 'cdpo' && (
              <label>
                {tr('Assigned block')}
                <select
                  required
                  value={form.scope_block}
                  onChange={(e) => setForm((v) => ({ ...v, scope_block: e.target.value }))}
                >
                  <option value="">{tr('Choose a block')}</option>
                  {blocks.map((b) => (
                    <option key={b} value={b}>
                      {tr(b)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button
              type="submit"
              loading={saving}
              disabled={['worker', 'asha', 'anm'].includes(form.role) && !centres.length}
            >
              {tr('Create account')}
            </Button>
            {!centres.length && (
              <p className="muted small">
                {tr('Import the centre register before creating Anganwadi Worker accounts.')}
              </p>
            )}
          </form>
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>{tr('Registered accounts')}</h3>
              <p>{tr('Role, area and account status')}</p>
            </div>
            <Button variant="secondary" loading={loading} onClick={load}>
              <RefreshCw size={14} /> {tr('Refresh')}
            </Button>
          </div>
          {loading ? (
            <Spinner />
          ) : users.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr('Name')}</th>
                    <th>{tr('Role')}</th>
                    <th>{tr('Email')}</th>
                    <th>{tr('Assigned area')}</th>
                    <th>{tr('Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{tr(u.full_name)}</strong>
                      </td>
                      <td>{tr(roleLabel(u.role))}</td>
                      <td>{u.email?.endsWith('@poshansetu.demo') ? tr('Local account') : u.email}</td>
                      <td>
                        {['worker', 'asha', 'anm'].includes(u.role)
                          ? tr(centres.find((c) => c.id === u.centre_id)?.name || tr('Centre not found'))
                          : u.scope_block
                            ? `${tr(u.scope_block)}, ${tr(u.scope_district)}`
                            : tr(u.scope_district) || tr('District wide')}
                      </td>
                      <td>
                        <span className={`status-pill ${u.is_active ? 'good' : 'risk'}`}>
                          {tr(u.is_active ? 'Active' : 'Inactive')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title={tr('No accounts')} body={tr('Create the first team account above.')} />
          )}
        </section>
      </div>
    </div>
  )
}
export function DistrictData() {
  const [rows, setRows] = useState<any[]>([]),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState('')
  const { show } = useToast()
  async function load() {
    setLoading(true)
    try {
      setRows(await api<any[]>('/admin/metrics'))
    } catch (e: any) {
      show('Could not load district data', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  const filtered = rows.filter((r) =>
    `${tr(r.district)} ${tr(r.indicator)} ${r.source} ${r.period}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  )
  return (
    <div className="page-stack">
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{tr('PUBLIC AGGREGATE DATA')}</div>
          <h1>{tr('District data library')}</h1>
          <p className="muted">
            {tr('Review imported district indicators with their source and reporting period.')}
          </p>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            placeholder={tr('Search district or indicator')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>{tr('Imported indicators')}</h3>
            <p>
              {filtered.length} {tr('records shown · source provenance retained')}
            </p>
          </div>
          <Button variant="secondary" loading={loading} onClick={load}>
            <RefreshCw size={14} /> {tr('Refresh')}
          </Button>
        </div>
        {loading ? (
          <Spinner />
        ) : filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('District')}</th>
                  <th>{tr('Code')}</th>
                  <th>{tr('Period')}</th>
                  <th>{tr('Indicator')}</th>
                  <th>{tr('Value')}</th>
                  <th>{tr('Source')}</th>
                  <th>{tr('Provenance')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => (
                  <tr key={`${r.district_code}-${r.period}-${tr(r.indicator)}-${i}`}>
                    <td>
                      <strong>{tr(r.district)}</strong>
                    </td>
                    <td>{r.district_code}</td>
                    <td>{r.period}</td>
                    <td>{tr(r.indicator)}</td>
                    <td>
                      {r.value.toLocaleString()} {tr(r.unit)}
                    </td>
                    <td>
                      {r.source_url ? (
                        <a className="table-source" href={r.source_url} target="_blank" rel="noreferrer">
                          {tr(r.source)} ↗
                        </a>
                      ) : (
                        tr(r.source)
                      )}
                    </td>
                    <td>
                      <span className="source-label">{tr(r.provenance)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={tr('No district indicators imported')}
            body={tr(
              'Use Data imports to add a public monthly district CSV. The import preview will check its columns and values.',
            )}
          />
        )}
      </section>
    </div>
  )
}

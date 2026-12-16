import Reports, { Place } from './Reports'
import {
  Guide,
  Listen,
  Briefing,
  Dictate,
  spokenNumber,
  silence,
  spell,
  sayDate,
} from '../components/Voice'
import { isoDay, nextStep, type Register } from '../lib/care'
import { tr } from '../lib/language'
import { FormEvent, useEffect, useState } from 'react'
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  HeartHandshake,
  Plus,
  Ruler,
  Users,
} from 'lucide-react'
import { api } from '../lib/api'
import { useToast } from '../components/Toast'
import { Button } from '../components/Feedback'
import Empty from '../components/Empty'
import type { Action, Child, Referral } from '../lib/types'

export type WorkerData = {
  centre: { id: number; code: string; name: string; district: string; block: string; provenance: string }
  children: Child[]
  actions: Action[]
  referrals: Referral[]
  pending_count: number
}
export default function WorkerWorkspace({
  onReload,
  centreId,
  openCare,
  page,
  readOnly = false,
  go,
}: {
  openCare: () => void
  page: string
  readOnly?: boolean
  go: (page: string) => void
  onReload?: () => void
  centreId?: string
}) {
  const [focus, setFocus] = useState(() => Number(sessionStorage.getItem('ps-report')))
  useEffect(() => {
    sessionStorage.removeItem('ps-report')
  }, [])
  const [data, setData] = useState<WorkerData | null>(null),
    [loading, setLoading] = useState(true),
    [selected, setSelected] = useState<Child | null>(null),
    [showForm, setShowForm] = useState(false),
    [saving, setSaving] = useState(false),
    [dateValue, setDateValue] = useState(isoDay()),
    [weight, setWeight] = useState(''),
    [height, setHeight] = useState(''),
    [showReferral, setShowReferral] = useState(false),
    [referralChild, setReferralChild] = useState(''),
    [facility, setFacility] = useState(''),
    [reason, setReason] = useState('')
  const { show } = useToast()
  const [estimate, setEstimate] = useState<any>(null),
    [estimating, setEstimating] = useState(false)
  async function reviewEstimate(ch: Child) {
    setEstimating(true)
    setEstimate(null)
    try {
      setEstimate(await api(`/worker/child/${ch.id}/forecast`))
    } catch (e: any) {
      show('Estimate unavailable', e.message, 'info')
    } finally {
      setEstimating(false)
    }
  }
  async function load() {
    if (!data) setLoading(true)
    try {
      setData(
        await api<WorkerData>(
          readOnly
            ? '/worker/reports'
            : '/worker/overview' + (centreId ? '?centre_id=' + encodeURIComponent(centreId) : ''),
        ),
      )
    } catch (e: any) {
      show('Could not load your centre', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  const [maternal, setMaternal] = useState<Register>()
  useEffect(() => {
    const update = () => void load()
    update()
    window.addEventListener('recordschange', update)
    return () => window.removeEventListener('recordschange', update)
  }, [])
  useEffect(() => {
    if (data)
      api<Register>('/care?centre_id=' + data.centre.id)
        .then(setMaternal)
        .catch(() => {})
  }, [data])
  const careTasks = maternal?.records.filter((p) => p.assigned_to === 'worker') || []

  async function saveMeasurement(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    setSaving(true)
    try {
      const saved = await api<any>(`/worker/children/${selected.id}/measurements`, {
        method: 'POST',
        body: JSON.stringify({
          measurement_date: dateValue,
          weight_kg: Number(weight),
          height_cm: height ? Number(height) : null,
          device_resolution_kg: 0.1,
        }),
      })
      saved?.queued
        ? show('Saved on device')
        : show('Measurement saved', 'Any follow-up flag will be reviewed by the responsible team.')
      setFocus(selected.id)
      setEstimate(null)
      setShowForm(false)
      setWeight('')
      setHeight('')
      await load()
      onReload?.()
    } catch (e: any) {
      show('Could not save measurement', e.message, 'error')
    } finally {
      setSaving(false)
    }
  }
  async function createReferral(e: FormEvent) {
    e.preventDefault()
    if (!referralChild) return
    setSaving(true)
    try {
      const saved = await api<any>('/worker/referrals', {
        method: 'POST',
        body: JSON.stringify({ child_id: Number(referralChild), facility_name: facility, reason }),
      })
      saved?.queued
        ? show('Saved on device')
        : show('Referral recorded', 'The case is now in your follow-up list.')
      setShowReferral(false)
      setFacility('')
      setReason('')
      setReferralChild('')
      await load()
    } catch (e: any) {
      show('Could not create referral', e.message, 'error')
    } finally {
      setSaving(false)
    }
  }
  async function updateAction(a: Action, status: string) {
    try {
      const saved = await api<any>(`/worker/actions/${a.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, expected_status: a.status, expected_version: a.version }),
      })
      saved?.queued ? show('Saved on device') : show('Task updated', tr(status))
      await load()
    } catch (e: any) {
      show('Could not update task', e.message, 'error')
    }
  }
  async function referralStatus(r: Referral, status: string) {
    let outcome = ''
    if (status === 'closed') {
      const entered = window.prompt(tr('Enter the verified outcome'))
      if (!entered || entered.trim().length < 5) {
        show('Outcome required', 'Add a short verified outcome before closing the referral.', 'info')
        return
      }
      outcome = entered.trim()
    }
    try {
      const saved = await api<any>(`/worker/referrals/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, outcome_note: outcome, expected_status: r.status }),
      })
      saved?.queued ? show('Saved on device') : show('Referral updated', tr(status))
      await load()
    } catch (e: any) {
      show('Could not update referral', e.message, 'error')
    }
  }
  if (loading)
    return (
      <div className="page-stack">
        <div className="skeleton kpi-skeleton" />
        <div className="skeleton kpi-skeleton" />
        <div className="skeleton kpi-skeleton" />
      </div>
    )
  if (!data)
    return (
      <Empty
        title={tr('Centre information unavailable')}
        body={tr('Your account may not be assigned to an active centre.')}
      />
    )
  return (
    <div className="page-stack">
      {page === 'daily' && (
        <>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">
                {tr('ANGANWADI WORKSPACE ·')} {data.centre.code}
              </div>
              <h1>{tr('Your daily view')}</h1>
            </div>
          </div>
          <Place centre={data.centre} />
          <Briefing
            tasks={data.actions.length + careTasks.length}
            refs={data.referrals.length}
            due={
              data.actions.filter((a) => a.due_at && a.due_at.slice(0, 10) <= isoDay()).length +
              careTasks.filter((c) => c.due && c.due <= isoDay()).length
            }
          />
          {careTasks.length > 0 && (
            <section className="panel">
              <div className="care-line spread">
                <h3>{tr('Maternal care')}</h3>
                <Button variant="secondary" onClick={openCare}>
                  {tr('Record service')}
                </Button>
              </div>
              {careTasks.map((p) => (
                <div key={p.id} className="care-line spread queue-row">
                  <span>
                    <strong>{p.code}</strong> · {tr('Next follow-up')} · {p.due}
                  </span>
                  <Listen
                    label="Task instructions"
                    parts={[
                      'mat',
                      ...spell(p.code),
                      'food',
                      ...(p.due ? ['next' as const, ...sayDate(p.due)] : []),
                    ]}
                  />
                </div>
              ))}
            </section>
          )}
          <div className="care-line">
            <Button onClick={() => go('actions')}>
              <ClipboardList size={17} />
              {tr('Actions')} · {data.actions.length}
            </Button>
            <Button variant="secondary" onClick={() => go('referrals')}>
              <HeartHandshake size={17} />
              {tr('Referrals')} · {data.referrals.length}
            </Button>
            <Button variant="secondary" onClick={() => go('reports')}>
              <Ruler size={17} />
              {tr('Child reports')} · {data.children.length}
            </Button>
          </div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>{tr("Today's follow-ups")}</h3>
                <p>{tr('Work that has been assigned to your centre')}</p>
              </div>
              <CalendarCheck size={18} />
            </div>
            <div className="care-line spread">
              <strong>{data.actions.filter((a) => a.status !== 'completed' && a.status !== 'closed').length} {tr('open actions')}</strong>
              <Button variant="secondary" onClick={() => go('actions')}>{tr('View actions')}</Button>
            </div>
            {!data.actions.length && <Empty title={tr('No pending tasks')} body={tr('Any new follow-up assigned to your centre will appear here.')} />}
          </section>
        </>
      )}
      {page === 'actions' && (
        <>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">{tr('FIELD FOLLOW UP')}</div>
              <h1>{tr('Actions')}</h1>
              <p className="muted">{tr('Work that has been assigned to your centre')}</p>
            </div>
          </div>
          <section className="panel">
            <div className="panel-head">
              <div><h3>{tr('Automatic Task Assignment')} · {data.actions.length}</h3><p>{tr('Update status after the activity is completed.')}</p></div>
              <ClipboardList size={18} />
            </div>
            {data.actions.length ? data.actions.map((a) => (
              <div className="work-row" key={a.id}>
                <span className={`severity-icon ${a.severity}`}><ClipboardList size={17} /></span>
                <div className="work-copy">
                  <strong>{tr(a.title)}</strong>
                  <span>{a.child_code} {tr('· Due')} {a.due_at ? new Date(a.due_at).toLocaleDateString(document.documentElement.lang + '-IN') : tr('not set')}</span>
                  <small>{tr(a.description)}</small>
                </div>
                <div className="work-actions">
                  <span className={`status-pill ${a.status === 'completed' ? 'good' : 'watch'}`}>{tr(a.status)}</span>
                  {a.status !== 'completed' && <>
                    <Listen parts={['child', ...spell(a.child_code), 'check']} spoken={a.child_code + '. ' + tr(a.title) + '. ' + tr(a.description)} />
                    <button className="listen" onClick={() => { sessionStorage.setItem('ps-report', String(a.child_id)); go('reports') }}>{tr('Child report')}</button>
                    {!readOnly && <Button variant="secondary" onClick={() => updateAction(a, 'completed')}><CheckCircle2 size={14} /> {tr('Complete')}</Button>}
                  </>}
                </div>
              </div>
            )) : <Empty title={tr('No pending tasks')} body={tr('Any new follow-up assigned to your centre will appear here.')} />}
          </section>
        </>
      )}
      {page === 'reports' && (
        <Reports
          data={data}
          initialId={focus}
          maternal={maternal}
          readOnly={readOnly}
          measure={(c) => {
            silence()
            setFocus(c.id)
            setSelected(c)
            setDateValue(isoDay())
            setWeight('')
            setHeight('')
            setShowForm(true)
          }}
          refer={(c) => {
            silence()
            setFocus(c.id)
            setReferralChild(String(c.id))
            setShowReferral(true)
          }}
          estimate={estimate}
          estimating={estimating}
          predict={reviewEstimate}
        />
      )}
      {page === 'referrals' && (
        <>
          <div className="care-line spread">
            <h1>{tr('Referrals')}</h1>
            <Button
              disabled={!data.children.length}
              onClick={() => {
                setReferralChild('')
                setShowReferral(true)
              }}
            >
              <Plus size={15} />
              {tr('New referral')}
            </Button>
          </div>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>{tr('Referral follow-up')}</h3>
                <p>{tr('Keep each referral status up to date.')}</p>
              </div>
              <HeartHandshake size={18} />
            </div>
            {data.referrals.length ? (
              data.referrals.map((r) => (
                <div className="work-row" key={r.id}>
                  <span className="severity-icon watch">
                    <HeartHandshake size={17} />
                  </span>
                  <div className="work-copy">
                    <strong>
                      {r.child_code} · {tr(r.facility_name)}
                    </strong>
                    <span>{tr(r.reason)}</span>
                    <small>
                      {tr('Referred')}{' '}
                      {new Date(r.referred_on).toLocaleDateString(document.documentElement.lang + '-IN')}
                    </small>
                  </div>
                  <div className="work-actions">
                    <span className="status-pill watch">{tr(r.status.replace('_', ' '))}</span>
                    <Listen parts={[r.status as 'referred' | 'acknowledged' | 'follow_up']} />
                    <button
                      className="listen"
                      onClick={() => {
                        sessionStorage.setItem('ps-report', String(r.child_id))
                        go('reports')
                      }}
                    >
                      {tr('Child report')}
                    </button>
                    <select
                      disabled={r.id < 0}
                      className="small-select"
                      value={r.status}
                      onChange={(e) => referralStatus(r, e.target.value)}
                    >
                      <option
                        disabled={r.status !== 'referred' && nextStep[r.status] !== 'referred'}
                        value="referred"
                      >
                        {tr('Referred')}{' '}
                      </option>
                      <option
                        disabled={r.status !== 'acknowledged' && nextStep[r.status] !== 'acknowledged'}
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
                    </select>
                  </div>
                </div>
              ))
            ) : (
              <Empty
                title={tr('No open referrals')}
                body={tr('New referral journeys will appear here.')}
              />
            )}
          </section>
        </>
      )}
      {showForm && selected && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={saveMeasurement}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{tr('NEW MEASUREMENT')}</div>
                <h3>{selected.pseudonymous_id}</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setShowForm(false)}>
                ×
              </button>
            </div>
            <p className="muted">
              {tr('Record the measurement as observed. Do not estimate or fill missing values.')}
            </p>
            <Guide />
            <label>
              {tr('Date measured')}
              <input
                type="date"
                max={isoDay()}
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                required
              />
            </label>
            <label>
              {tr('Weight (kg)')}
              <input
                type="number"
                min="0.3"
                max="40"
                step="0.01"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                required
                placeholder={tr('e.g. 8.25')}
              />
            </label>
            <Dictate
              label="Speak weight"
              receive={(s) => {
                const v = spokenNumber(s)
                if (v) {
                  setWeight(v)
                  show('Check the value before saving', v, 'info')
                } else show('Try speaking again', 'You can also type.', 'info')
              }}
            />
            <label>
              {tr('Length / height (cm), if measured')}
              <input
                type="number"
                min="30.1"
                max="140"
                step="0.1"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder={tr('Optional')}
              />
            </label>
            <Dictate
              label="Speak height"
              receive={(s) => {
                const v = spokenNumber(s)
                if (v) {
                  setHeight(v)
                  show('Check the value before saving', v, 'info')
                } else show('Try speaking again', 'You can also type.', 'info')
              }}
            />
            <div className="button-row">
              <Button variant="secondary" onClick={() => setShowForm(false)}>
                {tr('Cancel')}
              </Button>
              <Button type="submit" loading={saving}>
                {tr('Save measurement')}
              </Button>
            </div>
          </form>
        </div>
      )}
      {showReferral && (
        <div className="modal-backdrop" onClick={() => setShowReferral(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={createReferral}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{tr('NEW REFERRAL')}</div>
                <h3>{tr('Record referral')}</h3>
              </div>
              <button type="button" className="icon-button" onClick={() => setShowReferral(false)}>
                ×
              </button>
            </div>
            <label>
              {tr('Child')}
              <select required value={referralChild} onChange={(e) => setReferralChild(e.target.value)}>
                <option value="">{tr('Choose child')}</option>
                {data.children.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.pseudonymous_id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr('Health facility')}
              <input
                required
                value={facility}
                onChange={(e) => setFacility(e.target.value)}
                placeholder={tr('Facility name')}
              />
            </label>
            <Dictate
              label="Speak facility"
              receive={(s) => {
                setFacility(s)
              }}
            />
            <label>
              {tr('Reason for referral')}
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={tr('Brief factual reason')}
              />
            </label>
            <Dictate
              label="Speak reason"
              receive={(s) => {
                setReason(s)
              }}
            />
            <p className="muted small">
              {tr(
                'Record the referral made by the appropriate health professional. This form does not determine clinical eligibility.',
              )}
            </p>
            <div className="button-row">
              <Button variant="secondary" onClick={() => setShowReferral(false)}>
                {tr('Cancel')}
              </Button>
              <Button type="submit" loading={saving}>
                {tr('Save referral')}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

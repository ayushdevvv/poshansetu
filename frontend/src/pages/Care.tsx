import { Dictate, spell, sayDate } from '../components/Voice'
import { newId } from '../lib/care'
import { useEffect, useState, type FormEvent } from 'react'
import {
  Plus,
  RefreshCw,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  HeartHandshake,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { tr } from '../lib/language'
import { isoDay, labels, roles, services, nextStep, type Pregnancy, type Register } from '../lib/care'
import type { Centre, User, Referral } from '../lib/types'
import { useToast } from '../components/Toast'
import { Button, PageLoading } from '../components/Feedback'
import { Briefing, Listen } from '../components/Voice'

const teams = ['asha', 'worker', 'anm']
export function Timeline({ record }: { record: Pregnancy }) {
  return (
    <div className="care-track">
      {[...record.events].reverse().map((e, i) => (
        <div className="care-event" key={i}>
          <small>
            {e.performed_on} · {tr(roles[e.role])}
          </small>
          <strong>{tr(labels[e.service])}</strong>
          {e.note && <p>{e.note}</p>}
          {e.assigned_to && (
            <small>
              <ArrowRight size={13} /> {tr(roles[e.assigned_to])} · {e.due}
            </small>
          )}
        </div>
      ))}
    </div>
  )
}
function CareForm({
  role,
  centre,
  data,
  record,
  onClose,
  done,
}: {
  role: string
  centre: number
  data: Register
  record?: Pregnancy
  onClose: () => void
  done: (id: string) => void
}) {
  const [note, setNote] = useState('')
  const available = services[role],
    [service, setService] = useState(record ? available[0] : 'registration')
  const [when, setWhen] = useState(isoDay()),
    [busy, setBusy] = useState(false)
  const { show } = useToast()
  const closing = service === 'close'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const f = new FormData(e.currentTarget)
    const val = (k: string) => String(f.get(k) || '').trim()
    if (record && val('note').length < 2) {
      show('Enter service details', '', 'info')
      return
    }
    const id = record?.id || newId()
    const common = {
      note: val('note'),
      assigned_to: closing ? null : val('assigned_to'),
      due: closing ? null : val('due'),
      child_id: record?.child_id || Number(val('child_id')) || null,
    }
    const payload = record
      ? { ...common, service, performed_on: when, revision: record.revision }
      : {
          ...common,
          id,
          code: val('code').toUpperCase(),
          centre_id: centre,
          registered_on: when,
          expected_on: val('expected_on'),
        }
    setBusy(true)
    try {
      const result = await api<any>(record ? '/care/' + id + '/events' : '/care', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      show(result?.queued ? 'Saved on device' : 'Care record saved')
      done(id)
    } catch (e: any) {
      show('Could not save', e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="modal-backdrop">
      <form onSubmit={submit} className="modal-card care-form" role="dialog">
        <div className="modal-head">
          <div>
            <small>{tr(roles[role])}</small>
            <h2>{record ? record.code : tr('Register pregnancy')}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {record ? (
          <label>
            {tr('Service')}
            <select value={service} onChange={(e) => setService(e.target.value)}>
              {available.map((s) => (
                <option key={s} value={s}>
                  {tr(labels[s])}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            {tr('Pregnancy reference')}
            <input
              name="code"
              placeholder="MAT-024"
              required
              pattern="[A-Za-z0-9_\-]{2,40}"
              maxLength={40}
            />
          </label>
        )}
        <div className="care-fields">
          <label>
            {tr(record ? 'Service date' : 'Registration date')}
            <input
              type="date"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              required
              min={record?.registered_on}
              max={isoDay()}
            />
          </label>
          {!record && (
            <label>
              {tr('Expected delivery')}
              <input type="date" name="expected_on" required min={when} />
            </label>
          )}
          {!record?.child_id && (
            <label>
              {tr('Link child')}
              <select name="child_id">
                <option value="">{tr('Optional')}</option>
                {data.children.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.pseudonymous_id}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          {tr(
            service === 'immunisation'
              ? 'Vaccine and dose recorded'
              : closing
                ? 'Verified outcome'
                : 'Service details',
          )}
          <textarea
            required={!!record}
            name="note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            minLength={record ? 2 : 0}
            maxLength={500}
            placeholder={tr('Use references only. Omit names and contact details.')}
          />
        </label>
        <Dictate
          label="Speak notes"
          receive={(s) => setNote((n) => (n + ' ' + s).trim().slice(0, 500))}
        />
        {!closing && (
          <div className="care-fields">
            <label>
              {tr('Next team')}
              <select name="assigned_to" defaultValue={role === 'asha' ? 'anm' : 'asha'}>
                {teams.map((t) => (
                  <option key={t} value={t}>
                    {tr(roles[t])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tr('Follow-up date')}
              <input name="due" required type="date" min={when} />
            </label>
          </div>
        )}
        <div className="care-line">
          <Button variant="secondary" onClick={onClose}>
            {tr('Cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {tr(closing ? 'Close pregnancy record' : record ? 'Save service' : 'Register pregnancy')}
          </Button>
        </div>
      </form>
    </div>
  )
}
export default function Care({
  user,
  centres,
  daily = false,
  startCentre,
  openChild,
  referralsOnly = false,
  fixedCentre = false,
}: {
  user: User
  centres: Centre[]
  daily?: boolean
  startCentre?: string
  openChild?: (id: number) => void
  referralsOnly?: boolean
  fixedCentre?: boolean
}) {
  const role = user.role
  const [centre, setCentre] = useState(Number(startCentre) || user.centre_id || centres[0]?.id || 0)
  const [data, setData] = useState<Register>(),
    [error, setError] = useState(''),
    [selected, select] = useState(''),
    [form, setForm] = useState<'new' | Pregnancy>(),
    [filter, setFilter] = useState(daily ? 'mine' : 'all'),
    [query, setQuery] = useState(''),
    [version, setVersion] = useState(0),
    [working, setWorking] = useState(false)
  const { show } = useToast()
  const reload = () => setVersion((v) => v + 1)
  useEffect(() => {
    if (!centre) return
    let alive = true
    setError('')
    api<Register>('/care?centre_id=' + centre)
      .then((d) => {
        if (alive) setData(d)
      })
      .catch((e) => {
        if (alive) setError(e.message)
      })
    window.addEventListener('recordschange', reload)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine && !form) reload()
    }, 60000)
    return () => {
      alive = false
      clearInterval(timer)
      window.removeEventListener('recordschange', reload)
    }
  }, [centre, version, form])
  if (!centre) return <div className="panel">{tr('No centres yet')}</div>
  if (error)
    return (
      <div className="panel">
        {tr(error)} <Button onClick={reload}>{tr('Try again')}</Button>
      </div>
    )
  if (!data) return <PageLoading label={tr('Loading')} />
  const rows = data.records,
    mine = rows.filter((p) => p.assigned_to === role)
  const due = (p: Pregnancy) => !!p.due && p.due <= isoDay()
  const visible = rows
    .filter((p) =>
      filter === 'mine'
        ? p.assigned_to === role
        : filter === 'due'
          ? due(p)
          : filter === 'closed'
            ? !p.assigned_to
            : true,
    )
    .filter((p) => p.code.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
  const item = visible.find((p) => p.id === selected) || visible[0]
  const linked = data.children.find((c) => c.id === item?.child_id)
  const canAct = item?.assigned_to && (role === 'admin' || item.assigned_to === role)
  const referrals = data.referrals.filter((r) =>
    role === 'asha'
      ? r.status === 'acknowledged'
      : role === 'anm'
        ? ['referred', 'follow_up'].includes(r.status)
        : false,
  )
  async function advance(r: Referral) {
    const status = nextStep[r.status]
    const outcome_note = status === 'closed' ? prompt(tr('Enter the verified outcome'))?.trim() : ''
    if (status === 'closed' && (!outcome_note || outcome_note.length < 5)) {
      show('Outcome required', 'Add a short verified outcome before closing the referral.', 'info')
      return
    }
    setWorking(true)
    try {
      const result = await api<any>('/worker/referrals/' + r.id, {
        method: 'PATCH',
        body: JSON.stringify({ status, outcome_note, expected_status: r.status }),
      })
      show(result?.queued ? 'Saved on device' : 'Referral updated')
      reload()
    } catch (e: any) {
      show('Could not update referral', e.message, 'error')
    } finally {
      setWorking(false)
    }
  }
  return (
    <div className="page-stack care-page">
      {!referralsOnly && (
        <>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">
                {tr(data.centre)} · {tr(roles[role])}
              </div>
              <h1>
                {tr(
                  daily ? (role === 'asha' ? 'ASHA home visits' : 'ANM service desk') : 'Maternal care',
                )}
              </h1>
              <p className="muted">
                {tr(
                  role === 'asha'
                    ? 'Record home visits and coordinate follow-ups.'
                    : role === 'anm'
                      ? 'Review pregnancies, immunisation and referral outcomes.'
                      : 'Coordinate care across the centre team.',
                )}
              </p>
            </div>
            <div className="care-line">
              {!user.centre_id && !fixedCentre && (
                <select
                  aria-label={tr('Choose centre')}
                  value={centre}
                  onChange={(e) => {
                    setData(undefined)
                    setCentre(+e.target.value)
                    select('')
                  }}
                >
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {tr(c.name)}
                    </option>
                  ))}
                </select>
              )}
              <button className="icon-button" aria-label={tr('Refresh')} onClick={reload}>
                <RefreshCw size={16} />
              </button>
              {services[role] && (
                <Button onClick={() => setForm('new')}>
                  <Plus size={16} />
                  {tr('Register pregnancy')}
                </Button>
              )}
            </div>
          </div>
          {daily && (
            <Briefing tasks={mine.length} refs={referrals.length} due={mine.filter(due).length} />
          )}
          {!daily && (
            <div className="care-metrics">
              {[
                ['all', 'All records', rows.length],
                ...(teams.includes(role) ? [['mine', 'My assignments', mine.length]] : []),
                ['due', 'Due by today', rows.filter(due).length],
                ['closed', 'Closed', rows.filter((p) => !p.assigned_to).length],
              ].map(([key, label, n]) => (
                <button
                  className={filter === key ? 'active' : ''}
                  key={key}
                  onClick={() => setFilter(String(key))}
                >
                  <span>{tr(String(label))}</span>
                  <strong>{n}</strong>
                </button>
              ))}
            </div>
          )}
          <div className="care-layout">
            <section className="panel care-index">
              <input
                type="search"
                aria-label={tr('Pregnancy reference')}
                placeholder={tr('Search reference')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {!visible.length && <p>{tr('No matching records')}</p>}
              {visible.map((p) => (
                <button
                  key={p.id}
                  className={item.id === p.id ? 'selected' : ''}
                  onClick={() => select(p.id)}
                >
                  <span>
                    <strong>{p.code}</strong>
                    <small>{tr(p.assigned_to ? roles[p.assigned_to] : 'Closed')}</small>
                  </span>
                  <small className={due(p) ? 'warn' : ''}>{p.pending ? tr('Pending') : p.due}</small>
                </button>
              ))}
            </section>
            <section className="panel care-detail">
              {!item ? (
                <p>{tr('Select a record to review care history.')}</p>
              ) : (
                <>
                  <div className="care-line spread">
                    <div>
                      <small>{tr('Pregnancy reference')}</small>
                      <h2>{item.code}</h2>
                    </div>
                    {canAct && (
                      <Button onClick={() => setForm(item)}>
                        <ClipboardList size={16} />
                        {tr('Record service')}
                      </Button>
                    )}
                  </div>
                  <Listen
                    label="Hear report"
                    parts={[
                      'mat',
                      ...spell(item.code),
                      'delivery',
                      ...sayDate(item.expected_on),
                      ...(item.due ? ['next' as const, ...sayDate(item.due)] : []),
                    ]}
                  />
                  <div className="care-info">
                    <div>
                      <CalendarDays size={15} />
                      {tr('Expected delivery')}
                      <strong>{item.expected_on}</strong>
                    </div>
                    <div>
                      <HeartHandshake size={15} />
                      {tr('Linked child')}
                      {linked && openChild ? (
                        <button className="link-button" onClick={() => openChild(linked.id)}>
                          {linked.pseudonymous_id} ↗
                        </button>
                      ) : (
                        <strong>{linked?.pseudonymous_id || '—'}</strong>
                      )}
                    </div>
                  </div>
                  <div className="care-line spread next-care">
                    <div>
                      <small>{tr('Next follow-up')}</small>
                      <strong>
                        {item.assigned_to
                          ? tr(roles[item.assigned_to]) + ' · ' + item.due
                          : tr('Closed')}
                      </strong>
                    </div>
                    {item.assigned_to && (
                      <Listen
                        label="Task instructions"
                        parts={[
                          item.assigned_to === 'asha'
                            ? 'visit'
                            : item.assigned_to === 'anm'
                              ? 'review'
                              : 'food',
                        ]}
                      />
                    )}
                  </div>
                  <h3>{tr('Care history')}</h3>
                  <Timeline record={item} />
                </>
              )}
            </section>
          </div>
        </>
      )}
      {(daily || referralsOnly) && (
        <section className="panel">
          <h3>{tr('Child referrals')}</h3>
          {!referrals.length && <p>{tr('No pending tasks')}</p>}
          {referrals.map((r) => (
            <div className="care-line spread queue-row" key={r.id}>
              <div>
                <strong>
                  {r.child_code} · {tr(r.facility_name)}
                </strong>
                <p>
                  {tr(r.reason)} · {tr(r.status)}
                </p>
              </div>
              <div className="care-line">
                {openChild && (
                  <button className="listen" onClick={() => openChild(r.child_id)}>
                    {tr('Child report')}
                  </button>
                )}
                <Listen parts={[r.status as 'referred' | 'acknowledged' | 'follow_up']} />
                <Button variant="secondary" disabled={working || r.id < 0} onClick={() => advance(r)}>
                  <CheckCircle2 size={15} />
                  {tr(nextStep[r.status])}
                </Button>
              </div>
            </div>
          ))}
        </section>
      )}
      {form && (
        <CareForm
          role={role}
          centre={centre}
          data={data}
          record={form === 'new' ? undefined : form}
          onClose={() => setForm(undefined)}
          done={(id) => {
            setForm(undefined)
            select(id)
            setFilter(daily ? 'mine' : 'all')
            setQuery('')
            reload()
          }}
        />
      )}
    </div>
  )
}

import ScanPanel from './ScanPanel'
import { cardFields, groupsFor, suggestions, hint, issue, title, type Page, type Kind } from '../lib/mcp'
import { Download, Eye, ClipboardCheck, AlertCircle } from 'lucide-react'
import { lang } from '../lib/language'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Baby,
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileImage,
  FilePlus2,
  HeartPulse,
  Link2,
  LockKeyhole,
  Printer,
  ScanLine,
  ShieldCheck,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { tr } from '../lib/language'
import { useToast } from '../components/Toast'
import { Spinner } from '../components/Feedback'
import './mcp-card.css'
import './mcp-theme.css'
import './scan.css'

type RecordType = 'maternal' | 'child'
const GUEST_CARDS_KEY = 'ps-guest-mcp-previews'
type CardData = Record<string, string>
type MCPRecord = {
  id: string
  centre_id: number
  centre_name?: string
  record_type: RecordType
  card_number: string | null
  linked_pregnancy_id: string | null
  data: CardData
  verified_fields: string[]
  verified_by_name?: string
  verified_at?: string | null
  created_at?: string | null
  updated_at?: string | null
  provenance?: string
}
type PregnancyOption = { id: string; code: string; expected_on?: string; due?: string }
type Draft = {
  expected_updated_at?: string | null
  id?: string
  record_type: RecordType
  data: CardData
  verified_fields: string[]
  linked_pregnancy_id: string
}

function dateLabel(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.valueOf())
    ? value
    : date.toLocaleDateString(lang + '-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function DigitalMCPCard({
  centreId,
  guest = false,
  readOnly = false,
  onFieldWorkerAccess,
}: {
  centreId?: number
  guest?: boolean
  readOnly?: boolean
  onFieldWorkerAccess?: () => void
}) {
  const { show } = useToast()
  const [cards, setCards] = useState<MCPRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [guestPreviewLoaded, setGuestPreviewLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [workerConfirmed, setWorkerConfirmed] = useState(false)
  const [pages, setPages] = useState<Page[]>([])
  const [preview, setPreview] = useState(false)
  const [filter, filterBy] = useState('all')
  const [writing, write] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const manual = useRef(new Set<string>())
  const [pregnancies, setPregnancies] = useState<PregnancyOption[]>([])
  const [typeFilter, setTypeFilter] = useState<'all' | RecordType>('all')
  const [search, setSearch] = useState('')
  const kind = draft?.record_type || 'maternal'
  const scan = useMemo(() => suggestions(pages, kind), [pages, kind])
  const fields = useMemo(() => cardFields(kind), [kind])
  const populated = draft ? fields.filter((f) => draft.data[f.key]?.trim()) : []
  const missing = draft ? fields.filter((f) => !draft.data[f.key]?.trim()) : []
  const todo = populated.filter((f) => !draft?.verified_fields.includes(f.key))
  const conflicts = fields.filter(
    (f) => !f.multiline && scan.entries[f.key]?.length > 1 && !manual.current.has(f.key),
  )
  const warnings = populated.filter(
    (f) =>
      issue(f.key, draft!.data[f.key]) ||
      (!manual.current.has(f.key) && scan.entries[f.key]?.some((c) => c.low)),
  )
  const over = populated.some((f) => draft!.data[f.key].length > (f.key === 'card_number' ? 80 : 2000))
  const hasID =
    !!draft && ['mother_name', 'child_name', 'card_number', 'rch_id'].some((k) => draft.data[k]?.trim())
  const ready =
    !populated.some((f) => issue(f.key, draft!.data[f.key])) &&
    hasID &&
    !todo.length &&
    !extracting &&
    !over &&
    !conflicts.length
  const [focus, focused] = useState('')
  const subset =
    filter === 'todo'
      ? todo
      : filter === 'missing'
        ? missing
        : filter === 'check'
          ? [...conflicts, ...warnings]
          : fields
  const list = fields.filter((f) => subset.includes(f) || f.key === focus)
  const groups = groupsFor(list)
  const visibleCards = cards.filter(
    (card) =>
      (typeFilter === 'all' || card.record_type === typeFilter) &&
      (!search.trim() ||
        [card.data.mother_name, card.data.child_name, card.card_number, card.data.rch_id]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase())),
  )
  const selected = visibleCards.find((item) => item.id === selectedId) || visibleCards[0]
  const canEdit = guest || !readOnly
  const isLocal = guest
  async function download(record: MCPRecord) {
    if (writing) return
    write(true)
    try {
      const { downloadCard } = await import('../lib/cardPdf')
      await downloadCard(record)
    } catch {
      show('Download unavailable', 'Try printing the saved card.', 'error')
    } finally {
      write(false)
    }
  }
  function jumpToFilter(name: string) {
    filterBy(name)
    window.requestAnimationFrame(() =>
      document.querySelector('.mcp-page .filters')?.scrollIntoView({ block: 'center' }),
    )
  }
  function replacePages(next: Page[]) {
    setPages(next)
    const result = suggestions(next, kind)
    const auto = result.data
    setDraft((d) => {
      if (!d) return d
      const data = { ...auto }
      // Protect edits and confirmed values. Re-open review for newly conflicting source pages.
      for (const k of new Set([...manual.current, ...d.verified_fields])) {
        if (
          k in d.data &&
          (manual.current.has(k) || !result.entries[k]?.some((x) => x.value !== d.data[k]))
        )
          data[k] = d.data[k]
      }
      return { ...d, data, verified_fields: d.verified_fields.filter((k) => data[k] === d.data[k]) }
    })
    setWorkerConfirmed(false)
    filterBy('all')
  }
  function resetPhoto() {
    setPages([])
    manual.current = new Set()
    setPreview(false)
    filterBy('all')
    setExtracting(false)
  }
  useEffect(() => {
    if (!draft) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [!!draft])
  useEffect(() => {
    let alive = true
    async function load() {
      setLoadError(false)
      setLoading(true)
      if (guest) {
        let previews: MCPRecord[] = []
        try {
          const stored = sessionStorage.getItem(GUEST_CARDS_KEY)
          const parsed = stored ? JSON.parse(stored) : []
          previews = Array.isArray(parsed)
            ? parsed.filter(
                (row) =>
                  row &&
                  row.provenance === 'guest_preview' &&
                  ['maternal', 'child'].includes(row.record_type),
              )
            : []
        } catch {
          previews = []
        }
        if (!alive) return
        setCards(previews)
        setSelectedId(previews[0]?.id || '')
        setGuestPreviewLoaded(true)
        setLoading(false)
        return
      }
      try {
        const query = centreId ? `?centre_id=${encodeURIComponent(centreId)}` : ''
        const [rows, care] = await Promise.all([
          api<MCPRecord[]>('/mcp-cards' + query),
          centreId
            ? api<any>('/care?centre_id=' + encodeURIComponent(centreId)).catch(() => null)
            : Promise.resolve(null),
        ])
        if (!alive) return
        setCards(rows)
        setSelectedId((current) =>
          current && rows.some((row) => row.id === current) ? current : rows[0]?.id || '',
        )
        setPregnancies(care?.records || [])
      } catch (error: any) {
        if (alive) {
          setLoadError(true)
          show('Could not load MCP cards', error.message, 'error')
        }
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => {
      alive = false
    }
  }, [centreId, guest, retry])

  useEffect(() => {
    if (!guest || !guestPreviewLoaded) return
    try {
      if (cards.length) sessionStorage.setItem(GUEST_CARDS_KEY, JSON.stringify(cards))
      else sessionStorage.removeItem(GUEST_CARDS_KEY)
    } catch {
      show('Storage unavailable', 'Download your copy before leaving this page.', 'info')
    }
  }, [cards, guest, guestPreviewLoaded])

  useEffect(() => {
    if (guest) return
    try {
      sessionStorage.removeItem(GUEST_CARDS_KEY)
    } catch {}
    setGuestPreviewLoaded(false)
  }, [guest])

  function newCard(type: RecordType) {
    if (!canEdit) return
    setDraft({ record_type: type, data: {}, verified_fields: [], linked_pregnancy_id: '' })
    setWorkerConfirmed(false)
    resetPhoto()
  }

  function editCard(record: MCPRecord) {
    if (!canEdit) return
    setDraft({
      id: record.id,
      expected_updated_at: record.updated_at,
      record_type: record.record_type,
      data: { ...record.data },
      verified_fields: [...record.verified_fields],
      linked_pregnancy_id: record.linked_pregnancy_id || '',
    })
    setWorkerConfirmed(false)
    resetPhoto()
    manual.current = new Set(Object.keys(record.data).filter((k) => record.data[k]))
  }

  function changeField(key: string, value: string) {
    manual.current.add(key)
    setDraft((current) =>
      current
        ? {
            ...current,
            data: { ...current.data, [key]: value },
            verified_fields: current.verified_fields.filter((field) => field !== key),
          }
        : current,
    )
    setWorkerConfirmed(false)
  }

  function toggleVerified(key: string, checked: boolean) {
    setDraft((current) => {
      if (!current) return current
      const values = new Set(current.verified_fields)
      checked ? values.add(key) : values.delete(key)
      return { ...current, verified_fields: [...values] }
    })
    setWorkerConfirmed(false)
  }

  async function saveCard() {
    if (!draft || (!centreId && !isLocal) || busy) return
    if (!ready) return
    if (!workerConfirmed) {
      show(
        isLocal ? 'Confirm preview review' : 'Confirm worker verification',
        isLocal
          ? 'Confirm that you reviewed every populated field for this session preview.'
          : 'Confirm that you compared the record with the physical card and checked each field.',
        'info',
      )
      return
    }
    if (
      draft.data.card_number?.trim() &&
      cards.some(
        (c) =>
          c.id !== draft.id &&
          c.record_type === kind &&
          c.card_number?.trim().toLowerCase() === draft.data.card_number!.trim().toLowerCase(),
      )
    ) {
      show('This card number already exists. Open the saved card to edit it.', '', 'info')
      return
    }
    const cleaned = Object.fromEntries(populated.map((f) => [f.key, draft.data[f.key].trim()]))
    const payload = {
      expected_updated_at: draft.expected_updated_at,
      centre_id: centreId || 1,
      record_type: draft.record_type,
      data: cleaned,
      verified_fields: draft.verified_fields,
      worker_confirmed: true,
      linked_pregnancy_id: draft.linked_pregnancy_id || null,
    }
    setBusy(true)
    try {
      let result: MCPRecord
      if (isLocal) {
        result = {
          id: draft.id || `preview-${Date.now()}`,
          centre_id: centreId || 1,
          record_type: draft.record_type,
          card_number: cleaned.card_number || null,
          linked_pregnancy_id: draft.linked_pregnancy_id || null,
          data: cleaned,
          verified_fields: [...draft.verified_fields],
          verified_by_name: 'Guest preview',
          verified_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          provenance: 'guest_preview',
        }
        setCards((current) => [result, ...current.filter((item) => item.id !== result.id)])
        show(
          'Guest preview saved',
          'This card is available in this browser session only. It is not an official worker-verified record.',
          'success',
        )
      } else {
        result = await api<MCPRecord>(draft.id ? `/mcp-cards/${draft.id}` : '/mcp-cards', {
          method: draft.id ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        })
        setCards((current) => [result, ...current.filter((item) => item.id !== result.id)])
        show(
          'Digital MCP card saved',
          'Worker verification and the update have been recorded.',
          'success',
        )
      }
      setTypeFilter('all')
      setSearch('')
      setSelectedId(result.id)
      window.scrollTo(0, 0)
      setDraft(null)
      setWorkerConfirmed(false)
      resetPhoto()
    } catch (error: any) {
      show('Could not save digital card', error.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  function cancelDraft() {
    if (
      draft &&
      (populated.length || pages.length) &&
      !window.confirm(tr('Discard this card? Unsaved details will be lost.'))
    )
      return
    setDraft(null)
    setWorkerConfirmed(false)
    resetPhoto()
  }

  const maternalCount = cards.filter((card) => card.record_type === 'maternal').length
  const childCount = cards.filter((card) => card.record_type === 'child').length
  const fieldLabels = (record: MCPRecord) => cardFields(record.record_type)

  if (loading)
    return (
      <div className="mcp-loading">
        <Spinner />
        <span>{tr('Loading digital cards')}</span>
      </div>
    )

  return (
    <div className="mcp-page">
      {!draft && (
        <>
          <header className="mcp-top">
            <div className="mcp-top-copy">
              <small>
                {tr(
                  guest ? 'Guest preview' : readOnly && !canEdit ? 'District workspace' : 'Field team',
                )}
              </small>
              <h1>{tr('Digital MCP Card')}</h1>
              <p>{tr('Bring maternal and child health history into one verified digital record.')}</p>
            </div>
            <div className="mcp-top-actions">
              {canEdit ? (
                <>
                  <button className="mcp-primary-btn" onClick={() => newCard('maternal')}>
                    <HeartPulse size={17} /> {tr('Create maternal card')}
                  </button>
                  <button className="mcp-secondary-btn" onClick={() => newCard('child')}>
                    <Baby size={17} /> {tr('Create child card')}
                  </button>
                </>
              ) : (
                <button className="mcp-primary-btn" onClick={onFieldWorkerAccess}>
                  <UserRound size={17} /> {tr('Sign in as field worker')}
                </button>
              )}
            </div>
          </header>

          <section className="mcp-stat-grid">
            <article className="mcp-stat mcp-stat-primary">
              <span className="mcp-stat-icon">
                <ClipboardList />
              </span>
              <small>{tr('Digital records')}</small>
              <strong>{cards.length}</strong>
              <span>{tr('Available in this workspace')}</span>
            </article>
            <article className="mcp-stat">
              <span className="mcp-stat-icon">
                <UserRound />
              </span>
              <small>{tr('Maternal records')}</small>
              <strong>{maternalCount}</strong>
              <span>{tr('Pregnancy and ANC history')}</span>
            </article>
            <article className="mcp-stat">
              <span className="mcp-stat-icon">
                <Baby />
              </span>
              <small>{tr('Child records')}</small>
              <strong>{childCount}</strong>
              <span>{tr('Birth and child services')}</span>
            </article>
            <article className="mcp-stat">
              <span className="mcp-stat-icon">
                <ShieldCheck />
              </span>
              <small>{tr('Verified records')}</small>
              <strong>{cards.filter((card) => card.verified_at).length}</strong>
              <span>{tr('Saved after worker review')}</span>
            </article>
          </section>
        </>
      )}
      {loadError && !draft && (
        <div className="scan-alert">
          {tr('Could not load MCP cards')}{' '}
          <button onClick={() => setRetry((n) => n + 1)}>{tr('Try again')}</button>
        </div>
      )}
      {!draft ? (
        <div className="mcp-workspace-grid">
          <section className="mcp-record-panel">
            <div className="mcp-section-heading">
              <div>
                <span className="mcp-overline">{tr('RECORD LIBRARY')}</span>
                <h2>{tr('Maternal and child cards')}</h2>
              </div>
              <span className="mcp-record-count">
                {visibleCards.length} {tr('records')}
              </span>
            </div>
            {cards.length > 0 && (
              <div className="mcp-filter-row">
                <input
                  type="search"
                  aria-label={tr('Search')}
                  placeholder={tr('Search name or card number')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <div className="mcp-tabs">
                  {(['all', 'maternal', 'child'] as const).map((k) => (
                    <button
                      key={k}
                      className={typeFilter === k ? 'on' : ''}
                      onClick={() => setTypeFilter(k)}
                    >
                      {tr(k === 'all' ? 'All records' : k === 'maternal' ? 'Maternal' : 'Child')}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {cards.length ? (
              <div className="mcp-record-list">
                {!visibleCards.length && <p className="mcp-no-match">{tr('No matching records')}</p>}
                {visibleCards.map((record) => (
                  <button
                    key={record.id}
                    className={'mcp-record-row ' + (selected?.id === record.id ? 'active' : '')}
                    onClick={() => setSelectedId(record.id)}
                  >
                    <span className={'mcp-record-avatar ' + record.record_type}>
                      {record.record_type === 'maternal' ? <HeartPulse /> : <Baby />}
                    </span>
                    <span className="mcp-record-copy">
                      <strong>{title(record.data, record.record_type)}</strong>
                      <small>
                        {record.card_number ||
                          record.data.child_name ||
                          record.data.mother_name ||
                          tr('Card number not entered')}
                      </small>
                      <small>
                        {record.centre_name || tr('Assigned centre')} · {dateLabel(record.updated_at)}
                      </small>
                    </span>
                    <span
                      className={
                        'mcp-record-status ' + (record.provenance === 'guest_preview' ? 'preview' : '')
                      }
                    >
                      <CheckCircle2 size={15} />{' '}
                      {tr(record.provenance === 'guest_preview' ? 'Guest preview' : 'Verified')}
                    </span>
                    <ChevronRight size={17} className="mcp-record-chevron" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="mcp-empty-list">
                <div className="mcp-empty-icon">
                  <FilePlus2 size={26} />
                </div>
                <h3>{tr('No digital cards yet')}</h3>
                <p>
                  {tr(
                    'Start with a maternal card or child card. Upload the physical card image in the next step.',
                  )}
                </p>
                {canEdit ? (
                  <div className="mcp-empty-actions">
                    <button onClick={() => newCard('maternal')}>
                      <HeartPulse size={17} />
                      {tr('Maternal card')}
                    </button>
                    <button onClick={() => newCard('child')}>
                      <Baby size={17} />
                      {tr('Child card')}
                    </button>
                  </div>
                ) : (
                  <button className="mcp-primary-btn" onClick={onFieldWorkerAccess}>
                    {tr('Sign in as field worker')}
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="mcp-detail-panel">
            {selected ? (
              <>
                <div className="mcp-detail-top">
                  <div>
                    <span className="mcp-overline">{tr('DIGITAL RECORD')}</span>
                    <h2>{title(selected.data, selected.record_type)}</h2>
                    <p>
                      {selected.card_number || tr('Card number not entered')} ·{' '}
                      {selected.centre_name || tr('Assigned centre')}
                    </p>
                  </div>
                  <span
                    className={
                      'mcp-verified-pill ' + (selected.provenance === 'guest_preview' ? 'preview' : '')
                    }
                  >
                    <CheckCircle2 size={15} />{' '}
                    {tr(selected.provenance === 'guest_preview' ? 'Preview only' : 'Worker verified')}
                  </span>
                </div>
                <div className="scan-tools">
                  <button
                    disabled={writing}
                    className="mcp-primary-btn pdf-download"
                    onClick={() => void download(selected)}
                  >
                    <Download size={16} />
                    {tr(writing ? 'Preparing PDF' : 'Download PDF')}
                  </button>
                  <button className="mcp-secondary-btn" onClick={() => window.print()}>
                    <Printer size={16} />
                    {tr('Print digital card')}
                  </button>
                  {canEdit && (
                    <button className="mcp-secondary-btn" onClick={() => editCard(selected)}>
                      {tr('Edit record')}
                    </button>
                  )}
                  {guest && (
                    <button
                      className="mcp-secondary-btn"
                      onClick={() => {
                        if (window.confirm(tr('Remove this guest card from the session?')))
                          setCards((old) => old.filter((c) => c.id !== selected.id))
                      }}
                    >
                      {tr('Remove')}
                    </button>
                  )}
                </div>
                <div className="mcp-detail-facts">
                  <div>
                    <small>{tr('Record type')}</small>
                    <strong>{tr(selected.record_type === 'maternal' ? 'Maternal' : 'Child')}</strong>
                  </div>
                  <div>
                    <small>{tr('Last updated')}</small>
                    <strong>{dateLabel(selected.updated_at)}</strong>
                  </div>
                  <div>
                    <small>{tr('Verified by')}</small>
                    <strong>{selected.verified_by_name || tr('Field worker')}</strong>
                  </div>
                </div>
                {Object.entries(groupsFor(fieldLabels(selected))).map(([group, list]) => {
                  const values = list.filter((field) => selected.data[field.key])
                  if (!values.length) return null
                  return (
                    <section className="mcp-detail-group" key={group}>
                      <h3>{tr(group)}</h3>
                      <div className="mcp-detail-fields">
                        {values.map((field) => (
                          <div key={field.key}>
                            <small>{tr(field.label)}</small>
                            <p>{selected.data[field.key]}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )
                })}
                {selected.linked_pregnancy_id && (
                  <div className="mcp-link-note">
                    <Link2 size={16} /> {tr('Linked to maternal care register')}
                  </div>
                )}
                <Missing record={selected} />
                <div className="mcp-print-sheet">
                  <div className="mcp-print-header">
                    <div>
                      <strong>PoshanSetu</strong>
                      <span>{tr('Mother and Child Protection Card')}</span>
                    </div>
                    <span>
                      {tr(
                        selected.record_type === 'maternal'
                          ? 'Maternal health record'
                          : 'Child health record',
                      )}
                    </span>
                  </div>
                  <h1>{title(selected.data, selected.record_type)}</h1>
                  <p>
                    {tr('MCP card number')} · {selected.card_number || '—'} ·{' '}
                    {guest ? tr('Session copy') : selected.centre_name || selected.centre_id}
                  </p>
                  {Object.entries(groupsFor(fieldLabels(selected))).map(([group, list]) => {
                    const values = list.filter((field) => selected.data[field.key])
                    if (!values.length) return null
                    return (
                      <section key={group}>
                        <h2>{tr(group)}</h2>
                        <table>
                          <tbody>
                            {values.map((field) => (
                              <tr key={field.key}>
                                <th>{tr(field.label)}</th>
                                <td>{selected.data[field.key]}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </section>
                    )
                  })}
                  <Missing record={selected} />
                  <p className="mcp-print-verification">
                    {selected.provenance === 'guest_preview'
                      ? tr('Guest copy. No official verification.')
                      : [
                          tr('Verified by'),
                          selected.verified_by_name || tr('Field worker'),
                          dateLabel(selected.verified_at),
                        ].join(' · ')}
                  </p>
                  <small>
                    {tr('Keep this private. Refer to the original card for clinical review.')}
                  </small>
                </div>
              </>
            ) : (
              <div className="mcp-detail-empty">
                <div className="mcp-empty-icon">
                  <ScanLine size={28} />
                </div>
                <span className="mcp-overline">{tr('DIGITAL MCP CARD')}</span>
                <h2>{tr('A connected record for every stage')}</h2>
                <p>
                  {tr(
                    'Capture the physical card, review extracted details, then verify the information before it enters the digital register.',
                  )}
                </p>
                <div className="mcp-process-list">
                  <span>
                    <Camera /> {tr('Capture or upload')}
                  </span>
                  <span>
                    <ScanLine /> {tr('Review extracted fields')}
                  </span>
                  <span>
                    <ShieldCheck /> {tr('Worker confirms and saves')}
                  </span>
                  <span>
                    <Printer /> {tr('Print when needed')}
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="mcp-editor">
          <div className="mcp-editor-heading">
            <button disabled={busy} className="mcp-back-btn" onClick={cancelDraft}>
              <ArrowLeft size={17} /> {tr('Back to card library')}
            </button>
            <div>
              <span className="mcp-overline">{tr('DIGITAL CARD WORKFLOW')}</span>
              <h2>{draft.id ? tr('Edit digital card') : tr('Create a digital card')}</h2>
              <p>
                {tr('Capture the physical card, review every suggestion and confirm the final record.')}
              </p>
            </div>
            <span className="mcp-type-pill">
              {draft.record_type === 'maternal' ? <HeartPulse size={15} /> : <Baby size={15} />}
              {tr(draft.record_type === 'maternal' ? 'Maternal' : 'Child')}
            </span>
          </div>

          <div className="scan-summary">
            <div className="scan-status" aria-live="polite">
              <button type="button" onClick={() => jumpToFilter('all')}>
                <strong>
                  {populated.length} / {fields.length}
                </strong>{' '}
                {tr('Recorded fields')}
              </button>
              <button type="button" onClick={() => jumpToFilter('todo')}>
                <strong>{todo.length}</strong> {tr('To confirm')}
              </button>
              <button type="button" onClick={() => jumpToFilter('missing')}>
                <strong>{missing.length}</strong> {tr('Not recorded')}
              </button>
            </div>
            <progress value={populated.length} max={fields.length} aria-label={tr('Recorded fields')} />
            <div className="scan-tools">
              <button
                className="mcp-secondary-btn"
                disabled={!populated.length}
                onClick={() => setPreview(true)}
              >
                <Eye size={15} />
                {tr('Preview card')}
              </button>
              <button
                className="mcp-secondary-btn"
                disabled={!populated.length || writing || extracting}
                onClick={() =>
                  void download({
                    ...draft,
                    id: 'draft',
                    centre_id: centreId || 1,
                    linked_pregnancy_id: null,
                    card_number: draft.data.card_number,
                    provenance: 'draft',
                    updated_at: new Date().toISOString(),
                  })
                }
              >
                <Download size={15} />
                {tr('Download draft PDF')}
              </button>
            </div>
          </div>
          {preview && (
            <div
              className="scan-overlay"
              role="dialog"
              aria-modal="true"
              aria-label={tr('Preview card')}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setPreview(false)
              }}
            >
              <article className="scan-paper">
                <header>
                  <div>
                    <small>{tr('Unverified draft')}</small>
                    <h2>{tr('Mother and Child Protection Card')}</h2>
                  </div>
                  <button aria-label={tr('Close')} autoFocus onClick={() => setPreview(false)}>
                    <X />
                  </button>
                </header>
                <div className="scan-preview-body">
                  <h2>{title(draft.data, kind)}</h2>
                  {Object.entries(groupsFor(populated)).map(([name, rows]) => (
                    <section key={name}>
                      <h3>{tr(name)}</h3>
                      {rows.map((f) => (
                        <p key={f.key}>
                          <b>{tr(f.label)}</b>
                          <span>{draft.data[f.key]}</span>
                        </p>
                      ))}
                    </section>
                  ))}
                  <Missing record={draft} />
                  <button className="mcp-primary-btn" onClick={() => setPreview(false)}>
                    {tr('Continue review')}
                  </button>
                </div>
              </article>
            </div>
          )}
          <div className="mcp-capture-layout">
            <ScanPanel
              pages={pages}
              kind={kind}
              setPages={replacePages}
              setWorking={setExtracting}
              addNotes={(line) => {
                const v = [draft.data.notes, line].filter(Boolean).join('\n')
                if (v.length > 2000) {
                  show('Entry too long', '', 'info')
                  return
                }
                changeField('notes', v)
                filterBy('all')
                show('Added to details')
              }}
            />
            <section className="mcp-fields-card">
              <div className="mcp-card-heading">
                <div>
                  <span className="mcp-overline">{tr('REVIEW AND CORRECT')}</span>
                  <h3>{tr('Digital record details')}</h3>
                </div>
                <span className="mcp-field-count">
                  {populated.length - todo.length}/{populated.length} {tr('confirmed')}
                </span>
              </div>
              <p className="scan-help">
                {tr(
                  'Compare each value with the physical card. Leave unknown or inapplicable fields blank.',
                )}
              </p>
              {!guest && !centreId && (
                <div className="scan-alert">{tr('Select an assigned centre')}</div>
              )}
              {guest && (
                <p className="scan-help">
                  {tr('Guest cards stay in this tab. Sign in for centre records.')}
                </p>
              )}
              {draft.record_type === 'maternal' && pregnancies.length > 0 && (
                <label className="mcp-link-select">
                  <span>
                    <Link2 size={16} />
                    {tr('Link to pregnancy record')}
                  </span>
                  <select
                    value={draft.linked_pregnancy_id}
                    onChange={(e) => {
                      setDraft({ ...draft, linked_pregnancy_id: e.target.value })
                      setWorkerConfirmed(false)
                    }}
                  >
                    <option value="">{tr('No linked pregnancy')}</option>
                    {pregnancies.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {pages.length > 0 && !extracting && (
                <div className="scan-results">
                  <strong>
                    {Object.keys(scan.entries).length} {tr('fields matched')} · {scan.unmatched.length}{' '}
                    {tr('unmatched lines')}
                  </strong>
                  <p>{tr('Open the captured text on each page for anything the reader missed.')}</p>
                </div>
              )}
              {!!conflicts.length && (
                <div className="scan-alert">
                  {tr('Conflicting values found. Choose a value or leave it blank.')}
                </div>
              )}
              {!hasID && <div className="scan-alert">{tr('Enter a name, card number or RCH ID.')}</div>}
              <div className="scan-buttons filters">
                {[
                  ['all', 'All fields', fields.length],
                  ['todo', 'To confirm', todo.length],
                  ['missing', 'Not recorded', missing.length],
                  ['check', 'Check closely', warnings.length + conflicts.length],
                ].map(([v, t, n]) => (
                  <button key={v} aria-pressed={filter === v} onClick={() => filterBy(String(v))}>
                    {tr(String(t))} · {n}
                  </button>
                ))}
              </div>
              {filter === 'missing' && !!missing.length && (
                <p className="scan-help">
                  {tr('Some fields remain blank. Complete only what applies.')}
                </p>
              )}
              {!list.length && <p className="scan-help">{tr('No fields in this filter.')}</p>}
              <div className="mcp-field-groups">
                {Object.entries(groups).map(([group, groupFields]) => (
                  <section key={group} className="mcp-field-group">
                    <h4>{tr(group)}</h4>
                    <div className="mcp-input-grid">
                      {groupFields.map((f) => {
                        const value = draft.data[f.key] || '',
                          verified = draft.verified_fields.includes(f.key),
                          items = scan.entries[f.key] || []
                        const problem = issue(f.key, value)
                        const props = {
                          onFocus: () => focused(f.key),
                          onBlur: () => focused(''),
                          id: 'mcp-' + f.key,
                          name: f.key,
                          autoComplete: 'off',
                          value,
                          maxLength: f.key === 'card_number' ? 80 : 2000,
                          placeholder: tr(hint(f.key)) || tr('Not recorded'),
                          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                            changeField(f.key, e.target.value),
                        }
                        return (
                          <div
                            key={f.key}
                            className={
                              'mcp-input-field ' +
                              (f.multiline ? 'wide ' : '') +
                              (verified ? 'verified' : value.trim() ? 'detected' : 'missing')
                            }
                          >
                            <label htmlFor={props.id}>{tr(f.label)}</label>
                            {f.multiline ? <textarea rows={3} {...props} /> : <input {...props} />}
                            {(problem || warnings.includes(f)) && (
                              <small className="scan-caution">
                                <AlertCircle size={14} />
                                {tr(problem || 'Check closely')}
                              </small>
                            )}
                            {!!items.length && (
                              <details
                                className="scan-evidence"
                                open={conflicts.includes(f) || undefined}
                              >
                                <summary>
                                  {tr('Source')} · {tr('Page')}{' '}
                                  {[...new Set(items.map((i) => i.page))].join(', ')}
                                </summary>
                                {items.map((item, i) => (
                                  <div key={i}>
                                    <small>{item.source}</small>
                                    {value !== item.value && (
                                      <button onClick={() => changeField(f.key, item.value)}>
                                        {tr('Use value')} · {item.value}
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {conflicts.includes(f) && (
                                  <button onClick={() => changeField(f.key, '')}>
                                    {tr('Leave blank')}
                                  </button>
                                )}
                              </details>
                            )}
                            {value.trim() && (
                              <button
                                type="button"
                                className={'mcp-verify-field ' + (verified ? 'checked' : '')}
                                aria-pressed={verified}
                                disabled={!!problem || extracting}
                                onClick={() => toggleVerified(f.key, !verified)}
                              >
                                <Check size={14} />
                                {tr(verified ? 'Confirmed' : 'Confirm this field')}
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>
              <div className="mcp-verification-box">
                <div className="mcp-verification-title">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>{tr(isLocal ? 'Preview review' : 'Worker verification')}</strong>
                    <p>
                      {tr(
                        'Verify every populated field. Missing details stay visible in the downloaded card.',
                      )}
                    </p>
                  </div>
                </div>
                <label className="mcp-confirm-line">
                  <input
                    type="checkbox"
                    checked={workerConfirmed}
                    onChange={(e) => setWorkerConfirmed(e.target.checked)}
                    disabled={!ready}
                  />
                  <span>
                    {tr(
                      isLocal
                        ? 'I have reviewed the populated fields for this guest preview. I understand this does not verify an official health record.'
                        : 'I have checked the entered information against the physical MCP card and confirm it is ready to save.',
                    )}
                  </span>
                </label>
              </div>
              <div className="mcp-save-row">
                {!!todo.length && (
                  <button
                    className="mcp-link-btn"
                    onClick={() => {
                      filterBy('todo')
                      setTimeout(
                        () =>
                          document
                            .querySelector<HTMLElement>('.filters')
                            ?.scrollIntoView({ block: 'center' }),
                        0,
                      )
                    }}
                  >
                    {todo.length} {tr('To confirm')}
                  </button>
                )}
                <button className="mcp-cancel-btn" disabled={busy} onClick={cancelDraft}>
                  {tr('Cancel')}
                </button>
                <button
                  className="mcp-primary-btn"
                  disabled={busy || !ready || !workerConfirmed || (!guest && !centreId)}
                  onClick={() => void saveCard()}
                >
                  {busy ? <Spinner /> : <ClipboardCheck size={17} />}
                  {tr(guest ? 'Save guest card' : 'Verify and save card')}
                </button>
              </div>
            </section>
          </div>
        </section>
      )}
      <footer className="mcp-foot">
        <span>PoshanSetu · NAVKALP</span>
        <span>{tr('Keep this private. Refer to the original card for clinical review.')}</span>
      </footer>
    </div>
  )
}

function Missing({ record }: { record: { data: CardData; record_type: Kind } }) {
  const empty = cardFields(record.record_type).filter((f) => !record.data[f.key]?.trim())
  return empty.length ? (
    <section className="scan-missing">
      <strong>
        {tr('Not recorded')} · {empty.length}
      </strong>
      <p>{empty.map((f) => tr(f.label)).join(' · ')}</p>
    </section>
  ) : null
}

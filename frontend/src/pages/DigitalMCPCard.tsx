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

type RecordType = 'maternal' | 'child'
const GUEST_CARDS_KEY = 'ps-guest-mcp-previews'
const OCR_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto · English, Hindi and Marathi' },
  { value: 'eng', label: 'English' },
  { value: 'hin', label: 'हिन्दी' },
  { value: 'ben', label: 'বাংলা' },
  { value: 'guj', label: 'ગુજરાતી' },
  { value: 'kan', label: 'ಕನ್ನಡ' },
  { value: 'mal', label: 'മലയാളം' },
  { value: 'mar', label: 'मराठी' },
  { value: 'ori', label: 'ଓଡ଼ିଆ' },
  { value: 'pan', label: 'ਪੰਜਾਬੀ' },
  { value: 'tam', label: 'தமிழ்' },
  { value: 'tel', label: 'తెలుగు' },
  { value: 'asm', label: 'অসমীয়া' },
  { value: 'urd', label: 'اردو' },
  { value: 'nep', label: 'नेपाली' },
  { value: 'kok', label: 'कोंकणी · script fallback' },
  { value: 'ks', label: 'کٲشُر · script fallback' },
  { value: 'sd', label: 'سنڌي · script fallback' },
  { value: 'san', label: 'संस्कृतम्' },
  { value: 'sat', label: 'ᱥᱟᱱᱛᱟᱲᱤ · script fallback' },
  { value: 'mni', label: 'মৈতৈলোন্ · script fallback' },
  { value: 'brx', label: 'बड़ो · script fallback' },
  { value: 'mai', label: 'मैथिली · script fallback' },
  { value: 'doi', label: 'डोगरी · script fallback' },
] as const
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
type FieldSpec = { key: string; label: string; group: string; multiline?: boolean; hint?: string }
type Draft = {
  id?: string
  record_type: RecordType
  data: CardData
  verified_fields: string[]
  linked_pregnancy_id: string
}

const MATERNAL_FIELDS: FieldSpec[] = [
  { key: 'card_number', label: 'MCP card number', group: 'Mother details' },
  { key: 'mother_name', label: 'Mother name', group: 'Mother details' },
  { key: 'mother_date_of_birth', label: 'Mother date of birth', group: 'Mother details', hint: 'DD/MM/YYYY' },
  { key: 'mother_age', label: 'Mother age', group: 'Mother details' },
  { key: 'blood_group', label: 'Blood group', group: 'Mother details' },
  { key: 'gravida', label: 'Gravida', group: 'Pregnancy history' },
  { key: 'para', label: 'Para', group: 'Pregnancy history' },
  { key: 'lmp', label: 'Last menstrual period (LMP)', group: 'Pregnancy history', hint: 'DD/MM/YYYY' },
  { key: 'edd', label: 'Expected date of delivery (EDD)', group: 'Pregnancy history', hint: 'DD/MM/YYYY' },
  { key: 'haemoglobin', label: 'Haemoglobin (Hb)', group: 'ANC observations' },
  { key: 'blood_pressure', label: 'Blood pressure', group: 'ANC observations', hint: 'For example, 120/80' },
  { key: 'anc_visit_history', label: 'ANC visit history', group: 'ANC observations', multiline: true, hint: 'Add one visit per line with date, observations and service notes.' },
  { key: 'child_name', label: 'Child name', group: 'Birth and child details' },
  { key: 'child_date_of_birth', label: 'Child date of birth', group: 'Birth and child details', hint: 'DD/MM/YYYY' },
  { key: 'child_sex', label: 'Child sex', group: 'Birth and child details' },
  { key: 'birth_weight', label: 'Birth weight', group: 'Birth and child details', hint: 'Record the value and unit shown on the card.' },
  { key: 'birth_details', label: 'Birth details', group: 'Birth and child details', multiline: true },
  { key: 'breastfeeding_guidance', label: 'Breastfeeding guidance', group: 'Child services', multiline: true },
  { key: 'immunisation_history', label: 'Immunisation history', group: 'Child services', multiline: true, hint: 'Add vaccine, dose and date as recorded.' },
  { key: 'nutrition_services', label: 'Nutrition services', group: 'Child services', multiline: true },
  { key: 'follow_up_records', label: 'Follow-up records', group: 'Follow-up', multiline: true, hint: 'Add follow-up date, action and outcome.' },
]
const CHILD_FIELDS: FieldSpec[] = [
  { key: 'card_number', label: 'MCP card number', group: 'Child details' },
  { key: 'child_name', label: 'Child name', group: 'Child details' },
  { key: 'mother_name', label: 'Mother or caregiver name', group: 'Child details' },
  { key: 'child_date_of_birth', label: 'Date of birth', group: 'Birth details', hint: 'DD/MM/YYYY' },
  { key: 'child_sex', label: 'Child sex', group: 'Birth details' },
  { key: 'birth_weight', label: 'Birth weight', group: 'Birth details', hint: 'Record the value and unit shown on the card.' },
  { key: 'birth_details', label: 'Birth details', group: 'Birth details', multiline: true },
  { key: 'breastfeeding_guidance', label: 'Breastfeeding guidance', group: 'Feeding and care', multiline: true },
  { key: 'immunisation_history', label: 'Immunisation history', group: 'Feeding and care', multiline: true, hint: 'Add vaccine, dose and date as recorded.' },
  { key: 'nutrition_services', label: 'Nutrition services', group: 'Feeding and care', multiline: true },
  { key: 'follow_up_records', label: 'Follow-up records', group: 'Follow-up', multiline: true, hint: 'Add follow-up date, action and outcome.' },
]

const fieldSets: Record<RecordType, FieldSpec[]> = {
  maternal: MATERNAL_FIELDS,
  child: CHILD_FIELDS,
}

function dateLabel(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function groupsFor(fields: FieldSpec[]) {
  return fields.reduce<Record<string, FieldSpec[]>>((groups, field) => {
    ;(groups[field.group] ||= []).push(field)
    return groups
  }, {})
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
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState('')
  const [ocrText, setOcrText] = useState('')
  const [ocrLanguage, setOcrLanguage] = useState<string>('auto')
  const [pregnancies, setPregnancies] = useState<PregnancyOption[]>([])
  const cameraRef = useRef<HTMLInputElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(() => cards.find((item) => item.id === selectedId) || null, [cards, selectedId])
  const fields = draft ? fieldSets[draft.record_type] : []
  const groups = useMemo(() => groupsFor(fields), [draft?.record_type])
  const populated = draft ? fields.filter((field) => (draft.data[field.key] || '').trim()) : []
  const unverified = draft ? populated.filter((field) => !draft.verified_fields.includes(field.key)) : []
  const canEdit = guest || !readOnly
  const isLocal = guest

  useEffect(() => {
    let alive = true
    async function load() {
      setLoading(true)
      if (guest) {
        let previews: MCPRecord[] = []
        try {
          const stored = sessionStorage.getItem(GUEST_CARDS_KEY)
          const parsed = stored ? JSON.parse(stored) : []
          previews = Array.isArray(parsed)
            ? parsed.filter((row) => row && row.provenance === 'guest_preview' && ['maternal', 'child'].includes(row.record_type))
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
          centreId ? api<any>('/care?centre_id=' + encodeURIComponent(centreId)).catch(() => null) : Promise.resolve(null),
        ])
        if (!alive) return
        setCards(rows)
        setSelectedId((current) => (current && rows.some((row) => row.id === current) ? current : rows[0]?.id || ''))
        setPregnancies(care?.records || [])
      } catch (error: any) {
        if (alive) show('Could not load MCP cards', error.message, 'error')
      } finally {
        if (alive) setLoading(false)
      }
    }
    void load()
    return () => { alive = false }
  }, [centreId, guest])

  useEffect(() => {
    if (!guest || !guestPreviewLoaded) return
    try {
      if (cards.length) sessionStorage.setItem(GUEST_CARDS_KEY, JSON.stringify(cards))
      else sessionStorage.removeItem(GUEST_CARDS_KEY)
    } catch {
      // A private browsing mode may disable session storage; current-page preview still works.
    }
  }, [cards, guest, guestPreviewLoaded])

  useEffect(() => {
    if (guest) return
    try {
      sessionStorage.removeItem(GUEST_CARDS_KEY)
    } catch {}
    setGuestPreviewLoaded(false)
  }, [guest])

  useEffect(() => {
    if (!photo) {
      setPhotoUrl('')
      return
    }
    const url = URL.createObjectURL(photo)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  function resetPhoto() {
    setPhoto(null)
    setOcrText('')
    if (cameraRef.current) cameraRef.current.value = ''
    if (uploadRef.current) uploadRef.current.value = ''
  }

  function selectPhoto(file?: File) {
    if (!file) return
    const supported = ['image/jpeg', 'image/png', 'image/webp']
    if (!supported.includes(file.type)) {
      show('Choose a JPG, PNG or WEBP image', 'These formats can be previewed before extraction.', 'info')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      show('Image is too large', 'Choose an image smaller than 8 MB.', 'info')
      return
    }
    setPhoto(file)
    setOcrText('')
  }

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
      record_type: record.record_type,
      data: { ...record.data },
      verified_fields: [...record.verified_fields],
      linked_pregnancy_id: record.linked_pregnancy_id || '',
    })
    setWorkerConfirmed(false)
    resetPhoto()
  }

  function changeField(key: string, value: string) {
    setDraft((current) => current ? {
      ...current,
      data: { ...current.data, [key]: value },
      verified_fields: current.verified_fields.filter((field) => field !== key),
    } : current)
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

  async function runExtraction() {
    if (!photo || !draft) {
      show('Choose a card image first', 'Take a camera photo or upload a clear image.', 'info')
      return
    }
    if (!guest && !centreId) {
      show('Select an assigned centre', '', 'info')
      return
    }
    const body = new FormData()
    if (centreId) body.append('centre_id', String(centreId))
    body.append('record_type', draft.record_type)
    body.append('language', ocrLanguage)
    body.append('image', photo)
    setExtracting(true)
    try {
      const result = await api<{ suggestions: CardData; ocr_text: string; language_packs: string[]; language_mode?: 'dedicated_pack' | 'script_fallback'; image_retained: boolean; persistent?: boolean }>('/public/mcp-cards/extract', { method: 'POST', body })
      const suggested = result.suggestions || {}
      setDraft((current) => current ? {
        ...current,
        data: { ...current.data, ...suggested },
        verified_fields: current.verified_fields.filter((field) => !(field in suggested)),
      } : current)
      setOcrText(result.ocr_text || '')
      setWorkerConfirmed(false)
      const count = Object.keys(suggested).length
      const fallbackNote = result.language_mode === 'script_fallback'
        ? 'This language uses a related-script OCR model. Compare every character with the physical card before confirming.'
        : ''
      show(
        count ? 'Card text extracted for review' : 'Text captured for review',
        [count ? `${count} field suggestions need your confirmation.` : 'No labelled fields were identified. Use the scan text to enter details manually.', fallbackNote].filter(Boolean).join(' '),
        count ? 'success' : 'info',
      )
    } catch (error: any) {
      show('Could not extract card text', error.message, 'error')
    } finally {
      setExtracting(false)
    }
  }

  async function saveCard() {
    if (!draft || !centreId && !isLocal || busy) return
    if (unverified.length) {
      show('Review each populated field', `${unverified.length} field${unverified.length === 1 ? '' : 's'} still need confirmation.`, 'info')
      return
    }
    if (!workerConfirmed) {
      show(isLocal ? 'Confirm preview review' : 'Confirm worker verification', isLocal ? 'Confirm that you reviewed every populated field for this session preview.' : 'Confirm that you compared the record with the physical card and checked each field.', 'info')
      return
    }
    const payload = {
      centre_id: centreId || 1,
      record_type: draft.record_type,
      data: draft.data,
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
          card_number: draft.data.card_number || null,
          linked_pregnancy_id: draft.linked_pregnancy_id || null,
          data: { ...draft.data },
          verified_fields: [...draft.verified_fields],
          verified_by_name: 'Guest preview',
          verified_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          provenance: 'guest_preview',
        }
        setCards((current) => [result, ...current.filter((item) => item.id !== result.id)])
        show('Guest preview saved', 'This card is available in this browser session only. It is not an official worker-verified record.', 'success')
      } else {
        result = await api<MCPRecord>(draft.id ? `/mcp-cards/${draft.id}` : '/mcp-cards', {
          method: draft.id ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        })
        setCards((current) => [result, ...current.filter((item) => item.id !== result.id)])
        show('Digital MCP card saved', 'Worker verification and the update have been recorded.', 'success')
      }
      setSelectedId(result.id)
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
    setDraft(null)
    setWorkerConfirmed(false)
    resetPhoto()
  }

  const maternalCount = cards.filter((card) => card.record_type === 'maternal').length
  const childCount = cards.filter((card) => card.record_type === 'child').length
  const fieldLabels = (record: MCPRecord) => fieldSets[record.record_type]

  if (loading) return <div className="mcp-loading"><Spinner /><span>{tr('Loading digital cards')}</span></div>

  return (
    <div className="mcp-page">
      <section className="mcp-hero">
        <div className="mcp-hero-copy">
          <span className="mcp-kicker"><ShieldCheck size={14} /> {tr('MOTHER & CHILD PROTECTION')}</span>
          <h1>{tr('Digital MCP Card')}</h1>
          <p>{tr('Bring maternal and child health history into one verified digital record.')}</p>
          <div className="mcp-hero-meta">
            {guest ? <><span><Camera size={14} /> {tr('Guest OCR enabled')}</span><span><Printer size={14} /> {tr('Session preview and print')}</span></> : <><span><LockKeyhole size={14} /> {tr('Centre-scoped records')}</span><span><BadgeCheck size={14} /> {tr('Worker-confirmed before saving')}</span></>}
          </div>
        </div>
        <div className="mcp-hero-art" aria-hidden="true">
          <div className="mcp-art-orbit orbit-one" />
          <div className="mcp-art-orbit orbit-two" />
          <div className="mcp-art-card"><HeartPulse size={34} /><span>mcp</span><i /><i /><i /></div>
          <div className="mcp-art-baby"><Baby size={38} /></div>
          <div className="mcp-art-plus">+</div>
        </div>
        <div className="mcp-hero-actions">
          {canEdit ? (
            <>
              <span>{tr('Start a new digital card')}</span>
              <button className="mcp-hero-action maternal" onClick={() => newCard('maternal')}><HeartPulse size={18} /> {tr('Create maternal card')} <ChevronRight size={16} /></button>
              <button className="mcp-hero-action child" onClick={() => newCard('child')}><Baby size={18} /> {tr('Create child card')} <ChevronRight size={16} /></button>
            </>
          ) : (
            <>
              <span>{tr('Card entry and verification are completed by a field worker.')}</span>
              <button className="mcp-hero-action child" onClick={onFieldWorkerAccess}><UserRound size={18} /> {tr('Sign in as field worker')} <ChevronRight size={16} /></button>
            </>
          )}
        </div>
      </section>

      <section className="mcp-workflow-hint">
        <div><strong>{tr('Where to upload a physical MCP card')}</strong><p>{guest ? tr('Guest mode can capture, extract, edit and print a session-only preview without signing in. Official centre records still require a field worker to verify and save.') : canEdit ? tr('Choose Maternal or Child above. In the next screen, use Take photo or Upload image in the Source Document panel.') : tr('Open a field-worker account to capture a card, review extracted details and submit the worker verification.')}</p></div>
        <div className="mcp-workflow-steps"><span><Camera size={16} /> {tr('Capture')}</span><ChevronRight size={15}/><span><ScanLine size={16} /> {tr('Review')}</span><ChevronRight size={15}/><span><ShieldCheck size={16} /> {tr('Verify')}</span></div>
      </section>

      <section className="mcp-stat-grid">
        <article className="mcp-stat mcp-stat-primary"><span className="mcp-stat-icon"><ClipboardList /></span><small>{tr('Digital records')}</small><strong>{cards.length}</strong><span>{tr('Available in this workspace')}</span></article>
        <article className="mcp-stat"><span className="mcp-stat-icon"><UserRound /></span><small>{tr('Maternal records')}</small><strong>{maternalCount}</strong><span>{tr('Pregnancy and ANC history')}</span></article>
        <article className="mcp-stat"><span className="mcp-stat-icon"><Baby /></span><small>{tr('Child records')}</small><strong>{childCount}</strong><span>{tr('Birth and child services')}</span></article>
        <article className="mcp-stat"><span className="mcp-stat-icon"><ShieldCheck /></span><small>{tr('Verified records')}</small><strong>{cards.filter((card) => card.verified_at).length}</strong><span>{tr('Saved after worker review')}</span></article>
      </section>

      {!draft ? (
        <div className="mcp-workspace-grid">
          <section className="mcp-record-panel">
            <div className="mcp-section-heading">
              <div><span className="mcp-overline">{tr('RECORD LIBRARY')}</span><h2>{tr('Maternal and child cards')}</h2></div>
              <span className="mcp-record-count">{cards.length} {tr('records')}</span>
            </div>
            {cards.length ? (
              <div className="mcp-record-list">
                {cards.map((record) => (
                  <button key={record.id} className={'mcp-record-row ' + (selectedId === record.id ? 'active' : '')} onClick={() => setSelectedId(record.id)}>
                    <span className={'mcp-record-avatar ' + record.record_type}>{record.record_type === 'maternal' ? <HeartPulse /> : <Baby />}</span>
                    <span className="mcp-record-copy"><strong>{record.data.mother_name || record.data.child_name || tr(record.record_type === 'maternal' ? 'Maternal record' : 'Child record')}</strong><small>{record.card_number || record.data.child_name || record.data.mother_name || tr('Card number not entered')}</small><small>{record.centre_name || tr('Assigned centre')} · {dateLabel(record.updated_at)}</small></span>
                    <span className={'mcp-record-status ' + (record.provenance === 'guest_preview' ? 'preview' : '')}><CheckCircle2 size={15} /> {tr(record.provenance === 'guest_preview' ? 'Guest preview' : 'Verified')}</span>
                    <ChevronRight size={17} className="mcp-record-chevron" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="mcp-empty-list"><div className="mcp-empty-icon"><FilePlus2 size={26} /></div><h3>{tr('No digital cards yet')}</h3><p>{tr('Start with a maternal card or child card. Upload the physical card image in the next step.')}</p>{canEdit ? <div className="mcp-empty-actions"><button onClick={() => newCard('maternal')}><HeartPulse size={17}/>{tr('Maternal card')}</button><button onClick={() => newCard('child')}><Baby size={17}/>{tr('Child card')}</button></div> : <button className="mcp-primary-btn" onClick={onFieldWorkerAccess}>{tr('Sign in as field worker')}</button>}</div>
            )}
          </section>

          <section className="mcp-detail-panel">
            {selected ? (
              <>
                <div className="mcp-detail-top">
                  <div><span className="mcp-overline">{tr('DIGITAL RECORD')}</span><h2>{selected.data.mother_name || selected.data.child_name || tr('MCP Card')}</h2><p>{selected.card_number || tr('Card number not entered')} · {selected.centre_name || tr('Assigned centre')}</p></div>
                  <span className={'mcp-verified-pill ' + (selected.provenance === 'guest_preview' ? 'preview' : '')}><CheckCircle2 size={15} /> {tr(selected.provenance === 'guest_preview' ? 'Preview only' : 'Worker verified')}</span>
                </div>
                <div className="mcp-detail-facts">
                  <div><small>{tr('Record type')}</small><strong>{tr(selected.record_type === 'maternal' ? 'Maternal' : 'Child')}</strong></div>
                  <div><small>{tr('Last updated')}</small><strong>{dateLabel(selected.updated_at)}</strong></div>
                  <div><small>{tr('Verified by')}</small><strong>{selected.verified_by_name || tr('Field worker')}</strong></div>
                </div>
                {Object.entries(groupsFor(fieldLabels(selected))).map(([group, list]) => {
                  const values = list.filter((field) => selected.data[field.key])
                  if (!values.length) return null
                  return <section className="mcp-detail-group" key={group}><h3>{tr(group)}</h3><div className="mcp-detail-fields">{values.map((field) => <div key={field.key}><small>{tr(field.label)}</small><p>{selected.data[field.key]}</p></div>)}</div></section>
                })}
                {selected.linked_pregnancy_id && <div className="mcp-link-note"><Link2 size={16} /> {tr('Linked to maternal care register')}</div>}
                <div className="mcp-detail-actions"><button className="mcp-secondary-btn" onClick={() => window.print()}><Printer size={16} /> {tr('Print digital card')}</button>{canEdit && <button className="mcp-primary-btn" onClick={() => editCard(selected)}>{tr('Edit record')} <ChevronRight size={16} /></button>}</div>
                <div className="mcp-print-sheet">
                  <div className="mcp-print-header"><div><strong>PoshanSetu</strong><span>Digital Mother & Child Protection Card</span></div><span>{selected.record_type === 'maternal' ? 'Maternal health record' : 'Child health record'}</span></div>
                  <h1>{selected.data.mother_name || selected.data.child_name || 'Digital MCP Card'}</h1>
                  <p>Card: {selected.card_number || '—'} · Centre: {selected.centre_name || selected.centre_id}</p>
                  {Object.entries(groupsFor(fieldLabels(selected))).map(([group, list]) => {
                    const values = list.filter((field) => selected.data[field.key])
                    if (!values.length) return null
                    return <section key={group}><h2>{group}</h2><table><tbody>{values.map((field) => <tr key={field.key}><th>{field.label}</th><td>{selected.data[field.key]}</td></tr>)}</tbody></table></section>
                  })}
                  <p className="mcp-print-verification">{selected.provenance === 'guest_preview' ? 'Guest session preview. Not an official worker-verified record.' : `Worker verified by ${selected.verified_by_name || 'Field worker'} on ${dateLabel(selected.verified_at)}.`}</p>
                  <small>For continuity of care. This record does not replace clinical assessment or the original MCP card.</small>
                </div>
              </>
            ) : (
              <div className="mcp-detail-empty"><div className="mcp-empty-icon"><ScanLine size={28} /></div><span className="mcp-overline">{tr('DIGITAL MCP CARD')}</span><h2>{tr('A connected record for every stage')}</h2><p>{tr('Capture the physical card, review extracted details, then verify the information before it enters the digital register.')}</p><div className="mcp-process-list"><span><Camera /> {tr('Capture or upload')}</span><span><ScanLine /> {tr('Review extracted fields')}</span><span><ShieldCheck /> {tr('Worker confirms and saves')}</span><span><Printer /> {tr('Print when needed')}</span></div></div>
            )}
          </section>
        </div>
      ) : (
        <section className="mcp-editor">
          <div className="mcp-editor-heading">
            <button className="mcp-back-btn" onClick={cancelDraft}><ArrowLeft size={17} /> {tr('Back to card library')}</button>
            <div><span className="mcp-overline">{tr('DIGITAL CARD WORKFLOW')}</span><h2>{draft.id ? tr('Edit digital card') : tr('Create a digital card')}</h2><p>{tr('Capture the physical card, review every suggestion and confirm the final record.')}</p></div>
            <span className="mcp-type-pill">{draft.record_type === 'maternal' ? <HeartPulse size={15} /> : <Baby size={15} />}{tr(draft.record_type === 'maternal' ? 'Maternal' : 'Child')}</span>
          </div>
          <div className="mcp-stepbar"><div className="done"><span>01</span><strong>{tr('Capture')}</strong></div><i /><div className={photo ? 'done' : 'current'}><span>02</span><strong>{tr('Review')}</strong></div><i /><div className={workerConfirmed && !unverified.length ? 'done' : ''}><span>03</span><strong>{tr('Verify and save')}</strong></div></div>

          <div className="mcp-capture-layout">
            <section className="mcp-capture-card">
              <div className="mcp-card-heading"><div><span className="mcp-overline">{tr('SOURCE DOCUMENT')}</span><h3>{tr('Capture existing MCP card')}</h3></div><span className="mcp-upload-icon"><FileImage /></span></div>
              {photoUrl ? (
                <div className="mcp-image-preview"><img src={photoUrl} alt={tr('Uploaded MCP card preview')} /><button onClick={resetPhoto} aria-label={tr('Remove image')}><X size={16} /></button><span><Check size={14} /> {tr('Image ready for review')}</span></div>
              ) : (
                <div className="mcp-upload-drop"><span><Camera size={25} /></span><strong>{tr('Add a photo of the physical card')}</strong><p>{tr('Use the camera on a phone or select an existing image. JPG, PNG or WEBP up to 8 MB.')}</p><div className="mcp-upload-actions"><button onClick={() => cameraRef.current?.click()}><Camera size={16} /> {tr('Take photo')}</button><button onClick={() => uploadRef.current?.click()}><Upload size={16} /> {tr('Upload image')}</button></div></div>
              )}
              <input ref={cameraRef} className="mcp-hidden-file" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => selectPhoto(event.target.files?.[0])} />
              <input ref={uploadRef} className="mcp-hidden-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => selectPhoto(event.target.files?.[0])} />
              <label className="mcp-ocr-language"><span>{tr('Card language')}</span><select value={ocrLanguage} onChange={(event) => setOcrLanguage(event.target.value)}>{OCR_LANGUAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.value === 'auto' ? tr(option.label) : option.label}</option>)}</select></label>
              <small className="mcp-language-help">{tr('Dedicated OCR packs are used where available. Script-based options need closer manual checking, and the worker must confirm every populated field.')}</small>
              <button className="mcp-extract-btn" disabled={!photo || extracting || readOnly || (!guest && !centreId)} onClick={() => void runExtraction()}>{extracting ? <><Spinner /> {tr('Reading card image')}</> : <><ScanLine size={17} /> {tr('Extract text for review')}</>}</button>
              <div className="mcp-privacy-note"><LockKeyhole size={15} /><span>{tr('The uploaded image is processed in memory for OCR and is not retained. Extracted fields are suggestions and must be reviewed.')}</span></div>
              {!centreId && !guest && <p className="mcp-setup-warning">{tr('This field-worker account has no centre assigned. Ask the district administrator to assign a centre before saving an official record. Guest and image preview remain available.')}</p>}
              {guest && <p className="mcp-guest-note">{tr('No login is needed for camera capture, image upload, OCR extraction, editing or printing. Guest cards stay in this browser session. Official centre records require authenticated field-worker verification.')}</p>}
              {ocrText && <details className="mcp-ocr-text"><summary>{tr('View captured text')}</summary><pre>{ocrText}</pre></details>}
            </section>

            <section className="mcp-fields-card">
              <div className="mcp-card-heading"><div><span className="mcp-overline">{tr('REVIEW AND CORRECT')}</span><h3>{tr('Digital record details')}</h3><p>{tr('Every populated field must be checked against the physical card.')}</p></div><span className="mcp-field-count">{draft.verified_fields.length}/{populated.length} {tr('confirmed')}</span></div>
              {draft.record_type === 'maternal' && pregnancies.length > 0 && <label className="mcp-link-select"><span><Link2 size={15} /> {tr('Link to pregnancy record')}</span><select value={draft.linked_pregnancy_id} onChange={(event) => setDraft((current) => current ? { ...current, linked_pregnancy_id: event.target.value } : current)}><option value="">{tr('No linked pregnancy')}</option>{pregnancies.map((item) => <option key={item.id} value={item.id}>{item.code} · {tr('EDD')} {item.expected_on || '—'}</option>)}</select></label>}
              <div className="mcp-field-groups">
                {Object.entries(groups).map(([group, groupFields]) => <section className="mcp-field-group" key={group}><h4>{tr(group)}</h4><div className="mcp-input-grid">{groupFields.map((field) => {
                  const value = draft.data[field.key] || ''
                  const verified = draft.verified_fields.includes(field.key)
                  return <label className={'mcp-input-field ' + (field.multiline ? 'wide' : '')} key={field.key}><span>{tr(field.label)}</span>{field.multiline ? <textarea rows={3} value={value} placeholder={field.hint ? tr(field.hint) : ''} onChange={(event) => changeField(field.key, event.target.value)} /> : <input value={value} placeholder={field.hint ? tr(field.hint) : ''} onChange={(event) => changeField(field.key, event.target.value)} />}{value.trim() && <button type="button" className={'mcp-verify-field ' + (verified ? 'checked' : '')} onClick={() => toggleVerified(field.key, !verified)}><Check size={13} /> {tr(verified ? 'Confirmed' : 'Confirm this field')}</button>}</label>
                })}</div></section>)}
              </div>
              <div className="mcp-verification-box"><div className="mcp-verification-title"><ShieldCheck size={20} /><div><strong>{tr(isLocal ? 'Preview review' : 'Worker verification')}</strong><p>{tr(isLocal ? 'Review every populated field against the card. This guest preview is not an official verified health record.' : 'Compare the digital details with the physical card and confirm every populated field before saving.')}</p></div></div><label className="mcp-confirm-line"><input type="checkbox" checked={workerConfirmed} onChange={(event) => setWorkerConfirmed(event.target.checked)} disabled={unverified.length > 0} /><span>{tr(isLocal ? 'I have reviewed the populated fields for this guest preview. I understand this does not verify an official health record.' : 'I have checked the entered information against the physical MCP card and confirm it is ready to save.')}</span></label>{unverified.length > 0 && <small className="mcp-unverified-hint">{unverified.length} {tr('populated fields still need confirmation.')}</small>}</div>
              <div className="mcp-save-row"><button className="mcp-cancel-btn" onClick={cancelDraft}>{tr('Cancel')}</button><button className="mcp-primary-btn" disabled={!canEdit || busy || !populated.length || unverified.length > 0 || !workerConfirmed} onClick={() => void saveCard()}>{busy ? <><Spinner /> {tr('Saving verified record')}</> : <><ShieldCheck size={17} /> {tr('Verify and save card')}</>}</button></div>
            </section>
          </div>
        </section>
      )}

      <div className="mcp-footer-note"><ShieldCheck size={15} /> {tr(guest ? 'Guest scans and previews are temporary. PoshanSetu stores official centre records only after authenticated field-worker verification. The original physical card remains the source document.' : 'PoshanSetu stores only worker-confirmed details. The original physical card remains the source document.')}</div>
    </div>
  )
}

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  Camera,
  Upload,
  ScanLine,
  RotateCw,
  Trash2,
  Crop,
  Expand,
  X,
  Cloud,
  LockKeyhole,
  FilePlus2,
} from 'lucide-react'
import { tr } from '../lib/language'
import { type Page, type Kind, analyse } from '../lib/mcp'
import { importPages, onDevice, transformPage, MAX_PAGES, fileTypes, type Box } from '../lib/scan'
import { OCR_LANGUAGE_OPTIONS } from './ocrOptions'
type Props = {
  pages: Page[]
  setPages: (pages: Page[]) => void
  kind: Kind
  setWorking: (b: boolean) => void
  addNotes: (text: string) => void
}
export default function ScanPanel({ pages, setPages, kind, setWorking, addNotes }: Props) {
  const [index, setIndex] = useState(0),
    [lang, language] = useState('auto')
  const [progress, setProgress] = useState(''),
    [error, report] = useState(''),
    [zoom, setZoom] = useState(false)
  const [box, setBox] = useState<Box>(),
    [crop, setCrop] = useState(false)
  const drag = useRef<{ x: number; y: number } | undefined>(undefined),
    job = useRef<AbortController | null>(null)
  const camera = useRef<HTMLInputElement>(null),
    files = useRef<HTMLInputElement>(null)
  const current = pages[index],
    busy = !!progress
  const result = current ? analyse(current.lines, kind) : null
  useEffect(
    () => () => {
      job.current?.abort()
    },
    [],
  )
  function endCrop() {
    setCrop(false)
    setBox(undefined)
    drag.current = undefined
  }
  function go(i: number) {
    endCrop()
    setIndex(i)
    report('')
  }
  function remove() {
    if (!window.confirm(tr('Remove this page and its unconfirmed suggestions?'))) return
    setPages(pages.filter((_, i) => index !== i))
    go(Math.max(0, index - 1))
  }
  async function scan(action: 'add' | 'rotate' | 'crop' | 'retry' | 'server', chosen?: File[]) {
    if (job.current) return
    if (
      action === 'server' &&
      !window.confirm(tr('Send this page to your configured PoshanSetu server for text recognition?'))
    )
      return
    const controller = new AbortController(),
      signal = controller.signal
    job.current = controller
    setWorking(true)
    setProgress(tr('Preparing pages'))
    report('')
    let prepared = false
    try {
      let batch = [...pages]
      let ids = [index]
      if (chosen) {
        const added = await importPages(chosen, MAX_PAGES - pages.length, signal)
        ids = added.map((_, i) => pages.length + i)
        batch.push(...added)
      } else if (action === 'rotate' || action === 'crop') {
        const transformed = await transformPage(current, action === 'crop' ? box : undefined)
        batch[index] = transformed
      }
      signal.throwIfAborted()
      prepared = true
      go(ids[0])
      setPages(batch)
      await onDevice(
        batch,
        ids,
        lang,
        kind,
        signal,
        (n, pct) => {
          if (signal.aborted) return
          setIndex(n)
          setProgress(
            tr('Reading card image') + ' · ' + (n + 1) + ' / ' + batch.length + ' · ' + pct + '%',
          )
        },
        (i, p) => {
          if (signal.aborted) return
          batch = [...batch]
          batch[i] = p
          setPages(batch)
        },
        action === 'server',
      )
      if (!signal.aborted) setIndex(ids[0])
    } catch (e: any) {
      if (!signal.aborted) {
        const known = [
          'Use up to eight pages per card.',
          'Choose a non-empty file up to 16 MB.',
          'Use a JPG, PNG, WebP or PDF file.',
          'Image dimensions are too large.',
          'Reading timed out. Crop the page or scan on this device.',
          'Server reader unavailable. Use on-device scanning.',
          'Reader busy. Use on-device scanning or retry shortly.',
        ]
        report(
          tr(
            known.includes(e.message)
              ? e.message
              : !prepared
                ? 'Cannot open this file. Try another photo or an unlocked PDF.'
                : action === 'server'
                  ? 'Server reader unavailable. Use on-device scanning.'
                  : 'Reader unavailable. Reconnect and retry or enter details manually.',
          ),
        )
      }
    } finally {
      if (job.current === controller) {
        job.current = null
        setWorking(false)
        setProgress('')
      }
    }
  }
  function capture(list: FileList | null) {
    if (list?.length) void scan('add', Array.from(list))
  }
  function stop() {
    job.current?.abort()
    job.current = null
    setProgress('')
    setWorking(false)
    report(tr('Reading stopped. Retry this page when ready.'))
  }
  function point(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (n: number) => Math.max(0, Math.min(1, n))
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!crop) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = point(e)
    setBox(undefined)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const a = drag.current
    if (!a || !crop) return
    const b = point(e)
    setBox({
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x),
      h: Math.abs(a.y - b.y),
    })
  }
  return (
    <section className="mcp-capture-card scan">
      <div className="mcp-card-heading">
        <div>
          <span className="mcp-overline">{tr('SOURCE DOCUMENT')}</span>
          <h3>{tr('Capture existing MCP card')}</h3>
        </div>
        <ScanLine color="#087765" />
      </div>
      <label className="mcp-ocr-language">
        <span>{tr('Card language')}</span>
        <select disabled={busy} value={lang} onChange={(e) => language(e.target.value)}>
          {OCR_LANGUAGE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.value === 'auto' ? tr(o.label) : o.label.split(' · ')[0]}
            </option>
          ))}
        </select>
      </label>
      {OCR_LANGUAGE_OPTIONS.find((o) => o.value === lang)?.label.includes('script fallback') && (
        <p className="scan-alert">{tr('Related script model. Check every character.')}</p>
      )}
      <div
        className="scan-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (!busy) capture(e.dataTransfer.files)
        }}
      >
        {!current && (
          <>
            <FilePlus2 size={30} />
            <strong>{tr('Add the front and back')}</strong>
            <small>{tr('JPG, PNG, WebP or PDF · 16 MB per file · 8 pages')}</small>
          </>
        )}
        <div className="scan-buttons">
          <button disabled={busy || pages.length >= MAX_PAGES} onClick={() => camera.current?.click()}>
            <Camera size={16} />
            {tr('Take photo')}
          </button>
          <button disabled={busy || pages.length >= MAX_PAGES} onClick={() => files.current?.click()}>
            <Upload size={16} />
            {tr(current ? 'Add pages' : 'Upload card')}
          </button>
        </div>
      </div>
      <input
        hidden
        ref={camera}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(e) => {
          capture(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        hidden
        ref={files}
        type="file"
        accept={fileTypes}
        multiple
        onChange={(e) => {
          capture(e.target.files)
          e.target.value = ''
        }}
      />
      {busy && (
        <div className="scan-progress" role="status">
          <div className="scan-track" />
          {progress} <button onClick={stop}>{tr('Stop')}</button>
        </div>
      )}
      {error && (
        <div className="scan-alert" role="alert">
          {error}
        </div>
      )}
      {current && (
        <>
          <div className="scan-buttons">
            {pages.map((p, i) => (
              <button key={i} disabled={busy} aria-pressed={i === index} onClick={() => go(i)}>
                {tr('Page')} {i + 1}
                {!busy && !p.lines.length ? ' !' : ''}
              </button>
            ))}
          </div>
          {crop && <small>{tr('Drag a box around the writing. Applying it replaces this page.')}</small>}
          <div className="scan-preview">
            <div
              className={'scan-img' + (crop ? ' cropping' : '')}
              onPointerDown={start}
              onPointerMove={move}
              onPointerCancel={() => (drag.current = undefined)}
              onPointerUp={(e) => {
                move(e)
                drag.current = undefined
              }}
            >
              <img draggable={false} src={current.image} alt={tr('Uploaded MCP card preview')} />
              {box && (
                <div
                  className="scan-box"
                  style={{
                    left: box.x * 100 + '%',
                    top: box.y * 100 + '%',
                    width: box.w * 100 + '%',
                    height: box.h * 100 + '%',
                  }}
                />
              )}
            </div>
          </div>
          <div className="scan-buttons">
            {crop ? (
              <>
                <button onClick={endCrop}>{tr('Cancel')}</button>
                <button
                  disabled={!box || box.w < 0.05 || box.h < 0.05 || busy}
                  onClick={() => void scan('crop')}
                >
                  {tr('Apply crop')}
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setZoom(true)} aria-label={tr('Enlarge')}>
                  <Expand size={16} />
                  {tr('Enlarge')}
                </button>
                <button disabled={busy} onClick={() => void scan('rotate')}>
                  <RotateCw size={16} />
                  {tr('Rotate')}
                </button>
                <button disabled={busy} onClick={() => setCrop(true)}>
                  <Crop size={16} />
                  {tr('Crop')}
                </button>
                <button disabled={busy} onClick={remove} aria-label={tr('Remove image')}>
                  <Trash2 size={16} />
                </button>
              </>
            )}
          </div>
          {zoom && (
            <div className="scan-zoom" role="dialog" aria-modal="true" onClick={() => setZoom(false)}>
              <button
                aria-label={tr('Close')}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setZoom(false)
                }}
              >
                <X />
              </button>
              <img src={current.image} alt={tr('Uploaded MCP card preview')} />
            </div>
          )}
          {!busy && !crop && (
            <>
              {(!current.lines.length || !result?.candidates.length) && (
                <p className="scan-alert">
                  {tr(
                    'No clear labelled values. Crop or rotate, try another language, or enter the details below.',
                  )}
                </p>
              )}
              <div className="scan-buttons">
                <button className="rescan" onClick={() => void scan('retry')}>
                  <ScanLine size={16} />
                  {tr('Read again')}
                </button>
                <button onClick={() => void scan('server')}>
                  <Cloud size={16} />
                  {tr('Try server reader')}
                </button>
              </div>
              {!!current.lines.length && (
                <details className="scan-raw">
                  <summary>{tr('View captured text')}</summary>
                  <pre>{current.lines.map((l) => l.text).join('\n')}</pre>
                </details>
              )}
              {!!result?.unmatched.length && (
                <details className="scan-raw">
                  <summary>
                    {tr('Unmatched lines')} ({result.unmatched.length})
                  </summary>
                  <small>{tr('Choose any line to copy it into Additional details for review.')}</small>
                  {result.unmatched.map((t, i) => (
                    <button key={i} onClick={() => addNotes(t)}>
                      + {t}
                    </button>
                  ))}
                </details>
              )}
            </>
          )}
        </>
      )}
      <div className="mcp-privacy-note">
        <LockKeyhole size={15} />
        <span>
          {tr(
            'Automatic scans run on this device. Only the optional server reader sends a page for extraction.',
          )}
        </span>
      </div>
    </section>
  )
}

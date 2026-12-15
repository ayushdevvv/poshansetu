import { createPortal } from 'react-dom'
import { useState, useEffect } from 'react'
import { Cloud, CloudOff, RefreshCw, X } from 'lucide-react'
import { flush, listWrites, retry, removeWrite, startSync, type Write } from '../lib/offline'
import { tr } from '../lib/language'
import { labels, roles } from '../lib/care'
import { useToast } from './Toast'
function Summary({ w }: { w: Write }) {
  const b = w.body
  const heading = w.path.startsWith('/care')
    ? labels[b.service || 'registration']
    : w.path.includes('referrals')
      ? 'Referral'
      : w.path.endsWith('measurements')
        ? 'Measurement'
        : 'Task'
  return (
    <>
      <strong>
        {tr(heading)} ·{' '}
        {b.code ||
          (w.latest?.code as string) ||
          b.child_id ||
          w.path.split('/')[w.path.endsWith('measurements') ? 3 : w.path.startsWith('/care') ? 2 : 3]}
      </strong>
      <p>
        {[
          b.performed_on || b.registered_on || b.measurement_date,
          b.weight_kg && b.weight_kg + ' ' + tr('kg'),
          b.height_cm && b.height_cm + ' ' + tr('cm'),
          b.note,
          b.facility_name,
          b.reason,
          b.outcome_note,
          b.status && tr(b.status),
          b.assigned_to && tr(roles[b.assigned_to]),
          b.due,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </>
  )
}
export function Sync() {
  const [writes, setWrites] = useState<Write[]>([]),
    [open, setOpen] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [busy, setBusy] = useState(false),
    [cached, setCached] = useState(false)
  const { show } = useToast()
  useEffect(() => {
    const update = () =>
      void listWrites()
        .then(setWrites)
        .catch(() => show('Storage unavailable', '', 'error'))
    const offline = () => setOnline(false)
    const stale = () => setCached(true)
    const back = () => {
      setOnline(true)
      setCached(false)
      window.dispatchEvent(new Event('recordschange'))
    }
    const clean = startSync()
    update()
    window.addEventListener('cachedview', stale)
    window.addEventListener('queuechange', update)
    window.addEventListener('online', back)
    window.addEventListener('offline', offline)
    return () => {
      clean()
      window.removeEventListener('cachedview', stale)
      window.removeEventListener('queuechange', update)
      window.removeEventListener('online', back)
      window.removeEventListener('offline', offline)
    }
  }, [])
  const conflicts = writes.filter((w) => w.error).length
  async function run(operation: () => Promise<void>) {
    setBusy(true)
    try {
      await operation()
      if (online) {
        setCached(false)
        window.dispatchEvent(new Event('recordschange'))
      }
    } catch {
      show('Could not sync', '', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        className={'sync-button ' + (conflicts || !online || cached ? 'attention' : '')}
        onClick={() => setOpen(true)}
      >
        {!online ? <CloudOff size={16} /> : <Cloud size={16} />}
        {tr(
          !online
            ? 'Offline'
            : conflicts
              ? 'Review changes'
              : writes.length
                ? 'Pending'
                : cached
                  ? 'Saved view'
                  : 'Synced',
        )}{' '}
        {writes.length || ''}
      </button>
      {open &&
        createPortal(
          <div className="modal-backdrop">
            <section className="modal-card sync-sheet" role="dialog">
              <div className="modal-head">
                <h2>{tr('Offline sync')}</h2>
                <button className="icon-button" onClick={() => setOpen(false)}>
                  <X size={18} />
                </button>
              </div>
              <p>{tr('Field changes sync automatically when this workspace is online.')}</p>
              <button
                className="button button-primary"
                disabled={!online || busy}
                onClick={() => run(() => flush())}
              >
                <RefreshCw size={15} className={busy ? 'spin' : ''} />
                {tr('Sync now')}
              </button>
              {!writes.length && <p>{tr('No pending changes')}</p>}
              {writes.map((w) => (
                <div key={w.request_id} className="queue-row">
                  <Summary w={w} />
                  {w.latest && (
                    <div className="guide">
                      <small>{tr('Latest server record')}</small>
                      <Summary w={{ ...w, body: w.latest }} />
                    </div>
                  )}
                  <small>
                    {new Date(w.at).toLocaleString()} · {tr(w.error ? 'Needs review' : 'Pending')}
                  </small>
                  {w.error && (
                    <>
                      <p className="warn">{tr(w.error)}</p>
                      <p>
                        {tr(
                          'Review the saved record. Discard this draft and enter the corrected details, or retry unchanged.',
                        )}
                      </p>
                      <div className="care-line">
                        <button
                          className="button button-secondary"
                          disabled={busy || !online}
                          onClick={() => run(() => retry(w))}
                        >
                          {tr('Try again')}
                        </button>
                        <button
                          className="button button-secondary"
                          disabled={busy}
                          onClick={() => {
                            if (confirm(tr('Discard this local change?'))) void run(() => removeWrite(w))
                          }}
                        >
                          {tr('Discard draft')}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </section>
          </div>,
          document.body,
        )}
    </>
  )
}

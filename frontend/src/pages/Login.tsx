import { tr } from '../lib/language'
import { FormEvent, useEffect, useState } from 'react'
import { LockKeyhole, X } from 'lucide-react'
import { api, setToken } from '../lib/api'
import { useToast } from '../components/Toast'
import { Button } from '../components/Feedback'
import type { User } from '../lib/types'
export default function Login({
  onLogin,
  onBack,
}: {
  onLogin: (user: User) => void
  onBack: () => void
}) {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [loading, setLoading] = useState(false)
  const { show } = useToast()
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onBack()
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [loading, onBack])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    try {
      const r = await api<{ access_token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      setToken(r.access_token)
      onLogin(r.user)
      show('Welcome to PoshanSetu', 'Your workspace is ready.')
    } catch (e: any) {
      show('Sign in failed', e.message, 'error')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div
      className="account-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onBack()
      }}
    >
      <section className="account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <header className="account-header">
          <h2 id="account-title">{tr('Welcome back')}</h2>
          <button className="icon-button" disabled={loading} onClick={onBack} aria-label={tr('Close')}>
            <X size={18} />
          </button>
        </header>
        <form className="account-form" onSubmit={submit}>
          <p>{tr('Sign in to open your assigned workspace and save authorised records.')}</p>
          <label htmlFor="account-email">{tr('Email address')}</label>
          <input
            id="account-email"
            type="email"
            autoFocus
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={tr('you@example.com')}
          />
          <label htmlFor="account-password">{tr('Password')}</label>
          <input
            id="account-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={tr('Your password')}
          />
          <div className="account-security-note">
            <LockKeyhole size={14} />{' '}
            {tr(
              'Accounts are assigned by your administrator. Fictional guest records are not transferred into official records.',
            )}
          </div>
          <div className="account-actions">
            <Button variant="secondary" onClick={onBack} disabled={loading}>
              {tr('Cancel')}
            </Button>
            <Button type="submit" loading={loading} disabled={!email.trim() || !password}>
              {tr('Sign in')}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}

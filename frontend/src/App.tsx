import { tr } from './lib/language'
import Landing from './Landing'
import { LanguageTools } from './lib/language'
import { useEffect, useState } from 'react'
import { HeartPulse, ArrowRight, ShieldCheck, Users, Activity, Map } from 'lucide-react'
import Login from './pages/Login'
import Workspace from './Workspace'
import { api, setToken, getToken, setProfile } from './lib/api'
import { setGuestRole, type GuestRole } from './lib/guest'
import { ToastProvider } from './components/Toast'
import { PageLoading } from './components/Feedback'
import type { User } from './lib/types'
function AppContent() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [guest, setGuest] = useState<GuestRole | null>(null),
    [login, setLogin] = useState(false)
  function explore(r: GuestRole) {
    setToken(null)
    setUser(null)
    setGuestRole(r)
    setGuest(r)
    setLogin(false)
    sessionStorage.setItem('poshan_guest', r)
  }
  function exit() {
    setToken(null)
    setUser(null)
    setGuestRole(null)
    setGuest(null)
    setLogin(false)
    sessionStorage.removeItem('poshan_guest')
  }
  useEffect(() => {
    let alive = true
    const unauthorized = () => {
      setUser(null)
      setLogin(true)
      setLoading(false)
    }
    const required = () => setLogin(true)
    window.addEventListener('poshan:unauthorized', unauthorized)
    window.addEventListener('poshan:signin-required', required)
    if (getToken()) {
      api<User>('/auth/me')
        .then((u) => {
          if (alive) setUser(u)
        })
        .catch(() => setToken(null))
        .finally(() => {
          if (alive) setLoading(false)
        })
    } else {
      const saved = sessionStorage.getItem('poshan_guest')
      if (saved === 'admin' || saved === 'worker' || saved === 'asha' || saved === 'anm') {
        setGuestRole(saved)
        setGuest(saved)
      }
      setLoading(false)
    }
    return () => {
      alive = false
      window.removeEventListener('poshan:unauthorized', unauthorized)
      window.removeEventListener('poshan:signin-required', required)
    }
  }, [])
  if (loading) return <PageLoading label={tr('Opening PoshanSetu')} />
  const modal = login ? (
    <Login
      onBack={() => setLogin(false)}
      onLogin={(u) => {
        setProfile(u)
        setGuestRole(null)
        setGuest(null)
        sessionStorage.removeItem('poshan_guest')
        setUser(u)
        setLogin(false)
      }}
    />
  ) : null
  if (user || guest) {
    const identity = user || {
      id: guest === 'admin' ? -1 : guest === 'worker' ? -2 : guest === 'asha' ? -3 : -4,
      email: '',
      full_name: 'Guest',
      role: guest!,
      centre_id: guest !== 'admin' ? 1 : null,
    }
    return (
      <>
        <Workspace
          key={identity.id}
          user={identity}
          guest={!!guest}
          onLogout={exit}
          onSignIn={() => setLogin(true)}
          onSwitch={explore}
        />
        {modal}
      </>
    )
  }
  return (
    <>
      <LanguageTools />
      <Landing
        onLaunch={() => explore('admin')}
        onWorker={() => explore('worker')}
        onLogin={() => setLogin(true)}
      />
      {modal}
    </>
  )
}
export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  )
}

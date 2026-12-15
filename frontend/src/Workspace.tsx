import Care from './pages/Care'
import { roles } from './lib/care'
import type { GuestRole } from './lib/guest'
import { Sync } from './components/Sync'
import { silence } from './components/Voice'
import { DistrictLab, modules } from './pages/DistrictLab'
import { tr, LanguageTools } from './lib/language'
import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Bell,
  BookOpenCheck,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Database,
  FileInput,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { api, setToken } from './lib/api'
import type { Action, Child, Overview, Referral, User } from './lib/types'
import AdminOverview from './pages/AdminOverview'
import WorkerWorkspace from './pages/WorkerWorkspace'
import {
  ActionCentre,
  ChildDirectory,
  DataTrust,
  DistrictData,
  ImportData,
  ModelReadiness,
  SimulationPage,
  TwinPage,
  UserAccess,
} from './pages/AdminTools'
import { useToast } from './components/Toast'
import { PageLoading } from './components/Feedback'

const adminNav = [
  ...modules.map((m) => ({ id: m[0], label: tr(m[1]), icon: Activity, group: tr('INTELLIGENCE') })),
  { id: 'overview', label: tr('Overview'), icon: LayoutDashboard, group: tr('WORKSPACE') },
  { id: 'trust', label: tr('Data Trust Lab'), icon: ShieldCheck, group: tr('INTELLIGENCE') },
  { id: 'children', label: tr('Growth register'), icon: Users, group: tr('INTELLIGENCE') },
  { id: 'actions', label: tr('Actions & referrals'), icon: ClipboardCheck, group: tr('OPERATIONS') },
  { id: 'twin', label: tr('District twin'), icon: Map, group: tr('OPERATIONS') },
  { id: 'simulation', label: tr('What if lab'), icon: ChartNoAxesCombined, group: tr('OPERATIONS') },
  { id: 'import', label: tr('Data imports'), icon: FileInput, group: tr('DATA') },
  { id: 'model', label: tr('Growth estimates'), icon: Activity, group: tr('DATA') },
  { id: 'district-data', label: tr('District data'), icon: Database, group: tr('DATA') },
  { id: 'access', label: tr('People & access'), icon: Users, group: tr('SETTINGS') },
]
export default function Workspace({
  user,
  onLogout,
  guest = false,
  onSignIn,
  onSwitch,
}: {
  user: User
  onLogout: () => void
  guest?: boolean
  onSignIn: () => void
  onSwitch: (role: GuestRole) => void
}) {
  const special = ['asha', 'anm'].includes(user.role)
  const [page, setPage] = useState(special ? 'daily' : user.role === 'worker' ? 'worker' : 'overview'),
    [overview, setOverview] = useState<Overview | null>(null),
    [children, setChildren] = useState<Child[]>([]),
    [busy, setBusy] = useState(true),
    [failed, setFailed] = useState(false),
    [menuOpen, setMenuOpen] = useState(false),
    [actions, setActions] = useState<Action[]>([]),
    [referrals, setReferrals] = useState<Referral[]>([])
  const { show } = useToast()
  const [workerView, setWorkerView] = useState(false),
    [centreChoice, setCentreChoice] = useState('')
  const isWorker = special || user.role === 'worker' || workerView
  const workspaceRole = tr(roles[user.role])
  async function refresh() {
    if (isWorker) {
      return
    }
    try {
      setFailed(false)
      const [o, c, a, r] = await Promise.all([
        api<Overview>('/admin/overview'),
        api<Child[]>('/admin/children?limit=500'),
        api<Action[]>('/admin/actions'),
        api<Referral[]>('/admin/referrals'),
      ])
      setOverview(o)
      setChildren(c)
      setActions(a)
      setReferrals(r)
    } catch (e: any) {
      setFailed(true)
      show('Could not refresh the workspace', e.message, 'error')
      throw e
    }
  }
  useEffect(() => {
    let alive = true
    setBusy(true)
    ;(async () => {
      try {
        if (isWorker) {
          setPage(special ? 'daily' : 'worker')
        } else await refresh()
      } catch {
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [user.id])
  useEffect(() => {
    const update = () => void refresh().catch(() => {})
    window.addEventListener('recordschange', update)
    return () => window.removeEventListener('recordschange', update)
  }, [isWorker])
  const title = useMemo(
    () =>
      [
        ...adminNav,
        { id: 'care', label: tr('Maternal care') },
        { id: 'daily', label: tr('My assignments') },
        { id: 'worker', label: tr('My daily view') },
      ].find((x) => x.id === page)?.label || 'My daily view',
    [page],
  )
  const visibleNav = adminNav.filter((item) => {
    if (guest && ['access', 'import'].includes(item.id)) return false
    if (user.role !== 'admin' && (item.id === 'import' || item.id === 'access')) return false
    if (user.role === 'supervisor' && item.id === 'simulation') return false
    return true
  })
  const groups = visibleNav.reduce<Record<string, typeof adminNav>>((acc, item) => {
    acc[item.group] = [...(acc[item.group] || []), item]
    return acc
  }, {})
  function navigate(id: string) {
    silence()
    window.scrollTo(0, 0)
    setPage(id)
    setMenuOpen(false)
  }
  if (busy) return <PageLoading label={tr('Preparing your workspace')} />
  if (failed && !overview && !isWorker)
    return (
      <div className="page-loading">
        <strong>{tr('Could not open your workspace')}</strong>
        <button
          className="button button-primary"
          onClick={() => {
            setBusy(true)
            refresh()
              .catch(() => {})
              .finally(() => setBusy(false))
          }}
        >
          {tr('Try again')}
        </button>
        <button className="button button-secondary" onClick={onLogout}>
          {tr('Go back')}
        </button>
      </div>
    )
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark">
            <HeartPulse size={20} />
          </span>
          <span>{tr('poshansetu')}</span>
          <button className="sidebar-close" onClick={() => setMenuOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switch">
          <span className="workspace-avatar">{special ? workspaceRole : isWorker ? 'AW' : 'DA'}</span>
          <span>
            <strong>
              {special
                ? workspaceRole
                : isWorker
                  ? tr('Anganwadi workspace')
                  : user.role === 'cdpo'
                    ? tr('Block workspace')
                    : tr('District workspace')}
            </strong>
            <small>
              {isWorker
                ? tr('Field team')
                : user.role === 'cdpo'
                  ? tr('Assigned block')
                  : user.role === 'district_officer'
                    ? tr('Assigned district')
                    : tr('Administrator access')}
            </small>
          </span>
          <ChevronDown size={15} />
        </div>
        <nav className="side-nav">
          {special && (
            <button
              className={'nav-item ' + (page === 'daily' ? 'selected' : '')}
              onClick={() => navigate('daily')}
            >
              <ClipboardCheck size={18} />
              {tr('My assignments')}
            </button>
          )}
          <button
            className={'nav-item ' + (page === 'care' ? 'selected' : '')}
            onClick={() => navigate('care')}
          >
            <HeartPulse size={18} />
            {tr('Maternal care')}
          </button>
          {special ? null : isWorker ? (
            <>
              <div className="nav-label">{tr('MY WORKSPACE')}</div>
              <button
                className={`nav-item ${page === 'worker' ? 'selected' : ''}`}
                onClick={() => navigate('worker')}
              >
                <BookOpenCheck size={17} />
                {tr('My daily view')}
              </button>
              {modules.map((m) => (
                <button
                  key={m[0]}
                  className={`nav-item ${page === m[0] ? 'selected' : ''}`}
                  onClick={() => navigate(m[0])}
                >
                  <Activity size={17} />
                  {tr(m[1])}
                </button>
              ))}
            </>
          ) : (
            Object.entries(groups).map(([group, items]) => (
              <div key={group}>
                <div className="nav-label">{group}</div>
                {items.map((item) => (
                  <button
                    key={item.id}
                    className={`nav-item ${page === item.id ? 'selected' : ''}`}
                    onClick={() => navigate(item.id)}
                  >
                    <item.icon size={17} />
                    {item.label}
                    {item.id === 'actions' && actions.length > 0 && (
                      <span className="nav-count">{actions.length}</span>
                    )}
                  </button>
                ))}
              </div>
            ))
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-mini">
            <ShieldCheck size={16} />
            <span>
              <strong>{tr('Privacy by design')}</strong>
              <small>{tr('Minimum necessary information')}</small>
            </span>
          </div>
          <button
            className="nav-item"
            onClick={() =>
              show(
                'Help and support',
                'Contact your project administrator for account or data support.',
                'info',
              )
            }
          >
            <CircleHelp size={17} />
            {tr('Help & support')}
          </button>
          <button className="nav-item" onClick={onLogout}>
            <LogOut size={17} />
            {guest ? tr('Exit workspace') : tr('Sign out')}
          </button>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMenuOpen(true)}>
            <Menu size={20} />
          </button>
          <div className="breadcrumb">
            <span>{tr('PoshanSetu')}</span>
            <span>/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <LanguageTools />
            {!guest && <Sync />}
            {!guest && user.role === 'admin' && (
              <button
                className="button button-secondary"
                onClick={() => {
                  setWorkerView(!workerView)
                  setCentreChoice(String(overview?.centres[0]?.id || ''))
                  setPage(workerView ? 'overview' : 'worker')
                }}
              >
                {workerView ? tr('District workspace') : tr('Anganwadi workspace')}
              </button>
            )}
            <span className="topbar-tag">
              <span className="pulse-dot" />
              {guest ? tr('Guest workspace') : tr('Workspace active')}
            </span>
            <button
              className="icon-button"
              title={tr('Notifications')}
              onClick={() => navigate(special ? 'daily' : isWorker ? 'worker' : 'actions')}
            >
              <Bell size={18} />
            </button>
            <div className="user-menu">
              <span className="user-avatar">
                {user.full_name
                  ?.split(' ')
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join('') || 'PS'}
              </span>
              <span>
                <strong>{tr(user.full_name)}</strong>
                <small>{workspaceRole}</small>
              </span>
              <button className="icon-button" onClick={onLogout}>
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </header>
        <main className="main-content">
          {guest && (
            <div className="guest-banner">
              <div>
                <strong>{tr('Explore freely')}</strong>
                <p>{tr('Fictional records stay on this device.')}</p>
              </div>
              <select
                className="switch-role"
                aria-label={tr('Switch view')}
                value={user.role}
                onChange={(e) => {
                  silence()
                  onSwitch(e.target.value as GuestRole)
                }}
              >
                {['admin', 'worker', 'asha', 'anm'].map((r) => (
                  <option key={r} value={r}>
                    {tr(roles[r])}
                  </option>
                ))}
              </select>
              <button className="button button-primary" onClick={onSignIn}>
                {tr('Sign in')}
              </button>
            </div>
          )}
          {page === 'care' || page === 'daily' ? (
            <Care
              key={page}
              daily={page === 'daily'}
              user={user}
              centres={overview?.centres || []}
              startCentre={centreChoice}
            />
          ) : modules.some((m) => m[0] === page) ? (
            <DistrictLab
              key={page}
              page={page}
              worker={isWorker}
              centreId={centreChoice}
              guest={guest}
            />
          ) : isWorker ? (
            <>
              {workerView && (
                <label>
                  {tr('Assigned centre')}
                  <select value={centreChoice} onChange={(e) => setCentreChoice(e.target.value)}>
                    <option value="">{tr('Choose centre')}</option>
                    {overview?.centres.map((c) => (
                      <option key={c.id} value={c.id}>
                        {tr(c.name)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(!workerView || centreChoice) && (
                <WorkerWorkspace
                  openCare={() => navigate('care')}
                  key={centreChoice}
                  centreId={centreChoice}
                  onReload={refresh}
                />
              )}
            </>
          ) : (
            <>
              {page === 'overview' && <AdminOverview data={overview} onNavigate={navigate} />}
              {page === 'trust' && (
                <DataTrust
                  centres={overview?.centres || []}
                  onRefresh={refresh}
                  canRecalculate={user.role === 'admin' || user.role === 'supervisor'}
                />
              )}
              {page === 'children' && <ChildDirectory children={children} onReload={refresh} />}
              {page === 'actions' && (
                <ActionCentre actions={actions} referrals={referrals} onReload={refresh} />
              )}
              {page === 'twin' && <TwinPage centres={overview?.centres || []} />}
              {page === 'simulation' && <SimulationPage />}
              {page === 'import' && <ImportData onImported={refresh} />}
              {page === 'model' && <ModelReadiness />}
              {page === 'district-data' && <DistrictData />}
              {page === 'access' && <UserAccess centres={overview?.centres || []} />}
            </>
          )}
        </main>
        <footer className="app-footer">
          <span>{tr('PoshanSetu · Decision support, not clinical diagnosis')}</span>
          <span>{tr('Demo and imported records are labelled by source')}</span>
        </footer>
      </div>
      {menuOpen && (
        <button
          className="mobile-overlay"
          onClick={() => setMenuOpen(false)}
          aria-label={tr('Close menu')}
        />
      )}
    </div>
  )
}

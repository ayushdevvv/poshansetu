import Care from './pages/Care'
import { roles } from './lib/care'
import type { GuestRole } from './lib/guest'
import { Sync } from './components/Sync'
import { Dictate, silence } from './components/Voice'
import { DistrictLab } from './pages/DistrictLab'
import DistrictIntelligenceTwin from './pages/DistrictIntelligenceTwin'
import CentrePerformance from './pages/CentrePerformance'
import { tr, LanguageTools, SpeechLanguageTools } from './lib/language'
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
  UserAccess,
} from './pages/AdminTools'
import { useToast } from './components/Toast'
import { PageLoading } from './components/Feedback'

import {
  Landmark,
  HandHeart,
  Network,
  ChartSpline,
  DatabaseZap,
  Baby,
  HeartHandshake,
  CalendarCheck,
  BookHeart,
  ArrowRightLeft,
  PanelLeftOpen,
  LogIn,
  MapPinned,
  ScanHeart,
  IdCard,
  Hospital,
  Workflow,
} from 'lucide-react'
import { Brand } from './Landing'
import FieldScene from './components/FieldScene'
import DigitalMCPCard from './pages/DigitalMCPCard'
type Group = { label: string; icon: typeof Activity; panels: string[][] }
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
  const [page, setPage] = useState(''),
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
  const centres = overview?.centres || []
  const centre = centreChoice || String(user.centre_id || centres[0]?.id || '')
  const admin = user.role === 'admin' && !guest
  const district: Group[] = [
    { label: 'Overview', icon: LayoutDashboard, panels: [['overview', 'Overview']] },
    {
      label: 'What-if simulation',
      icon: Workflow,
      panels: [
        ...(user.role === 'supervisor' ? [] : [['simulation', 'District Intelligence Twin']]),
        ['resources', 'Resource Allocation'],
      ],
    },
    {
      label: 'Child health predictor',
      icon: ScanHeart,
      panels: [
        ['children', 'Growth register'],
        ['warning', 'Early Warning System'],
        ['timeline', 'Mother & Child Timeline'],
        ['model', 'Model details'],
      ],
    },
    {
      label: 'Data Trust Lab',
      icon: DatabaseZap,
      panels: [
        ['trust-lab', 'Data Trust Lab'],
        ['trust-checker', 'Data Quality Checker'],
        ['district-data', 'District data'],
        ...(admin ? [['import', 'Data imports']] : []),
      ],
    },
    { label: 'Digital MCP Card', icon: IdCard, panels: [['mcp-card', 'Digital MCP Card']] },
    {
      label: 'Care & referrals',
      icon: BookHeart,
      panels: [
        ['care', 'Maternal & Child Care'],
        ['actions', 'Actions'],
        ['referrals', 'Referrals'],
      ],
    },
    {
      label: 'Centres',
      icon: MapPinned,
      panels: [
        ['twin', 'District twin'],
        ['monitor', 'Government Monitoring'],
        ...(admin ? [['access', 'People & access']] : []),
      ],
    },
  ]
  const worker: Group[] = [
    { label: 'Daily tasks', icon: CalendarCheck, panels: [['daily', 'Daily tasks']] },
    { label: 'Actions', icon: ClipboardCheck, panels: [['actions', 'Actions']] },
    { label: 'Referrals', icon: HeartHandshake, panels: [['referrals', 'Referrals']] },
    { label: 'Child reports', icon: Baby, panels: [['reports', 'Child reports']] },
    { label: 'Maternal & Child Care', icon: BookHeart, panels: [['care', 'Maternal & Child Care']] },
    { label: 'Digital MCP Card', icon: IdCard, panels: [['mcp-card', 'Digital MCP Card']] },
  ]
  const groups = isWorker ? worker : district
  const group = groups.find((g) => g.panels.some((p) => p[0] === page)) || groups[0]
  const panel = group.panels.find((p) => p[0] === page)?.[0] || group.panels[0][0]
  useEffect(() => {
    const id = sessionStorage.getItem('ps-language-return')
    sessionStorage.removeItem('ps-language-return')
    if (id) {
      const [account, mode, tab, c] = id.split('|')
      if (account === String(user.id)) {
        setWorkerView(mode === 'worker' && admin)
        setCentreChoice(c)
        setPage(tab)
      }
    }
  }, [])
  useEffect(() => {
    const save = () =>
      sessionStorage.setItem(
        'ps-language-return',
        [user.id, isWorker ? 'worker' : 'district', panel, centreChoice].join('|'),
      )
    window.addEventListener('before-language', save)
    return () => window.removeEventListener('before-language', save)
  }, [panel, centreChoice, isWorker])
  useEffect(() => {
    let alive = true
    const update = () =>
      void refresh()
        .catch(() => {})
        .finally(() => {
          if (alive) setBusy(false)
        })
    update()
    window.addEventListener('recordschange', update)
    return () => {
      alive = false
      window.removeEventListener('recordschange', update)
    }
  }, [isWorker])
  function go(id: string) {
    silence()
    setPage(id)
    setMenuOpen(false)
    window.scrollTo(0, 0)
  }
  function switchSection(field: boolean) {
    go('')
    if (field === isWorker) return
    if (guest) onSwitch(field ? 'worker' : 'admin')
    else if (admin) setWorkerView(field)
  }
  function voiceNav(raw: string) {
    if (/brief|summary|सारांश|जानकारी|आढावा|ब्रीफिंग/i.test(raw)) {
      const listen = document.querySelector<HTMLButtonElement>('.briefing .listen')
      if (listen) listen.click()
      else show('Try speaking again', 'You can also type.', 'info')
      return
    }
    if (/report|child|बच्च|रिपोर्ट|अहवाल|बालक|मुला/i.test(raw)) go('reports')
    else if (/mcp|digital card|मातृ|माता|mother child protection/i.test(raw)) go('mcp-card')
    else if (/maternal|pregnan|गर्भ|मातृ|माता/i.test(raw)) go('care')
    else if (/refer|रेफ|संदर्भ/i.test(raw)) go('referrals')
    else if (/action|task|कार्य|काम/i.test(raw)) go('actions')
    else
      show(
        'Try speaking again',
        'Say briefing, child reports, maternal care or referrals in Daily tasks.',
        'info',
      )
  }
  if (busy) return <PageLoading label={tr('Preparing your workspace')} />
  if (!overview && !isWorker)
    return (
      <div className="page-loading">
        <strong>{tr('Could not open your workspace')}</strong>
        <button className="button button-primary" onClick={() => void refresh().catch(() => {})}>
          {tr('Try again')}
        </button>
        <button className="button button-secondary" onClick={onLogout}>
          {tr('Go back')}
        </button>
      </div>
    )
  const care = (
    <Care
      key={panel + centre}
      daily={panel === 'daily'}
      referralsOnly={panel === 'referrals'}
      user={user}
      centres={centres}
      startCentre={centre}
      fixedCentre={workerView}
      openChild={(id) => {
        if (isWorker) {
          sessionStorage.setItem('ps-report', String(id))
          go('reports')
        } else {
          sessionStorage.setItem('ps-district-child', String(id))
          go('children')
        }
      }}
    />
  )
  const mcpCard = (
    <DigitalMCPCard
      key={panel + centre}
      centreId={isWorker ? Number(centre) || undefined : undefined}
      guest={guest}
      readOnly={!guest && (!isWorker || !['worker', 'asha', 'anm'].includes(user.role))}
      onFieldWorkerAccess={() => (guest ? onSwitch('worker') : onSignIn())}
    />
  )
  const content = isWorker ? (
    panel === 'mcp-card' ? (
      mcpCard
    ) : panel === 'care' ? (
      care
    ) : (
      <WorkerWorkspace
        key={panel + centre}
        page={panel}
        readOnly={special}
        centreId={workerView ? centre : undefined}
        openCare={() => go('care')}
        go={go}
      />
    )
  ) : panel === 'mcp-card' ? (
    mcpCard
  ) : panel === 'overview' ? (
    <AdminOverview
      data={overview!}
      children={children}
      actions={actions}
      referrals={referrals}
      onNavigate={go}
    />
  ) : panel === 'trust-lab' ? (
    <DataTrust
      centres={centres}
      onRefresh={refresh}
      canRecalculate={['admin', 'supervisor'].includes(user.role)}
    />
  ) : panel === 'trust-checker' ? (
    <DistrictLab
      page="quality"
      children={children}
      actions={actions}
      referrals={referrals}
      centres={centres}
    />
  ) : panel === 'children' ? (
    <ChildDirectory children={children} onReload={refresh} />
  ) : panel === 'actions' ? (
    <ActionCentre actions={actions} referrals={referrals} onReload={refresh} view="actions" />
  ) : panel === 'referrals' ? (
    <ActionCentre actions={actions} referrals={referrals} onReload={refresh} view="referrals" />
  ) : panel === 'care' ? (
    care
  ) : panel === 'twin' ? (
    <CentrePerformance centres={centres} actions={actions} referrals={referrals} />
  ) : panel === 'simulation' ? (
    <DistrictIntelligenceTwin />
  ) : panel === 'resources' ? (
    <FieldScene />
  ) : panel === 'import' ? (
    <ImportData onImported={refresh} />
  ) : panel === 'model' ? (
    <ModelReadiness />
  ) : panel === 'district-data' ? (
    <DistrictData />
  ) : panel === 'access' ? (
    <UserAccess centres={centres} />
  ) : (
    <DistrictLab
      key={panel}
      page={panel}
      children={children}
      actions={actions}
      referrals={referrals}
      centres={centres}
    />
  )
  return (
    <div className={'ps-frame ' + (isWorker ? 'field' : 'district')}>
      {menuOpen && (
        <button className="ps-shade" aria-label={tr('Close menu')} onClick={() => setMenuOpen(false)} />
      )}
      <aside className={'ps-side ' + (menuOpen ? 'shown' : '')}>
        <div className="ps-row">
          <Brand />
          <button className="ps-mobile" aria-label={tr('Close menu')} onClick={() => setMenuOpen(false)}>
            <X />
          </button>
        </div>
        {guest || admin ? (
          <div className="ps-sections">
            <button aria-pressed={!isWorker} onClick={() => switchSection(false)}>
              <Landmark />
              {tr('District Authority')}
            </button>
            <button aria-pressed={isWorker} onClick={() => switchSection(true)}>
              <HandHeart />
              {tr('Worker')}
            </button>
          </div>
        ) : (
          <strong className="ps-assigned">{tr(isWorker ? 'Worker' : 'District Authority')}</strong>
        )}
        <small className="ps-caption">{tr(isWorker ? 'Field team' : 'District workspace')}</small>
        <nav className="ps-nav side-nav">
          {groups.map((g) => (
            <button
              key={g.label}
              aria-current={g === group ? 'page' : undefined}
              onClick={() => go(g.panels[0][0])}
            >
              <g.icon />
              {tr(g.label)}
            </button>
          ))}
        </nav>
        <div className="ps-account">
          <small>{guest ? tr('Guest workspace') : tr(user.full_name)}</small>
          <strong>{workspaceRole}</strong>
          <button
            onClick={() =>
              show(
                'Help and support',
                'Contact your project administrator for account or data support.',
                'info',
              )
            }
          >
            <CircleHelp />
            {tr('Help & support')}
          </button>
          <button
            onClick={() => {
              silence()
              if (guest) {
                try {
                  sessionStorage.removeItem('ps-guest-mcp-previews')
                } catch {}
              }
              onLogout()
            }}
          >
            <LogOut />
            {tr(guest ? 'Exit workspace' : 'Sign out')}
          </button>
        </div>
      </aside>
      <div className="ps-body">
        <header className="deskbar">
          <button className="ps-mobile" aria-label={tr('Open menu')} onClick={() => setMenuOpen(true)}>
            <Menu />
          </button>
          <strong>{tr(group.label)}</strong>
          <div className="ps-tools">
            {guest ? <span className="ps-source">{tr('Generated records')}</span> : <Sync />}
            <LanguageTools />
            <SpeechLanguageTools />
            <button
              className="icon-button ps-bell"
              title={tr('Notifications')}
              aria-label={tr('Notifications')}
              onClick={() => go(isWorker ? 'daily' : 'care')}
            >
              <Bell size={18} />
            </button>
            {guest && (
              <button className="ps-enter" onClick={onSignIn}>
                <LogIn size={16} />
                {tr('Sign in')}
              </button>
            )}
          </div>
        </header>
        <main className="ps-content">
          {isWorker && guest && (
            <div className="ps-role">
              <HandHeart size={18} />
              <select
                className="switch-role"
                aria-label={tr('Switch view')}
                value={user.role}
                onChange={(e) => {
                  silence()
                  onSwitch(e.target.value as GuestRole)
                }}
              >
                {['worker', 'asha', 'anm'].map((r) => (
                  <option key={r} value={r}>
                    {tr(roles[r])}
                  </option>
                ))}
              </select>
            </div>
          )}
          {workerView && (
            <label className="ps-role">
              {tr('Assigned centre')}
              <select value={centre} onChange={(e) => setCentreChoice(e.target.value)}>
                {centres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {tr(c.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {group.panels.length > 1 && (
            <div className="ps-tabs">
              {group.panels.map(([id, title]) => (
                <button key={id} aria-pressed={panel === id} onClick={() => go(id)}>
                  {tr(title)}
                </button>
              ))}
            </div>
          )}
          {failed && !isWorker && (
            <button className="listen" onClick={() => void refresh().catch(() => {})}>
              {tr('Try again')}
            </button>
          )}
          {isWorker && panel === 'daily' && (
            <div className="voice-nav">
              <Dictate label="Ask by voice" receive={voiceNav} translateToEnglish />
              <small>
                {tr('Say briefing, child reports, maternal care or referrals in Daily tasks.')}
              </small>
            </div>
          )}
          <div key={panel} className={'ps-screen view-' + panel}>
            {workerView && !centre ? tr('No centres yet') : content}
          </div>
          <footer>{tr('PoshanSetu · Decision support, not clinical diagnosis')}</footer>
        </main>
      </div>
    </div>
  )
}

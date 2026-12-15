import { tr } from './lib/language'
import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  Boxes,
  ClipboardCheck,
  FileCheck2,
  FileText,
  GitCompareArrows,
  LockKeyhole,
  Menu,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Target,
  X,
  Zap,
  Check,
  Search,
} from 'lucide-react'
import './landing.css'

type LandingProps = {
  onLaunch: () => void
  onWorker: () => void
  onLogin: () => void
}

const features = [
  {
    icon: FileCheck2,
    title: tr('Data Trust Lab'),
    text: 'Review measurement quality and centre confidence.',
  },
  {
    icon: ShieldAlert,
    title: tr('Growth monitoring'),
    text: 'Review child growth histories and experimental estimates.',
  },
  {
    icon: GitCompareArrows,
    title: tr('What if simulation'),
    text: 'Compare resource allocation scenarios.',
  },
  {
    icon: MessageSquare,
    title: tr('Referral coordination'),
    text: 'Track follow-ups and verified referral outcomes.',
  },
  {
    icon: ClipboardCheck,
    title: tr('District twin'),
    text: 'Explore centre coverage and operational needs.',
  },
  {
    icon: FileText,
    title: tr('Anganwadi workspace'),
    text: 'Record measurements and manage daily tasks.',
  },
]

const stats = [
  { value: '01', label: tr('District view') },
  { value: '02', label: tr('Worker view') },
  { value: '03', label: tr('Data quality') },
  { value: '04', label: tr('Referral tracking') },
]

function Landing(props: LandingProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(function watchScroll() {
    function handleScroll() {
      setScrolled(window.scrollY > 8)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll)
    return function cleanup() {
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  function goTo(id: string) {
    setMenuOpen(false)
    const element = document.getElementById(id)
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function toggleMenu() {
    setMenuOpen(!menuOpen)
  }

  function closeMenu() {
    setMenuOpen(false)
  }

  function goFeatures() {
    goTo('features')
  }
  function goTrust() {
    goTo('trust')
  }
  function goTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="lp">
      <header className={scrolled ? 'lp-nav lp-nav-scrolled' : 'lp-nav'}>
        <div className="lp-nav-inner">
          <button className="lp-brand" onClick={goTop} type="button">
            <span className="lp-brand-mark">{tr('P')}</span>
            <span className="lp-brand-text">
              <strong>{tr('PoshanSetu')}</strong>
              <small>{tr('NUTRITION INTELLIGENCE')}</small>
            </span>
          </button>
          <nav className="lp-nav-links">
            <button type="button" onClick={goFeatures}>
              {tr('Features')}
            </button>
            <button type="button" onClick={goTrust}>
              {tr('Why it works')}
            </button>
          </nav>
          <div className="lp-nav-right">
            <button className="lp-btn lp-btn-outline" onClick={props.onLogin}>
              {tr('Sign in')}
            </button>
            <button className="lp-btn lp-btn-primary" type="button" onClick={props.onLaunch}>
              {tr('Start now')}
              <ArrowRight size={15} />
            </button>
            <button className="lp-menu-btn" type="button" onClick={toggleMenu} aria-label={tr('Menu')}>
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="lp-mobile-menu">
            <button type="button" onClick={goFeatures}>
              {tr('Features')}
            </button>
            <button type="button" onClick={goTrust}>
              {tr('Why it works')}
            </button>
            <button type="button" className="lp-mobile-cta" onClick={props.onLaunch}>
              {tr('Start now')}
            </button>
            <button type="button" className="lp-mobile-close" onClick={closeMenu}>
              {tr('Close')}
            </button>
          </div>
        )}
      </header>

      <section className="lp-hero">
        <div className="lp-hero-grid" />
        <div className="lp-hero-inner">
          <div className="lp-hero-copy">
            <span className="lp-pill">
              <Zap size={13} /> {tr('Evidence first nutrition support')}
            </span>
            <h1>
              {tr('Better data.')}
              <span>{tr('Timely')}</span> {tr('care.')}
            </h1>
            <p>
              {tr(
                'Support Anganwadi teams with trustworthy growth records, timely follow-ups and district planning.',
              )}
            </p>
            <div className="lp-hero-actions">
              <button className="lp-btn lp-btn-primary lp-btn-lg" type="button" onClick={props.onLaunch}>
                {tr('Start now')}
                <ArrowRight size={16} />
              </button>
              <button className="lp-btn lp-btn-outline lp-btn-lg" type="button" onClick={props.onWorker}>
                {tr('Anganwadi workspace')}
              </button>
            </div>
            <div className="lp-hero-checks">
              <span>
                <Check size={14} /> {tr('No sign up needed')}
              </span>
              <span>
                <Check size={14} /> {tr('Guest records on this device')}
              </span>
              <span>
                <Check size={14} /> {tr('Human approved changes')}
              </span>
            </div>
          </div>

          <div className="lp-hero-visual">
            <div className="lp-mock">
              <div className="lp-mock-bar">
                <i />
                <i />
                <i />
                <span>{tr('Data Trust Lab')}</span>
              </div>
              <div className="lp-mock-body lp-mock-empty-body">
                <div className="lp-mock-source lp-mock-source-empty">
                  <small>{tr('YOUR WORKSPACE')}</small>
                  <div className="lp-empty-doc">
                    <FileText size={21} />
                    <div>
                      <strong>{tr('Review growth records')}</strong>
                      <span>{tr('Explore fictional child records')}</span>
                    </div>
                  </div>
                </div>
                <div className="lp-empty-result">
                  <div className="lp-empty-result-icon">
                    <FileCheck2 size={18} />
                  </div>
                  <div>
                    <strong>{tr('Growth records')}</strong>
                    <span>{tr('Review recent measurements')}</span>
                  </div>
                  <i>{tr('Preview')}</i>
                </div>
                <div className="lp-empty-result">
                  <div className="lp-empty-result-icon amber">
                    <GitCompareArrows size={18} />
                  </div>
                  <div>
                    <strong>{tr('Follow-ups')}</strong>
                    <span>{tr('Review assigned tasks')}</span>
                  </div>
                  <i>{tr('Preview')}</i>
                </div>
                <div className="lp-empty-result">
                  <div className="lp-empty-result-icon violet">
                    <ShieldAlert size={18} />
                  </div>
                  <div>
                    <strong>{tr('Referrals')}</strong>
                    <span>{tr('Track verified outcomes')}</span>
                  </div>
                  <i>{tr('Preview')}</i>
                </div>
                <div className="lp-mock-ready">
                  <span>
                    <Check size={13} /> {tr('Guest workspace')}
                  </span>
                  <span>{tr('No account required')}</span>
                </div>
              </div>
            </div>
            <div className="lp-float lp-float-a">
              <LockKeyhole size={16} />
              <span>{tr('Your district')}</span>
            </div>
            <div className="lp-float lp-float-b">
              <FileText size={16} />
              <span>{tr('Start with a centre')}</span>
            </div>
          </div>
        </div>

        <div className="lp-stats">
          {stats.map(function renderStat(item) {
            return (
              <div key={item.label}>
                <strong>{item.value}</strong>
                <span>{item.label}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="lp-section" id="features">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{tr('FEATURES')}</span>
          <h2>{tr('From reliable records to timely care')}</h2>
          <p>{tr('Tools for nutrition monitoring and district coordination.')}</p>
        </div>
        <div className="lp-feature-grid">
          {features.map(function renderFeature(item, index) {
            const Icon = item.icon
            return (
              <div className="lp-feature" key={item.title}>
                <div className="lp-feature-top">
                  <span className="lp-feature-icon">
                    <Icon size={20} />
                  </span>
                  <span className="lp-feature-num">0{index + 1}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{tr(item.text)}</p>
              </div>
            )
          })}
        </div>
      </section>

      <section className="lp-section" id="trust">
        <div className="lp-split">
          <div className="lp-split-copy">
            <span className="lp-eyebrow">{tr('WHY IT WORKS')}</span>
            <h2>{tr('Better information supports better decisions.')}</h2>
            <p>{tr('Review data quality and operational capacity separately.')}</p>
            <ul>
              <li>
                <Target size={16} /> {tr('Data quality and service capacity, measured apart')}
              </li>
              <li>
                <LockKeyhole size={16} /> {tr('Human review before care decisions')}
              </li>
              <li>
                <Boxes size={16} /> {tr('Simulations never change official records')}
              </li>
            </ul>
          </div>
          <div className="lp-gates lp-gates-empty">
            <div className="lp-gate">
              <div className="lp-gate-top">
                <Target size={18} />
                <strong>{tr('Data confidence')}</strong>
                <em>{tr('Based on records')}</em>
              </div>
              <p>{tr('Review the quality of recorded measurements.')}</p>
            </div>
            <div className="lp-gate">
              <div className="lp-gate-top">
                <Boxes size={18} />
                <strong>{tr('Service readiness')}</strong>
                <em>{tr('Based on service needs')}</em>
              </div>
              <p>{tr('Review follow-ups and available resources.')}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-cta">
        <div className="lp-cta-inner">
          <h2>{tr('Better data. Better care.')}</h2>
          <p>{tr('Explore all four workspaces with fictional records. No account is needed.')}</p>
          <button className="lp-btn lp-btn-white lp-btn-lg" type="button" onClick={props.onLaunch}>
            {tr('Start now')}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <span className="lp-footer-brand">
            <span className="lp-brand-mark small">{tr('P')}</span> {tr('PoshanSetu')}
          </span>
          <span>{tr('Evidence first nutrition support')}</span>
          <span>{tr('Decision support, not diagnosis.')}</span>
        </div>
      </footer>
    </div>
  )
}

export default Landing

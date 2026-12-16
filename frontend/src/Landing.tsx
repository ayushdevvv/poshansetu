import { HeartPulse, ArrowRight, ShieldCheck, Users, Activity, Map } from 'lucide-react'
import { tr } from './lib/language'
import './techfest-landing.css'

export function Brand() {
  return (
    <div className="ps-brand">
      <span>
        <HeartPulse size={22} />
      </span>
      {tr('PoshanSetu')}
    </div>
  )
}

const previewRows = [
  { icon: ShieldCheck, title: 'Data trust', text: 'Review measurement quality and centre confidence.' },
  { icon: Activity, title: 'Growth monitoring', text: 'Follow growth histories and review concerns.' },
  { icon: Users, title: 'Field operations', text: 'Coordinate visits and referral follow-up.' },
  { icon: Map, title: 'District planning', text: 'Explore centres and compare resource scenarios.' },
]

const features = [
  { title: 'Digital MCP Card', text: 'Scan a mother and child protection card, check the details and save them.' },
  { title: 'District Intelligence Twin', text: 'Test what-if scenarios before moving staff or supplies.' },
  { title: 'Data Trust Lab', text: 'Spot repeated, missing or unusual measurements.' },
  { title: 'Growth monitoring', text: 'See each child\u2019s history and raise concerns for review.' },
  { title: 'Care and referrals', text: 'Track maternal care, follow-ups and referral outcomes.' },
  { title: 'Voice and languages', text: 'Listen to tasks and dictate in Indian languages.' },
]

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
}
export default function Landing({
  onLaunch,
  onWorker,
  onLogin,
}: {
  onLaunch: () => void
  onWorker: () => void
  onLogin: () => void
}) {
  return (
    <div className="public-home">
      <header className="public-nav">
        <div className="brand">
          <span className="brand-mark">
            <HeartPulse size={22} />
          </span>
          poshansetu
        </div>
        <nav className="public-links">
          <button onClick={() => scrollToSection('product')}>Product</button>
          <button onClick={() => scrollToSection('features')}>Features</button>
        </nav>
        <button className="button button-secondary" onClick={onLogin}>
          Sign in
        </button>
      </header>
      <main className="public-main">
        <section className="public-hero" id="product">
          <div>
            <span className="eyebrow">NUTRITION INTELLIGENCE</span>
            <h1>
              Better data.
              <br />
              <em>Timely care.</em>
            </h1>
            <p>
              Make growth records trustworthy, identify follow-ups and coordinate nutrition services
              across your district.
            </p>
            <div className="button-row">
              <button className="button button-primary" onClick={onLaunch}>
                Explore workspace <ArrowRight size={18} />
              </button>
              <button className="button button-secondary" onClick={onWorker}>
                Anganwadi view
              </button>
            </div>
            <p className="public-note">
              <ShieldCheck size={17} /> No account needed to explore fictional sample records.
            </p>
          </div>
          <div className="public-preview">
            <div className="eyebrow">YOUR WORKSPACE</div>
            <h2>From insight to action</h2>
            {previewRows.map((x) => (
              <div className="preview-row" key={x.title}>
                <span>
                  <x.icon size={23} />
                </span>
                <div>
                  <strong>{x.title}</strong>
                  <p>{x.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="public-features" id="features">
          <h2>Features</h2>
          <div>
            {features.map((x) => (
              <article key={x.title}>
                <h3>{x.title}</h3>
                <p>{x.text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="public-footer">PoshanSetu · Decision support for nutrition teams</footer>
    </div>
  )
}

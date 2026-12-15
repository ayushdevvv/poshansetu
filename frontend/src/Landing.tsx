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

// Landing page copied from the Techfest release, unchanged.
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
        <button className="button button-secondary" onClick={onLogin}>
          Sign in
        </button>
      </header>
      <main className="public-main">
        <section className="public-hero">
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
      </main>
      <footer className="public-footer">PoshanSetu · Decision support for nutrition teams</footer>
    </div>
  )
}

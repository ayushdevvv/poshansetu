import {
  HeartPulse,
  ArrowUpRight,
  Landmark,
  HandHeart,
  LogIn,
  MapPin,
  UsersRound,
  ClipboardCheck,
  ChartSpline,
  Waypoints,
  AudioLines,
} from 'lucide-react'
import { LanguageTools, tr } from './lib/language'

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
    <div className="front-door">
      <header>
        <Brand />
        <div>
          <LanguageTools />
          <button className="ps-enter" onClick={onLogin}>
            <LogIn size={16} />
            {tr('Sign in')}
          </button>
        </div>
      </header>
      <main>
        <h1>{tr('Choose your workspace')}</h1>
        <p>{tr('Nutrition and care for mothers and children')}</p>
        <div className="two-doors">
          <button onClick={onLaunch}>
            <div>
              <Landmark />
              <ArrowUpRight />
            </div>
            <strong>{tr('District')}</strong>
            <span>
              <ChartSpline />
              {tr('Overview')} · {tr('What if simulation')}
            </span>
            <span>
              <Waypoints />
              {tr('Child health predictor')}
            </span>
            <span>
              <MapPin />
              {tr('Centres')} · {tr('About data')}
            </span>
          </button>
          <button onClick={onWorker}>
            <div>
              <HandHeart />
              <ArrowUpRight />
            </div>
            <strong>{tr('Worker')}</strong>
            <span>
              <ClipboardCheck />
              {tr('Daily tasks')} · {tr('Referrals')}
            </span>
            <span>
              <AudioLines />
              {tr('Child reports')} · {tr('Voice input')}
            </span>
            <span>
              <UsersRound />
              {tr('Maternal care')}
            </span>
          </button>
        </div>
        <small>
          {tr('Guest access uses generated records on this device. Sign in for assigned records.')}
        </small>
      </main>
    </div>
  )
}

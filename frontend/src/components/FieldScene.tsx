import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useState, useEffect, useMemo } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { api } from '../lib/api'
import { tr } from '../lib/language'
import { Button } from './Feedback'

type EventRow = {
  time: number
  worker: number | null
  phase: string
  home: number
  case: number
  urgent: boolean
}
type Trace = { workers: number; events: EventRow[]; engine: string }
type Point = [number, number]
const phases: Record<string, string> = {
  waiting: 'Waiting',
  outbound: 'Travelling',
  visit: 'Home visit',
  returning: 'Returning',
  available: 'Available',
  referral_queue: 'Referral queue',
  facility: 'Facility',
  resolved: 'Closed',
}
const hues = ['#057675', '#ba5237', '#64519d', '#ca852d', '#2e6099', '#983f69', '#5e801c', '#15637b']
const home = (i: number): Point => [-6.4 + (i % 4) * 4, i < 4 ? -4.4 : 4.4]
const base = (i: number): Point => [8 + (i % 3) * 0.62, (Math.floor(i / 3) - 1) * 0.72]
function pose(i: number, rows: EventRow[], time: number) {
  let k = rows.findIndex((e) => e.time > time)
  if (k < 0) k = rows.length
  const start = rows[k - 1],
    end = rows[k],
    origin = base(i)
  if (!start || start.phase === 'available')
    return { p: origin, phase: 'available', angle: 0, gait: 0, id: null }
  const target = home(start.home)
  const path: Point[] = [origin, [origin[0], 0], [target[0], 0], target]
  const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
  const len = path.slice(1).reduce((s, p, j) => s + dist(path[j], p), 0)
  const u = end ? Math.min(1, (time - start.time) / Math.max(0.00001, end.time - start.time)) : 1
  let remaining = len * (start.phase === 'outbound' ? u : start.phase === 'returning' ? 1 - u : 1)
  let p = target,
    angle = target[1] < 0 ? Math.PI : 0
  if (start.phase !== 'visit') {
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        b = path[j],
        d = dist(a, b)
      if (remaining <= d && d > 0) {
        p = [a[0] + ((b[0] - a[0]) * remaining) / d, a[1] + ((b[1] - a[1]) * remaining) / d]
        angle = Math.atan2(b[0] - a[0], b[1] - a[1]) + (start.phase === 'returning' ? Math.PI : 0)
        break
      }
      remaining -= d
    }
  }
  return {
    p,
    angle,
    phase: start.phase,
    id: start.case,
    gait: start.phase === 'visit' ? 0 : Math.sin(u * len * 3) * 0.55,
  }
}
function Walker({ i, state }: { i: number; state: ReturnType<typeof pose> }) {
  const { p, angle, gait } = state
  return (
    <group position={[p[0], 0, p[1]]} rotation={[0, angle, 0]} scale={0.94}>
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[0.21, 0.28, 0.67, 10]} />
        <meshStandardMaterial color={hues[i % 8]} />
      </mesh>
      <mesh position={[0, 1.4, 0.02]}>
        <sphereGeometry args={[0.21, 12, 12]} />
        <meshStandardMaterial color="#bb7952" />
      </mesh>
      <mesh position={[0, 1.48, -0.04]}>
        <sphereGeometry args={[0.216, 12, 12]} />
        <meshStandardMaterial color="#302820" />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <group position={[s * 0.124, 0.58, 0]} rotation={[s * gait, 0, 0]}>
            <mesh position={[0, -0.27, 0]}>
              <capsuleGeometry args={[0.078, 0.38, 4, 8]} />
              <meshStandardMaterial color="#273854" />
            </mesh>
            <mesh position={[0, -0.51, 0.04]}>
              <boxGeometry args={[0.17, 0.12, 0.26]} />
              <meshStandardMaterial color="#243249" />
            </mesh>
          </group>
          <group position={[s * 0.25, 1.12, 0]} rotation={[-s * gait, 0, s * 0.12]}>
            <mesh position={[0, -0.24, 0]}>
              <capsuleGeometry args={[0.072, 0.33, 4, 8]} />
              <meshStandardMaterial color={hues[i % 8]} />
            </mesh>
            <mesh position={[0, -0.49, 0]}>
              <sphereGeometry args={[0.08, 8, 8]} />
              <meshStandardMaterial color="#bb7952" />
            </mesh>
          </group>
        </group>
      ))}
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.44, 20]} />
        <meshBasicMaterial transparent opacity={0.21} color={hues[i % 8]} />
      </mesh>
    </group>
  )
}
export function supportsWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return !!gl
}
function Framing() {
  const { camera, size } = useThree()
  useEffect(() => {
    if (!('fov' in camera)) return
    camera.fov = Math.max(
      40,
      (Math.atan((12.5 * size.height) / Math.max(1, size.width) / 24) * 360) / Math.PI,
    )
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])
  return null
}
const homes = Array.from({ length: 8 }, (_, i) => home(i))
function Village({ states }: { states: ReturnType<typeof pose>[] }) {
  const webgl = useMemo(supportsWebGL, [])
  if (!webgl)
    return (
      <svg viewBox="-11 -7 22 14" className="flat-map">
        <rect x="-11" y="-7" width="22" height="14" fill="#dbeadb" />
        <path d="M -9 0 H10" stroke="#91a9a9" strokeWidth="1" />
        {homes.map(([x, z], i) => (
          <rect key={i} x={x - 1} y={z - 1 + (z > 0 ? 1 : -1)} width="2" height="2" fill="#ce7855" />
        ))}
        {states.map(({ p }, i) => (
          <circle key={i} cx={p[0]} cy={p[1]} r=".37" fill={hues[i % 8]} />
        ))}
      </svg>
    )
  return (
    <Canvas camera={{ position: [1, 16, 19], fov: 40 }} dpr={[1, 1.5]}>
      <Framing />
      <color attach="background" args={['#e3efe8']} />
      <ambientLight intensity={1.8} />
      <directionalLight position={[-7, 12, 8]} intensity={2.4} />
      <mesh position={[0, -0.2, 0]}>
        <boxGeometry args={[23, 0.4, 16]} />
        <meshStandardMaterial color="#bedabf" />
      </mesh>
      <mesh position={[0, 0.015, 0]}>
        <boxGeometry args={[22, 0.03, 1.55]} />
        <meshStandardMaterial color="#95a7ac" />
      </mesh>
      {homes.map(([x, z], i) => (
        <group key={i} position={[x, 0, 0]}>
          <mesh position={[0, 0.012, z / 2]}>
            <boxGeometry args={[0.88, 0.024, Math.abs(z) + 0.6]} />
            <meshStandardMaterial color="#dcd7bd" />
          </mesh>
          <group position={[0, 0, z + Math.sign(z) * 1.4]} rotation={[0, z > 0 ? Math.PI : 0, 0]}>
            <mesh position={[0, 0.77, 0]}>
              <boxGeometry args={[2.46, 1.54, 2]} />
              <meshStandardMaterial color="#fcf1d7" />
            </mesh>
            <mesh position={[0, 1.92, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[1.95, 1, 4]} />
              <meshStandardMaterial color={i % 2 ? '#b0634e' : '#407d81'} />
            </mesh>
            <mesh position={[0, 0.52, 1.01]}>
              <boxGeometry args={[0.58, 1.04, 0.05]} />
              <meshStandardMaterial color="#695142" />
            </mesh>
            <mesh position={[0.8, 0.9, 1.01]}>
              <boxGeometry args={[0.5, 0.55, 0.05]} />
              <meshStandardMaterial color="#81afba" />
            </mesh>
          </group>
          <group position={[-1.68, 0, z * 0.76]}>
            <mesh position={[0, 0.5, 0]}>
              <cylinderGeometry args={[0.09, 0.1, 1, 6]} />
              <meshStandardMaterial color="#92644b" />
            </mesh>
            <mesh position={[0, 1.28, 0]}>
              <icosahedronGeometry args={[0.61, 0]} />
              <meshStandardMaterial color="#559471" />
            </mesh>
          </group>
        </group>
      ))}
      <group position={[8, 0, -5.7]}>
        <mesh position={[0, 1, 0]}>
          <boxGeometry args={[3, 2, 3]} />
          <meshStandardMaterial color="#fafafa" />
        </mesh>
        <mesh position={[0, 2, 0]}>
          <boxGeometry args={[3.3, 0.28, 3.3]} />
          <meshStandardMaterial color="#314462" />
        </mesh>
        {[0, 1].map((i) => (
          <mesh key={i} position={[0, 1, -0.01 + 1.55]} rotation={[0, 0, (i * Math.PI) / 2]}>
            <boxGeometry args={[1.12, 0.28, 0.05]} />
            <meshStandardMaterial color="#138376" />
          </mesh>
        ))}
      </group>
      {states.map((s, i) => (
        <Walker key={i} i={i} state={s} />
      ))}
      <OrbitControls maxPolarAngle={1.4} minDistance={8} maxDistance={42} enablePan={false} />
    </Canvas>
  )
}
export function Playback({ trace }: { trace: Trace }) {
  const [playing, play] = useState(false),
    [clock, seek] = useState(0),
    [speed, setSpeed] = useState(0.5)
  const events = trace.events,
    end = events[events.length - 1]?.time || 1
  const tracks = useMemo(
    () => Array.from({ length: trace.workers }, (_, i) => events.filter((e) => e.worker === i)),
    [trace],
  )
  useEffect(() => {
    play(false)
    seek(0)
  }, [trace])
  useEffect(() => {
    if (!playing) return
    let id = 0,
      prev = performance.now()
    function frame(now: number) {
      const dt = Math.max(0, now - prev)
      prev = now
      seek((t) => Math.min(end, t + (dt * speed) / 1000))
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, end])
  useEffect(() => {
    if (clock >= end) play(false)
  }, [clock, end])
  const states = tracks.map((track, i) => pose(i, track, clock))
  const log = events.filter((e) => e.time <= clock)
  const count = (s: string) => log.filter((x) => x.phase === s).length
  return (
    <div className="playback">
      <div className="care-line spread">
        <strong>
          {tr('Day one')} · {trace.engine} · {tr('Baseline')}
        </strong>
        <small>
          {clock.toFixed(2)} / {end.toFixed(2)} {tr('h')}
        </small>
      </div>
      <div className="village">
        <Village states={states} />
      </div>
      <input
        aria-label={tr('Simulation time')}
        type="range"
        min={0}
        max={end}
        step=".001"
        value={clock}
        onChange={(e) => {
          play(false)
          seek(+e.target.value)
        }}
      />
      <div className="care-line">
        <Button
          onClick={() => {
            if (clock >= end) seek(0)
            play(!playing)
          }}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
          {tr(playing ? 'Pause' : 'Play simulation')}
        </Button>
        <button
          className="icon-button"
          aria-label={tr('Start again')}
          onClick={() => {
            play(false)
            seek(0)
          }}
        >
          <RotateCcw size={16} />
        </button>
        <select
          value={speed}
          aria-label={tr('Playback speed')}
          onChange={(e) => setSpeed(+e.target.value)}
        >
          {[0.1, 0.5, 1, 2, 5].map((s) => (
            <option key={s} value={s}>
              {s} {tr('hours per second')}
            </option>
          ))}
        </select>
      </div>
      <p>
        {tr('Waiting')} · {count('waiting') - count('outbound')}　{tr('Visits completed')} ·{' '}
        {count('available')}　{tr('Open referrals')} · {count('referral_queue') - count('resolved')}
      </p>
      <div className="care-line">
        {states.map((s, i) => (
          <span className="worker-pill" key={i}>
            <i style={{ background: hues[i % 8] }} />
            {i + 1} · {tr(phases[s.phase])} {s.id && '#' + s.id}
          </span>
        ))}
      </div>
      <div className="trace-log">
        {log
          .slice(-4)
          .reverse()
          .map((e, i) => (
            <div key={i}>
              {e.time.toFixed(2)} {tr('h')} · #{e.case} · {tr(phases[e.phase])}
              {e.worker !== null ? ' · ' + tr('Worker') + ' ' + (e.worker + 1) : ''}
            </div>
          ))}
      </div>
      <small>{tr('Simulated visits at schematic locations. No real addresses.')}</small>
    </div>
  )
}
// Deterministic, single-day resource queue for local guest playback without a server.
function localRun(workers: number, cases: number): Trace {
  const free = Array(workers).fill(0),
    events: EventRow[] = []
  let slot = 0
  for (let j = 0; j < cases; j++) {
    const arrival = 0.17 + (j * 9) / cases,
      worker = free.indexOf(Math.min(...free)),
      start = Math.max(free[worker], arrival)
    const emit = (phase: string, time: number, id: number | null) =>
      events.push({ case: j + 1, worker: id, home: j % 8, time, phase, urgent: false })
    emit('waiting', arrival, null)
    emit('outbound', start, worker)
    emit('visit', start + 0.5, worker)
    emit('returning', start + 1, worker)
    free[worker] = start + 1.5
    emit('available', free[worker], worker)
    if (j % 3 === 0) {
      emit('referral_queue', free[worker], null)
      slot = Math.max(slot, free[worker])
      emit('facility', slot, null)
      slot += 2
      emit('resolved', slot, null)
    }
  }
  return { workers, events: events.sort((a, b) => a.time - b.time), engine: tr('Local simulation') }
}
export default function FieldScene() {
  const [staff, setStaff] = useState(3),
    [cases, setCases] = useState(16),
    [trace, setTrace] = useState<Trace>(),
    [run, again] = useState(0),
    [busy, setBusy] = useState(true)
  useEffect(() => {
    let live = true
    setTrace(undefined)
    setBusy(true)
    api<Trace>('/public/simulation/trace', {
      method: 'POST',
      body: JSON.stringify({
        workers: staff,
        alerts_per_day: cases,
        horizon_days: 1,
        referral_rate: 0.35,
      }),
    })
      .then((t) => {
        if (live) setTrace(t)
      })
      .catch(() => {
        if (live) setTrace(localRun(staff, cases))
      })
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [run])
  return (
    <section className="panel">
      <h3>{tr('Field visit simulation')}</h3>
      <div className="care-line">
        <label>
          {tr('Available workers')} · {staff}
          <input
            type="range"
            disabled={busy}
            min={1}
            max={8}
            value={staff}
            onChange={(e) => {
              setStaff(+e.target.value)
              setTrace(undefined)
            }}
          />
        </label>
        <label>
          {tr('Cases')} · {cases}
          <input
            type="range"
            disabled={busy}
            min={4}
            max={40}
            value={cases}
            onChange={(e) => {
              setCases(+e.target.value)
              setTrace(undefined)
            }}
          />
        </label>
        <Button loading={busy} onClick={() => again((n) => n + 1)}>
          {tr('Run simulation')}
        </Button>
      </div>
      {trace && <Playback trace={trace} />}
    </section>
  )
}

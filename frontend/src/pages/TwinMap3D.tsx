import { Canvas, useFrame } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { supportsWebGL } from '../components/FieldScene'

const SITES: [string, number, number][] = [['AWC-001', -1.5, -3.6], ['AWC-042', -4.6, -1], ['PHC-01', 1.8, -1.8], ['AWC-108', 5, -1.6], ['RH-01', -2, 1.4], ['CHC-02', 1.4, 1.2], ['AWC-217', 2.8, 3.1]]
type State = { open: number; queue: number; active: number }
type P = { s?: State; zoom: number; flat: boolean; routes: boolean; heat: boolean; t: number }
type V = [number, number, number]

const Box = ({ p, a, c, r = 0 }: { p: V; a: V; c: string; r?: number }) => <mesh position={p} rotation={[0, r, 0]} castShadow receiveShadow><boxGeometry args={a} /><meshStandardMaterial color={c} /></mesh>
const Cyl = ({ p, a, c, n = 10 }: { p: V; a: V; c: string; n?: number }) => <mesh position={p} castShadow><cylinderGeometry args={[a[0], a[1], a[2], n]} /><meshStandardMaterial color={c} /></mesh>

const House = ({ x, z, k = 1, roof = '#b8694c' }: { x: number; z: number; k?: number; roof?: string }) => <group position={[x, 0, z]} scale={k}>
  <Box p={[0, 0.02, 0]} a={[0.72, 0.04, 0.62]} c="#d8d2c0" />
  <Box p={[0, 0.2, 0]} a={[0.52, 0.34, 0.4]} c="#f1e7d0" />
  <mesh position={[0, 0.48, 0]} scale={[1.2, 1, 0.95]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[0.39, 0.24, 4]} /><meshStandardMaterial color={roof} flatShading /></mesh>
  <Box p={[0, 0.13, 0.205]} a={[0.1, 0.19, 0.012]} c="#4f7f8c" />
  {[-0.17, 0.17].map(o => <Box key={o} p={[o, 0.23, 0.205]} a={[0.09, 0.09, 0.012]} c="#5d8ea0" />)}
  <Box p={[0.265, 0.23, 0]} a={[0.012, 0.09, 0.12]} c="#5d8ea0" />
</group>

const Facility = ({ x, z }: { x: number; z: number }) => <group position={[x, 0, z]}>
  <Box p={[0, 0.03, 0]} a={[1.7, 0.06, 1.3]} c="#d8d2c0" />
  <Box p={[0, 0.45, -0.1]} a={[1.2, 0.8, 0.7]} c="#f1e7d0" />
  <Box p={[0, 0.9, -0.1]} a={[1.34, 0.1, 0.84]} c="#4f7f9c" />
  <Box p={[0, 1.02, -0.1]} a={[1, 0.14, 0.55]} c="#6795ad" />
  <Box p={[0, 0.34, 0.36]} a={[0.55, 0.06, 0.3]} c="#4f7f9c" />
  <Box p={[0, 0.17, 0.262]} a={[0.2, 0.28, 0.02]} c="#3f6675" />
  {[-0.4, -0.2, 0.2, 0.4].flatMap(o => [0.25, 0.62].map(y => <Box key={o + '-' + y} p={[o, y, 0.262]} a={[0.11, 0.14, 0.02]} c="#5d8ea0" />))}
</group>

function Woman({ i, t, label }: { i: number; t: number; label: string }) {
  const body = useRef<Group>(null), legs = useRef<Group>(null), phase = useRef(i * 1.7), last = useRef(t)
  const saree = ['#0d7c66', '#c0567a', '#d98a2b', '#5a62a8'][i % 4]
  useFrame((_, dt) => {
    const g = body.current
    if (!g) return
    const moving = t !== last.current || g.userData.hold > 0
    g.userData.hold = t !== last.current ? 0.3 : Math.max(0, (g.userData.hold || 0) - dt)
    last.current = t
    if (moving) phase.current += dt
    const [, x, z] = SITES[i % SITES.length], u = phase.current * 0.7
    const f = (1 - Math.cos(u)) / 2, along = Math.min(1, f * 2), across = Math.max(0, f * 2 - 1)
    const px = x * (1 - along), pz = 0.12 + across * (i % 2 ? 3 : -3), nx = f < 0.5 ? px : 0.12, nz = f < 0.5 ? z + (0.12 - z) * along : pz
    const dx = nx - g.position.x, dz = nz - g.position.z
    if (Math.abs(dx) + Math.abs(dz) > 0.001) g.rotation.y = Math.atan2(dx, dz)
    g.position.set(nx, moving ? Math.abs(Math.sin(phase.current * 9)) * 0.03 : 0, nz)
    legs.current?.children.forEach((leg, k) => { leg.rotation.x = moving ? Math.sin(phase.current * 9 + k * Math.PI) * 0.6 : 0 })
  })
  return <group ref={body}>
    <group scale={1.25}>
      <group ref={legs}>{[-0.05, 0.05].map(o => <group key={o} position={[o, 0.16, 0]}><Box p={[0, -0.08, 0]} a={[0.045, 0.16, 0.05]} c="#a86f4d" /><Box p={[0, -0.155, 0.02]} a={[0.055, 0.025, 0.1]} c="#4a3226" /></group>)}</group>
      <Cyl p={[0, 0.23, 0]} a={[0.08, 0.15, 0.26]} c={saree} />
      <Cyl p={[0, 0.44, 0]} a={[0.065, 0.08, 0.18]} c={saree} />
      <mesh position={[0, 0.42, 0.07]} rotation={[0, 0, 0.7]}><boxGeometry args={[0.05, 0.27, 0.03]} /><meshStandardMaterial color="#f2c94c" /></mesh>
      {[-0.1, 0.1].map(o => <Box key={o} p={[o, 0.41, 0]} a={[0.035, 0.19, 0.04]} c="#a86f4d" />)}
      <mesh position={[0, 0.6, 0]} castShadow><sphereGeometry args={[0.075, 16, 16]} /><meshStandardMaterial color="#b97d58" /></mesh>
      <mesh position={[0, 0.63, -0.022]}><sphereGeometry args={[0.079, 16, 16]} /><meshStandardMaterial color="#231815" /></mesh>
      <mesh position={[0, 0.6, -0.1]}><sphereGeometry args={[0.042, 12, 12]} /><meshStandardMaterial color="#231815" /></mesh>
      <Box p={[0.14, 0.3, 0]} a={[0.05, 0.11, 0.12]} c="#6b4a2f" />
    </group>
    <Html position={[0, 1.05, 0]} center zIndexRange={[5, 0]}><span className="dit-badge">{label}</span></Html>
  </group>
}

export default function TwinMap3D({ s, zoom, flat, routes, heat, t }: P) {
  const scenery = useMemo(() => Array.from({ length: 170 }, (_, i) => ({ x: ((i * 4.37) % 13) - 6.5, z: ((i * 2.91) % 8.6) - 4.3, house: i % 4 === 0, i }))
    .filter(o => Math.abs(o.z) > 0.4 && Math.abs(o.x) > 0.4), [])
  if (!supportsWebGL()) return <p>3D view needs WebGL.</p>
  return <div className="dit-map"><Canvas key={String(flat)} shadows orthographic camera={{ position: flat ? [0, 14, 0.01] : [9, 9, 11], zoom: 34 }}>
    <Zoom zoom={zoom} />
    <ambientLight intensity={1.4} /><directionalLight position={[4, 9, 3]} intensity={1.5} castShadow />
    <Box p={[0, -0.25, 0]} a={[14, 0.5, 9.4]} c="#c4d4a2" />
    <Box p={[0, 0.01, 0]} a={[14, 0.03, 0.3]} c="#ece5d2" /><Box p={[0, 0.012, 0]} a={[0.3, 0.03, 9.4]} c="#ece5d2" />
    <Box p={[-3.6, 0.015, 2.2]} a={[2.6, 0.03, 1.6]} c="#8fc3cc" />
    {scenery.map(o => o.house ? <House key={o.i} x={o.x} z={o.z} k={0.8} roof={o.i % 3 ? '#b8694c' : '#5f8780'} />
      : <group key={o.i} position={[o.x, 0, o.z]}><Box p={[0, 0.12, 0]} a={[0.06, 0.24, 0.06]} c="#7a5b3c" /><mesh position={[0, 0.34, 0]} castShadow><icosahedronGeometry args={[0.18, 0]} /><meshStandardMaterial color={o.i % 2 ? '#5f8f4f' : '#82a863'} /></mesh></group>)}
    {SITES.map(([n, x, z]) => {
      const referral = /PHC|CHC|RH/.test(n), v = s ? Math.round((referral ? s.queue : s.open) / (referral ? 3 : 4)) : 0
      const c = !v ? '#08775a' : v > 20 ? '#b4303c' : '#d08a1e'
      return <group key={n}>
        {referral ? <Facility x={x} z={z} /> : <House x={x} z={z} k={1.6} roof="#4f7f9c" />}
        <mesh position={[x, 0.08, z]} rotation={[-Math.PI / 2, 0, 0]}><torusGeometry args={[referral ? 1 : 0.7, 0.035, 8, 40, v ? Math.PI * 1.5 : Math.PI * 2]} /><meshBasicMaterial color={c} /></mesh>
        {heat && v > 0 && <mesh position={[x, 0.05, z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.6 + Math.min(v, 40) / 40, 32]} /><meshBasicMaterial color={c} transparent opacity={0.3} /></mesh>}
        {routes && Array.from({ length: 9 }, (_, i) => { const f = (i / 9 + t * 3) % 1; return <Box key={i} p={[x * (1 - f), 0.06, z * (1 - f)]} a={[0.09, 0.03, 0.09]} c="#08775a" /> })}
        <Html position={[x, referral ? 1.4 : 1.1, z]} center zIndexRange={[5, 0]}><span className="dit-pin"><i style={{ background: c }} />{n}{v ? ` · ${v} ${referral ? 'queued' : 'waiting'}` : ''}</span></Html>
      </group>
    })}
    {s && ['ASHA', 'ANM', 'AWW', 'ASHA', 'ANM', 'AWW', 'ASHA'].map((label, i) => <Woman key={i} i={i} t={t} label={label} />)}
    {[0, 1, 2, 3, 4].flatMap(f => [0, 1, 2, 3, 4, 5].map(r => <Box key={f + '-' + r} p={[2.2 + f * 0.95, 0.04, -3.9 + r * 0.14]} a={[0.85, 0.05, 0.06]} c="#7f9f52" />))}
    <OrbitControls enableZoom={false} enableRotate={!flat} maxPolarAngle={1.25} />
  </Canvas></div>
}

function Zoom({ zoom }: { zoom: number }) {
  useFrame(({ camera, size }) => { camera.zoom = (Math.min(size.width / 15.5, size.height / 9.5)) * zoom; camera.updateProjectionMatrix() })
  return null
}

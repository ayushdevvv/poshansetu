import { Canvas, useFrame } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { supportsWebGL } from '../components/FieldScene'

const SITES: [string, number, number][] = [['AWC-001', -1.5, -3.6], ['AWC-042', -4.6, -1], ['PHC-01', 1.8, -1.8], ['AWC-108', 5, -1.6], ['RH-01', -2, 1.4], ['CHC-02', 1.4, 1.2], ['AWC-217', 2.8, 3.1]]
type State = { open: number; queue: number; active: number }
type P = { s?: State; zoom: number; flat: boolean; routes: boolean; heat: boolean; t: number }
type V = [number, number, number]

const Box = ({ p, a, c }: { p: V; a: V; c: string }) => <mesh position={p} castShadow receiveShadow><boxGeometry args={a} /><meshStandardMaterial color={c} /></mesh>
const House = ({ x, z, k = 1, roof = '#b8694c' }: { x: number; z: number; k?: number; roof?: string }) => <group position={[x, 0, z]} scale={k}>
  <Box p={[0, 0.17, 0]} a={[0.45, 0.34, 0.38]} c="#efe4cb" />
  <mesh position={[0, 0.48, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[0.39, 0.3, 4]} /><meshStandardMaterial color={roof} /></mesh>
</group>

function Worker({ i, t, label }: { i: number; t: number; label: string }) {
  const ref = useRef<Group>(null), now = useRef(t)
  now.current = t
  useFrame(() => {
    const [, x, z] = SITES[i], u = now.current * 24 + i
    const f = (1 - Math.cos(u)) / 2
    ref.current?.position.set(x * (1 - f) + Math.sin(u * 0.5) * f * 2, 0.05 + Math.abs(Math.sin(u * 8)) * 0.07, z * (1 - f) + 0.4 * f)
  })
  return <group ref={ref}>
    <mesh position={[0, 0.25, 0]} castShadow><capsuleGeometry args={[0.11, 0.2, 4, 10]} /><meshStandardMaterial color="#08775a" /></mesh>
    <mesh position={[0, 0.55, 0]}><sphereGeometry args={[0.1, 12, 12]} /><meshStandardMaterial color="#c98f6a" /></mesh>
    <Html position={[0, 0.9, 0]} center zIndexRange={[5, 0]}><span className="dit-badge">{label}</span></Html>
  </group>
}

export default function TwinMap3D({ s, zoom, flat, routes, heat, t }: P) {
  const scenery = useMemo(() => Array.from({ length: 170 }, (_, i) => ({ x: ((i * 4.37) % 13) - 6.5, z: ((i * 2.91) % 8.6) - 4.3, house: i % 4 === 0, i }))
    .filter(o => Math.abs(o.z) > 0.4 && Math.abs(o.x) > 0.4), [])
  if (!supportsWebGL()) return <p>3D view needs WebGL.</p>
  return <div className="dit-map"><Canvas key={String(flat)} shadows orthographic camera={{ position: flat ? [0, 14, 0.01] : [8, 9, 11], zoom: 34 }}>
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
        <House x={x} z={z} k={referral ? 1.9 : 1.4} roof={referral ? '#3f6f8c' : '#08775a'} />
        {heat && v > 0 && <mesh position={[x, 0.05, z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.6 + Math.min(v, 40) / 40, 32]} /><meshBasicMaterial color={c} transparent opacity={0.3} /></mesh>}
        {routes && Array.from({ length: 9 }, (_, i) => { const f = (i / 9 + t * 3) % 1; return <Box key={i} p={[x * (1 - f), 0.06, z * (1 - f)]} a={[0.09, 0.03, 0.09]} c="#08775a" /> })}
        <Html position={[x, referral ? 1.4 : 1.1, z]} center zIndexRange={[5, 0]}><span className="dit-pin"><i style={{ background: c }} />{n}{v ? ` · ${v} ${referral ? 'queued' : 'waiting'}` : ''}</span></Html>
      </group>
    })}
    {s && s.active > 0 && ['ASHA', 'ANM', 'AWW', 'Visit', 'ASHA'].map((label, i) => <Worker key={i} i={i} t={t} label={label} />)}
    <OrbitControls enableZoom={false} enableRotate={!flat} maxPolarAngle={1.25} />
  </Canvas></div>
}

function Zoom({ zoom }: { zoom: number }) {
  useFrame(({ camera, size }) => { camera.zoom = (size.width / 16) * zoom; camera.updateProjectionMatrix() })
  return null
}

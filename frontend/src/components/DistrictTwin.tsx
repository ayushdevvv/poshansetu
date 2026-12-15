import { tr } from '../lib/language'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Float, Text, ContactShadows } from '@react-three/drei'
import { useMemo } from 'react'
import type { Centre } from '../lib/types'

import { supportsWebGL } from './FieldScene'
function CentreNode({
  centre,
  selected,
  onSelect,
}: {
  centre: Centre
  selected: boolean
  onSelect: () => void
}) {
  const x = (centre.map_x - 50) / 3.8,
    z = (centre.map_y - 50) / 3.8
  const tone =
    centre.dcs === null
      ? '#a7ada8'
      : centre.dcs < 60
        ? '#c7775d'
        : centre.dcs < 75
          ? '#c5a45d'
          : '#4f927c'
  return (
    <Float speed={selected ? 1.8 : 0.8} floatIntensity={selected ? 0.24 : 0.08}>
      <group position={[x, 0, z]} onClick={onSelect}>
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.58, 0.7, 0.36, 7]} />
          <meshStandardMaterial color={selected ? '#1e443a' : tone} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.68, 0]}>
          <cylinderGeometry args={[0.34, 0.43, 0.68, 7]} />
          <meshStandardMaterial color={tone} roughness={0.55} />
        </mesh>
        <mesh position={[0, 1.16, 0]}>
          <sphereGeometry args={[0.24, 18, 18]} />
          <meshStandardMaterial color={tone} emissive={tone} emissiveIntensity={0.14} />
        </mesh>
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.9, 0.9, 0.035, 32]} />
          <meshStandardMaterial color={selected ? '#244d40' : '#d6ddd7'} transparent opacity={0.8} />
        </mesh>
      </group>
    </Float>
  )
}
function Scene({
  centres,
  selected,
  onSelect,
}: {
  centres: Centre[]
  selected: number | null
  onSelect: (id: number) => void
}) {
  const nodes = useMemo(
    () =>
      centres.map((c) => (
        <CentreNode key={c.id} centre={c} selected={selected === c.id} onSelect={() => onSelect(c.id)} />
      )),
    [centres, selected, onSelect],
  )
  return (
    <>
      <color attach="background" args={['#eef2ed']} />
      <ambientLight intensity={1.3} />
      <directionalLight position={[7, 10, 5]} intensity={2.1} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, 0]}>
        <planeGeometry args={[34, 22, 24, 16]} />
        <meshStandardMaterial color="#e4ebe3" roughness={1} />
      </mesh>
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh
          key={i}
          position={[-12 + i * 3.4, -0.14, -2 + (i % 2) * 3]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <boxGeometry args={[0.035, 15, 0.035]} />
          <meshStandardMaterial color="#cbd7ce" />
        </mesh>
      ))}
      {nodes}
      <ContactShadows position={[0, -0.18, 0]} opacity={0.23} scale={30} blur={2} />
      <OrbitControls
        enablePan
        enableZoom
        minDistance={8}
        maxDistance={30}
        maxPolarAngle={Math.PI / 2.05}
      />
    </>
  )
}
export default function DistrictTwin({
  centres,
  onSelect,
  selected,
}: {
  centres: Centre[]
  onSelect: (id: number) => void
  selected: number | null
}) {
  const canRender = useMemo(supportsWebGL, [])
  if (!canRender)
    return (
      <div className="flat-twin">
        {centres.map((c) => (
          <button key={c.id} onClick={() => onSelect(c.id)}>
            {tr(c.name)} · {c.dcs ?? '—'}
          </button>
        ))}
      </div>
    )
  return (
    <div className="twin-canvas">
      <Canvas camera={{ position: [12, 15, 20], fov: 42 }} dpr={[1, 1.6]}>
        <Scene centres={centres} selected={selected} onSelect={onSelect} />
      </Canvas>
      <div className="twin-legend">
        <span>
          <i className="dot good" /> {tr('Adequate')}
        </span>
        <span>
          <i className="dot watch" /> {tr('Watch')}
        </span>
        <span>
          <i className="dot risk" /> {tr('Support review')}
        </span>
        <span>
          <i className="dot neutral" /> {tr('Not calculated')}
        </span>
      </div>
      <div className="twin-note">
        {tr(
          'Schematic demonstration view. Marker positions are illustrative, not geographic coordinates.',
        )}
      </div>
    </div>
  )
}

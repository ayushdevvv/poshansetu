import { tr } from '../lib/language'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Float, Text, ContactShadows } from '@react-three/drei'
import { useMemo } from 'react'
import type { Centre } from '../lib/types'

function CentreNode({centre,selected,onSelect}:{centre:Centre;selected:boolean;onSelect:()=>void}){
 const x=(centre.map_x-50)/3.8, z=(centre.map_y-50)/3.8
 const tone=centre.dcs===null?'#a7ada8':centre.dcs<60?'#c7775d':centre.dcs<75?'#c5a45d':'#4f927c'
 return <Float speed={selected?1.8:.8} floatIntensity={selected ? .24 : .08}><group position={[x,0,z]} onClick={onSelect}><mesh position={[0,.18,0]}><cylinderGeometry args={[.58,.7,.36,7]}/><meshStandardMaterial color={selected?'#1e443a':tone} roughness={.7}/></mesh><mesh position={[0,.68,0]}><cylinderGeometry args={[.34,.43,.68,7]}/><meshStandardMaterial color={tone} roughness={.55}/></mesh><mesh position={[0,1.16,0]}><sphereGeometry args={[.24,18,18]}/><meshStandardMaterial color={tone} emissive={tone} emissiveIntensity={.14}/></mesh><mesh position={[0,.04,0]}><cylinderGeometry args={[.9,.9,.035,32]}/><meshStandardMaterial color={selected?'#244d40':'#d6ddd7'} transparent opacity={.8}/></mesh><Text position={[0,1.62,0]} fontSize={.24} color="#263a33" anchorX="center" maxWidth={3}>{centre.block}</Text></group></Float>
}
function Scene({centres,selected,onSelect}:{centres:Centre[];selected:number|null;onSelect:(id:number)=>void}){
 const nodes=useMemo(()=>centres.map(c=><CentreNode key={c.id} centre={c} selected={selected===c.id} onSelect={()=>onSelect(c.id)}/>),[centres,selected,onSelect])
 return <><color attach="background" args={['#eef2ed']}/><ambientLight intensity={1.3}/><directionalLight position={[7,10,5]} intensity={2.1}/><mesh rotation={[-Math.PI/2,0,0]} position={[0,-.2,0]}><planeGeometry args={[34,22,24,16]}/><meshStandardMaterial color="#e4ebe3" roughness={1}/></mesh>{Array.from({length:8}).map((_,i)=><mesh key={i} position={[-12+i*3.4,-.14,-2+(i%2)*3]} rotation={[-Math.PI/2,0,0]}><boxGeometry args={[.035,15,.035]}/><meshStandardMaterial color="#cbd7ce"/></mesh>)}{nodes}<ContactShadows position={[0,-.18,0]} opacity={.23} scale={30} blur={2}/><OrbitControls enablePan enableZoom minDistance={8} maxDistance={30} maxPolarAngle={Math.PI/2.05}/></>
}
export default function DistrictTwin({centres,onSelect,selected}:{centres:Centre[];onSelect:(id:number)=>void;selected:number|null}){
 return <div className="twin-canvas"><Canvas camera={{position:[12,15,20],fov:42}} dpr={[1,1.6]}><Scene centres={centres} selected={selected} onSelect={onSelect}/></Canvas><div className="twin-legend"><span><i className="dot good"/> {tr("Adequate")}</span><span><i className="dot watch"/> {tr("Watch")}</span><span><i className="dot risk"/> {tr("Support review")}</span><span><i className="dot neutral"/> {tr("Not calculated")}</span></div><div className="twin-note">{tr("Schematic demonstration view. Marker positions are illustrative, not geographic coordinates.")}</div></div>
}

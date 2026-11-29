import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { live } from '../../../timeOfDay.js'
import { GWANGHWAMUN, HALLS } from './gyeongbokLayout.js'

// [3. 개발 > 프론트엔드] 경복궁 야경 (11/30 · 광화문 야경 사진처럼) — 혜진 영화·드라마 구역
// 밤이 되면 전각 벽·기둥이 아래서 비춘 듯 따뜻하게 빛나고, 처마 밑 줄 조명과 광화문 석축이 환해져요.
// 낮엔 보이지 않아요 (투명도 0). 궁궐 배치(A 좌표) 기준 — HjGyeongbokPalace 그룹 안에 놓아요.
const WASH = new THREE.MeshBasicMaterial({ color: '#ffb766', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
const GATE_WASH = new THREE.MeshBasicMaterial({ color: '#ffd08a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
const EAVE = new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false })
const EAVE_ON = new THREE.Color('#ffd28a')

export default function PalaceNightGlow() {
  const { walls, eaves } = useMemo(() => {
    const walls = []
    const eaves = []
    for (const h of HALLS) {
      const base = h.base ?? 0.45
      walls.push({ p: [h.ax, base + h.h / 2, h.az], s: [h.w + 0.35, h.h + 0.1, h.d + 0.35] })
      for (const s of [-1, 1]) eaves.push({ p: [h.ax, base + h.h + 0.05, h.az + s * (h.d / 2 + 0.25)], s: [h.w * 0.92, 0.05, 0.05] })
    }
    return { walls, eaves }
  }, [])
  useFrame(() => {
    const n = THREE.MathUtils.clamp(live.stars * 1.5, 0, 1)
    WASH.opacity = n * 0.16
    GATE_WASH.opacity = n * 0.3
    EAVE.color.copy(EAVE_ON).multiplyScalar(n)
  })
  const g = GWANGHWAMUN
  return (
    <>
      <Instances geometry={GEO.box} material={WASH} items={walls} />
      <Instances geometry={GEO.box} material={EAVE} items={eaves} />
      {/* 광화문: 석축과 문루를 환하게 */}
      <mesh geometry={GEO.box} material={GATE_WASH} position={[0, 2.4, g.az]} scale={[g.width + 0.6, 4.8, g.depth + 0.8]} />
      <mesh geometry={GEO.box} material={WASH} position={[0, 6.2, g.az]} scale={[g.width * 0.7, 2.6, g.depth + 0.4]} />
    </>
  )
}

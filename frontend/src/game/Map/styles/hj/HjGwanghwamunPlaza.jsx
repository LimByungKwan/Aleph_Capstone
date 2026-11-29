import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO } from '../kit.jsx'
import { live } from '../../../timeOfDay.js'
import { build, canvasTex, seg } from './rideKit.js'

// [3. 개발 > 프론트엔드] 2026 광화문 광장 꾸미기 (11/30 · 혜진 현대 서울 — 사진 참고, 사람·글자 광고는 가상)
//  · 세종대왕 동상: 금빛 좌상(용상·책·뻗은 손) + 화강암 받침 "세종대왕" + 앞 혼천의
//  · 이순신 장군 동상: 높은 돌기둥 위 청동 입상(칼) + 앞 바닥 분수(HjModernSeoul Fountain)
//  · 잔디 가운데 물길(역사물길) · 밤엔 동상·받침 조명과 분홍 빛 바닥
//  · 움직이는 자동차·버스 (북쪽 가는 차는 동쪽 차로, 남쪽 가는 차는 서쪽 차로)
// 좌표: SEOUL_CENTER 기준 (+z 북쪽 = 광화문), 모두 HjModernSeoul 안에서 그려요.

const SEJONG_Z = 66
const YI_Z = -58
const GOLD = '#e0b54e'
const BRONZE = '#4a4436'
const GRANITE = '#d6d1c6'
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })
const METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25, emissive: '#ffcf7a', emissiveIntensity: 0 }) // 금빛·청동 (금속감을 낮춰 환경 반사 없이도 밝게)
const UPLIGHT = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
const PINK = new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false })
const CHANNEL_WATER = new THREE.MeshStandardMaterial({ color: '#7fb6d0', emissive: '#4fa8e0', emissiveIntensity: 0.1, roughness: 0.1, transparent: true, opacity: 0.85 })

// 세종대왕 (받침 바닥 = 0, 남쪽 -z를 바라봐요)
function sejongParts() {
  const p = [
    ['box', GRANITE, [0, 1.2, 0], null, [9.5, 2.4, 6.5]], // 아래 받침 (사다리꼴 느낌은 옆 경사판으로)
    ['box', '#cbc5b8', [0, 3.0, 0.2], null, [6.6, 1.3, 4.6]], // 위 받침
    ['box', '#b8b2a5', [0, 0.1, 0], null, [11, 0.2, 8]],
  ]
  for (const sx of [-1, 1]) p.push(['box', GRANITE, [sx * 5.0, 1.0, 0], [0, 0, sx * 0.5], [1.4, 2.4, 6.4]])
  const G = GOLD
  p.push(['box', G, [0, 4.9, 0.6], null, [3.4, 2.6, 2.2]]) // 용상 등받이·몸
  p.push(['box', G, [0, 6.6, 1.5], null, [3.0, 1.6, 0.5]]) // 용상 등받이 위
  for (const sx of [-1, 1]) p.push(['box', G, [sx * 1.55, 4.55, -0.3], null, [0.45, 1.2, 2.0]]) // 팔걸이
  p.push(['box', G, [0, 4.3, -1.0], null, [2.6, 0.9, 1.6]]) // 무릎 (앉은 다리)
  p.push(['box', G, [0, 3.9, -1.75], null, [2.4, 0.9, 0.5]]) // 늘어진 옷자락
  p.push(['sph', G, [0, 5.7, 0.4], null, [1.15, 1.35, 0.95]]) // 몸통 (곤룡포)
  p.push(['sph', G, [0, 7.05, 0.35], null, [0.48, 0.55, 0.5]]) // 머리
  p.push(['box', G, [0, 7.6, 0.4], null, [0.62, 0.42, 0.62]]) // 익선관
  for (const sx of [-1, 1]) p.push(['sph', G, [sx * 0.4, 7.85, 0.55], null, [0.18, 0.14, 0.08]])
  p.push(['sph', G, [0, 6.7, -0.05], null, [0.22, 0.35, 0.15]]) // 수염
  p.push(seg('cyl', G, [-0.95, 6.1, 0.2], [-1.5, 6.6, -1.0], 0.22)) // 오른손 뻗기
  p.push(['sph', G, [-1.55, 6.65, -1.1], null, [0.2, 0.2, 0.2]])
  p.push(seg('cyl', G, [0.95, 6.0, 0.2], [1.2, 5.3, -0.9], 0.22)) // 왼손에 책
  p.push(['box', G, [1.25, 5.35, -1.05], [0.5, 0, 0], [0.9, 0.08, 0.65]])
  return p
}
// 이순신 장군 (높은 기둥 받침, 남쪽 바라봄)
function yiParts() {
  const p = [
    ['box', '#bdb7aa', [0, 0.7, 0], null, [5.2, 1.4, 5.2]],
    ['box', '#cfc9bc', [0, 1.8, 0], null, [3.6, 0.8, 3.6]],
    ['box', '#c8c2b4', [0, 7.4, 0], null, [2.5, 10.4, 2.5]], // 돌기둥
    ['box', '#b8b2a5', [0, 12.75, 0], null, [3.0, 0.3, 3.0]],
    ['cyl', BRONZE, [0, 2.6, -2.2], null, [0.6, 0.8, 0.6]], // 앞 거북선 모형 받침 자리
    ['box', BRONZE, [0, 3.1, -2.2], null, [1.5, 0.5, 0.6]],
  ]
  const B = BRONZE
  p.push(['cone', B, [0, 14.3, 0], null, [1.0, 2.8, 0.85]]) // 갑옷 아래 자락
  p.push(['sph', B, [0, 15.9, 0], null, [0.75, 1.05, 0.6]]) // 몸통
  p.push(['sph', B, [0, 17.3, 0], null, [0.35, 0.42, 0.38]]) // 머리
  p.push(['cone', B, [0, 17.85, 0], null, [0.45, 0.55, 0.45]]) // 투구
  p.push(seg('cyl', B, [0.7, 16.4, 0], [0.85, 15.3, -0.4], 0.17)) // 오른팔
  p.push(seg('cyl', B, [0.85, 13.5, -0.45], [0.85, 17.6, -0.45], 0.07)) // 긴 칼
  p.push(seg('cyl', B, [-0.7, 16.4, 0], [-0.75, 15.2, 0.1], 0.17))
  for (const sx of [-1, 1]) p.push(['box', B, [sx * 0.3, 13.05, 0], null, [0.35, 0.3, 0.6]]) // 발
  return p
}
const sejongText = () =>
  canvasTex('gw-sejong', 512, 128, (ctx, W, H) => {
    ctx.fillStyle = '#d6d1c6'
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = '#2a2a2a'
    ctx.font = 'bold 84px "Noto Sans KR", "Malgun Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('세 종 대 왕', W / 2, H / 2 + 4)
  })

export function GwanghwamunStatues() {
  const geos = useMemo(() => ({ sejongBase: build(sejongParts().slice(0, 5)), sejong: build(sejongParts().slice(5)), yiBase: build(yiParts().slice(0, 4)), yi: build(yiParts().slice(4)) }), [])
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos])
  const tex = sejongText()
  // 혼천의 (금빛 고리 세 개 + 받침)
  const rings = [0, Math.PI / 3, -Math.PI / 3]
  useFrame(() => {
    const n = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    METAL.emissiveIntensity = n * 0.55
    UPLIGHT.opacity = n * 0.22
    PINK.color.setRGB(0.95 * n, 0.25 * n, 0.6 * n)
    CHANNEL_WATER.emissiveIntensity = 0.1 + n * 0.9
  })
  return (
    <>
      {/* 세종대왕 */}
      <group position={[0, 0, SEJONG_Z]} rotation-y={Math.PI}>
        <mesh geometry={geos.sejongBase} material={MAT} />
        <mesh geometry={geos.sejong} material={METAL} />
        {tex && (
          <mesh position={[0, 1.25, 3.27]}>
            <planeGeometry args={[6.2, 1.5]} />
            <meshStandardMaterial map={tex} roughness={0.8} />
          </mesh>
        )}
        {/* 밤 조명: 받침 아래에서 위로 */}
        <mesh position={[0, 4.5, 0]} material={UPLIGHT}>
          <cylinderGeometry args={[3.0, 5.2, 9, 20, 1, true]} />
        </mesh>
      </group>
      {/* 혼천의 (동상 앞 남쪽) */}
      <group position={[0, 0, SEJONG_Z - 9]}>
        <mesh geometry={GEO.box} position={[0, 0.5, 0]} scale={[1.6, 1.0, 1.6]}>
          <meshStandardMaterial color="#3a3836" roughness={0.6} />
        </mesh>
        {rings.map((ry, i) => (
          <mesh key={i} position={[0, 2.0, 0]} rotation={[Math.PI / 2 + (i === 0 ? 0 : 0.4), ry, 0]} material={METAL}>
            <torusGeometry args={[0.85, 0.05, 6, 32]} />
          </mesh>
        ))}
        <mesh geometry={GEO.sphere} position={[0, 2.0, 0]} scale={[0.22, 0.22, 0.22]} material={METAL} />
      </group>
      {/* 이순신 장군 */}
      <group position={[0, 0, YI_Z]} rotation-y={Math.PI}>
        <mesh geometry={geos.yiBase} material={MAT} />
        <mesh geometry={geos.yi} material={METAL} />
        <mesh position={[0, 9, 0]} material={UPLIGHT}>
          <cylinderGeometry args={[1.2, 2.6, 18, 16, 1, true]} />
        </mesh>
      </group>
      {/* 잔디 가운데 물길 (역사물길): 돌 테두리 + 물 */}
      <mesh geometry={GEO.box} position={[0, 0.06, 5]} scale={[1.3, 0.1, 100]}>
        <meshStandardMaterial color="#8f8a80" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.115, 5]} rotation-x={-Math.PI / 2} material={CHANNEL_WATER}>
        <planeGeometry args={[0.7, 100]} />
      </mesh>
      {/* 밤 분홍 빛 바닥 (사진 1) — 이순신 동상 북쪽 광장 */}
      <mesh position={[-14, 0.07, -40]} rotation-x={-Math.PI / 2} material={PINK}>
        <planeGeometry args={[7, 22]} />
      </mesh>
    </>
  )
}

// ── 움직이는 자동차·버스 ──
const BODY = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 })
const LIGHTS = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
function carParts(c) {
  const L = c.bus ? 11 : 4.4
  const W = c.bus ? 2.5 : 1.85
  const H = c.bus ? 2.9 : 0.75
  const p = [['box', c.color, [0, 0.35 + H / 2, 0], null, [W, H, L]]]
  if (c.bus) {
    p.push(['box', '#26394a', [0, 2.0, 0], null, [W + 0.02, 1.1, L - 1.2]])
    p.push(['box', '#e8e8e8', [0, 3.32, 0], null, [W - 0.3, 0.12, L - 1.5]])
  } else {
    p.push(['box', c.color, [0, 1.35, -0.2], null, [W - 0.15, 0.55, L * 0.55]])
    p.push(['box', '#26394a', [0, 1.36, -0.2], null, [W - 0.1, 0.44, L * 0.5]])
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(['cyl', '#1a1a1c', [sx * (W / 2 - 0.12), 0.35, sz * (L / 2 - (c.bus ? 1.8 : 0.85))], [0, 0, Math.PI / 2], [0.35, 0.22, 0.35]])
  return p
}
// 차 앞(+z)의 전조등(흰색)·뒤 미등(빨강)
function lampParts(c) {
  const L = c.bus ? 11 : 4.4
  const W = c.bus ? 2.5 : 1.85
  const p = []
  for (const sx of [-1, 1]) {
    p.push(['box', '#fff6dc', [sx * (W / 2 - 0.3), 0.75, L / 2 + 0.01], null, [0.35, 0.16, 0.04]])
    p.push(['box', '#ff2a2a', [sx * (W / 2 - 0.3), 0.8, -L / 2 - 0.01], null, [0.35, 0.16, 0.04]])
  }
  return p
}
const Z0 = -86
const Z1 = 82
export function MovingCars({ cars }) {
  const geos = useMemo(() => {
    const kinds = new Map()
    return cars.map((c) => {
      const key = `${c.bus}|${c.color}`
      if (!kinds.has(key)) kinds.set(key, { body: build(carParts(c)), lamp: build(lampParts(c)) })
      return kinds.get(key)
    })
  }, [cars])
  useEffect(() => () => new Set(geos).forEach((g) => (g.body.dispose(), g.lamp.dispose())), [geos])
  const refs = useRef([])
  const speeds = useMemo(() => cars.map((c, i) => (c.bus ? 7 : 9) + ((i * 37) % 7)), [cars])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const span = Z1 - Z0
    cars.forEach((c, i) => {
      const g = refs.current[i]
      if (!g) return
      // 앞으로 달리다가 끝에 닿으면 반대쪽 끝에서 다시 나타나요
      let z = c.z + c.dir * speeds[i] * t - Z0
      z = ((z % span) + span) % span + Z0
      g.position.set(c.x, 0, z)
    })
    LIGHTS.color.setScalar(0.5 + THREE.MathUtils.clamp(live.stars * 1.6, 0, 1) * 0.8)
  })
  return cars.map((c, i) => (
    <group key={i} ref={(el) => (refs.current[i] = el)} position={[c.x, 0, c.z]} rotation-y={c.dir > 0 ? 0 : Math.PI}>
      <mesh geometry={geos[i].body} material={BODY} />
      <mesh geometry={geos[i].lamp} material={LIGHTS} />
    </group>
  ))
}

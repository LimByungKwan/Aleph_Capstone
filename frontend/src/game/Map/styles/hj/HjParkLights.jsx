import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { live } from '../../../timeOfDay.js'
import { AVENUE, CAFE_DECK, FOUNTAIN, WILLOW } from './themeParkLayout.js'
import { canvasTex } from './rideKit.js'

// [3. 개발 > 프론트엔드] 해월 공원 조명 (11/29 · 혜진 영화·드라마 구역) — 사진 14장 참고, 사람은 넣지 않았어요
//  · 검은 네모 기둥 등(흰 등갓) · 주황 볼라드 · 가로수 아래 빨강·호박색 업라이트 · 길 가장자리 바닥등
//  · 꼬마전구 나무 · 분수 광장 칼라꽃 등·우산 등 · 잔디 위 빛나는 공과 토끼 · 색종이 모자이크 빛길
//  · 버섯 모양 정원등(데크 카페 둘레) · 분수 광장 청록 LED 띠 · 데크 난간 아래 따뜻한 LED
// 낮에는 은은하게, 밤이 되면(live.stars) 환하게 켜져요. 모두 여러 개를 한 번에 그려(인스턴스) 가벼워요.

const BODY = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.3 })
const WARM = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffe2a8', emissiveIntensity: 0.2, roughness: 0.4 })
const COLOR_GLOW = new THREE.MeshBasicMaterial({ color: '#9a9a9a', toneMapped: false }) // 색 공·토끼 (인스턴스 색 × 밝기)
const BEAM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })
const LED_CYAN = new THREE.MeshBasicMaterial({ color: '#2a8a90', toneMapped: false })
const LED_WARM = new THREE.MeshBasicMaterial({ color: '#8a6a3a', toneMapped: false })
const CROWN_GLOW = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }) // 비춰진 나무 잎
const CROWN_GEO = new THREE.IcosahedronGeometry(1, 1)
const BEAM_GEO = new THREE.CylinderGeometry(0.35, 1.2, 1, 12, 1, true) // 아래 좁고 위 넓은 빛기둥
const DOT_GEO = new THREE.SphereGeometry(1, 6, 4)
const CUP_GEO = new THREE.CylinderGeometry(1, 0.35, 1, 14, 1, true) // 칼라꽃·버섯 등갓 (위 넓게)
const BLACK = '#1c1d20'

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
// 선분을 따라 일정 간격으로 양쪽에 자리 [x, z, 바깥 방향 nx, nz]
function along(a, b, gap, off, from = 1) {
  const out = []
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const tx = (b[0] - a[0]) / len
  const tz = (b[1] - a[1]) / len
  for (let t = from; t < len - 0.5; t += gap) for (const s of [-1, 1]) out.push([a[0] + tx * t - tz * off * s, a[1] + tz * t + tx * off * s])
  return out
}
// 색종이 모자이크 빛길 (사진 11)
const mosaicTex = () =>
  canvasTex('park-mosaic', 256, 512, (ctx, W, H) => {
    const r = seeded(31)
    const pal = ['#ff5a5a', '#ffb43a', '#ffe34a', '#4fd06a', '#3ec6e0', '#4a7aff', '#c05aff', '#ff7ac0']
    ctx.fillStyle = '#ffd04a'
    ctx.fillRect(0, 0, W, H)
    for (let k = 0; k < 220; k += 1) {
      ctx.fillStyle = pal[Math.floor(r() * pal.length)]
      const x = r() * W
      const y = r() * H
      const s = 14 + r() * 26
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + s, y + (r() - 0.5) * s)
      ctx.lineTo(x + (r() - 0.2) * s, y + s)
      ctx.closePath()
      ctx.fill()
    }
  })

export default function ParkLights() {
  const plan = useMemo(() => {
    const r = seeded(77)
    const bodies = [] // 검은·주황 기둥, 버섯 등 모자, 등 받침
    const warm = [] // 흰 등갓 (네모 등 · 볼라드 머리 · 바닥등)
    const cups = [] // 칼라꽃·버섯 등갓
    const colors = [] // 빛나는 공·토끼
    const beams = [] // 업라이트 빛기둥
    const crownGlow = [] // 업라이트에 물든 잎
    const dots = [] // 꼬마전구
    // 1) 검은 네모 기둥 등 (사진 3): 분수 광장으로 가는 길 양옆
    for (const [x, z] of [...along([-10, 13], [-6, 37.5], 6, 3.0), ...along([11, 52], [20, 52], 4, 3.0)]) {
      bodies.push({ p: [x, 0.45, z], s: [0.16, 0.9, 0.16], c: BLACK })
      warm.push({ p: [x, 0.98, z], s: [0.17, 0.2, 0.17] })
      bodies.push({ p: [x, 1.11, z], s: [0.19, 0.04, 0.19], c: BLACK })
    }
    // 2) 주황 볼라드 (사진 8): 가로수길 걷는 길 양쪽
    const { z0, z1, walk, treeX, step } = AVENUE
    for (let z = z0 + 2; z < z1; z += 5) {
      for (const x of [walk[0] - 0.35, walk[1] + 0.35]) {
        bodies.push({ p: [x, 0.38, z], s: [0.09, 0.76, 0.09], c: '#b4532a' })
        warm.push({ p: [x, 0.8, z], s: [0.1, 0.08, 0.1] })
      }
    }
    // 3) 가로수 업라이트 (사진 5): 빨강·호박·흰빛이 나무를 아래서 비춰요
    const UP = ['#ff3324', '#ffae3a', '#ff5a2a', '#fff1c8']
    let k = 0
    for (const tx of treeX) {
      for (let zz = z0 + 3; zz < z1 - 1; zz += step) {
        const z = zz + (tx === treeX[1] ? step / 2 : 0)
        beams.push({ p: [tx, 2.0, z], s: [0.9, 4.0, 0.9], c: UP[k % UP.length] })
        crownGlow.push({ p: [tx, 5.1, z], s: [2.55, 1.95, 2.55], c: UP[k % UP.length] })
        bodies.push({ p: [tx + 0.5, 0.08, z], s: [0.22, 0.16, 0.22], c: BLACK })
        k += 1
      }
    }
    // 4) 길 가장자리 바닥등 (사진 9): 가로수길로 가는 길
    for (const [x, z] of along([8, 12.5], [21.5, 20], 1.8, 2.6)) warm.push({ p: [x, 0.06, z], s: [0.14, 0.06, 0.14] })
    for (let z = z0 + 1; z < z1; z += 2) for (const x of [walk[0] - 0.08, walk[1] + 0.08]) warm.push({ p: [x, 0.05, z], s: [0.1, 0.05, 0.1] })
    // 5) 꼬마전구 나무 (사진 9·10): 잔디 위 나무 몇 그루
    for (const [x, z] of [[12, 40], [-8, 76], [14, 72], [-24, 66], [-30, 30]]) {
      for (let i = 0; i < 70; i += 1) {
        const a = r() * Math.PI * 2
        const u = r() * 2 - 1
        const rad = 1.4 + r() * 0.8
        dots.push({ p: [x + Math.cos(a) * Math.sqrt(1 - u * u) * rad, 3.4 + u * 1.2, z + Math.sin(a) * Math.sqrt(1 - u * u) * rad], s: [0.06, 0.06, 0.06] })
      }
    }
    // 6) 분수 광장 칼라꽃 등 (사진 6) · 우산 등 (사진 7)
    const pr = FOUNTAIN.plaza + 0.8
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2
      const x = FOUNTAIN.x + Math.cos(a) * pr
      const z = FOUNTAIN.z + Math.sin(a) * pr
      if (i % 2 === 0) {
        // 칼라꽃: 연두 줄기 + 기울어진 흰 꽃잎 잔 3개
        bodies.push({ p: [x, 1.4, z], s: [0.06, 2.8, 0.06], c: '#9fdc7a' })
        for (let j = 0; j < 3; j += 1) {
          const b = (j / 3) * Math.PI * 2
          cups.push({ p: [x + Math.cos(b) * 0.35, 2.85 + j * 0.12, z + Math.sin(b) * 0.35], s: [0.32, 0.5, 0.32], r: [Math.sin(b) * 0.5, 0, -Math.cos(b) * 0.5] })
        }
      } else {
        // 우산 등: 은색 기둥 + 넓은 원판 + 살
        bodies.push({ p: [x, 2.0, z], s: [0.07, 4.0, 0.07], c: '#c9ced4' })
        warm.push({ p: [x, 4.02, z], s: [1.2, 0.05, 1.2] })
        for (let j = 0; j < 10; j += 1) {
          const b = (j / 10) * Math.PI * 2
          bodies.push({ p: [x + Math.cos(b) * 0.6, 4.1, z + Math.sin(b) * 0.6], s: [1.2, 0.04, 0.05], r: [0, -b, 0.12], c: '#d9dde2' })
        }
      }
    }
    // 7) 빛나는 공 + 토끼 (사진 10): 버드나무 아래 잔디
    const BALL = ['#fff6e0', '#4fe0e8', '#ffffff', '#ff6ad8', '#7ad8ff', '#4a9aff']
    ;[[-4.5, 0.6], [-3.2, 0.45], [-2.2, 0.35], [2.4, 0.35], [3.4, 0.45], [4.6, 0.6]].forEach(([dx, rad], i) => {
      colors.push({ p: [WILLOW.x + dx, rad, WILLOW.z - 3.5], s: [rad, rad, rad], c: BALL[i] })
    })
    for (const dx of [-0.6, 0.6]) {
      colors.push({ p: [WILLOW.x + dx, 0.38, WILLOW.z - 3.5], s: [0.26, 0.36, 0.24], c: '#ffffff' })
      colors.push({ p: [WILLOW.x + dx, 0.86, WILLOW.z - 3.5], s: [0.17, 0.17, 0.16], c: '#ffffff' })
      for (const e of [-0.07, 0.07]) colors.push({ p: [WILLOW.x + dx + e, 1.18, WILLOW.z - 3.5], s: [0.04, 0.2, 0.03], c: '#ffffff' })
    }
    // 8) 버섯 모양 정원등 (사진 12~14): 데크 카페 둘레
    const { x: cx, z: cz, w, d } = CAFE_DECK
    for (const [x, z] of [[cx - w / 2 - 0.8, cz - d / 2], [cx - w / 2 - 0.8, cz + d / 2], [cx + w / 2 + 0.8, cz - d / 2], [cx + w / 2 + 0.8, cz + d / 2], [cx, cz - d / 2 - 0.8], [cx - w / 4, cz + d / 2 + 0.8], [cx + w / 4, cz + d / 2 + 0.8]]) {
      bodies.push({ p: [x, 0.35, z], s: [0.06, 0.7, 0.06], c: BLACK })
      cups.push({ p: [x, 0.82, z], s: [0.24, 0.26, 0.24] })
      bodies.push({ p: [x, 0.97, z], s: [0.3, 0.05, 0.3], c: BLACK })
    }
    return { bodies, warm, cups, colors, beams, dots, crownGlow }
  }, [])
  const mosaic = useMemo(() => {
    const t = mosaicTex()
    return new THREE.MeshBasicMaterial({ map: t, color: '#8a8a8a', toneMapped: false })
  }, [])
  // 모자이크 빛길: 분수 광장 → 데크 카페 길 위
  const path = useMemo(() => {
    const a = [-15, 62]
    const b = [-22, 77]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { p: [(a[0] + b[0]) / 2, 0.075, (a[1] + b[1]) / 2], ry: Math.atan2(b[0] - a[0], b[1] - a[1]), len }
  }, [])

  useFrame(() => {
    const n = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    WARM.emissiveIntensity = 0.2 + n * 2.4
    COLOR_GLOW.color.setScalar(0.62 + n * 0.55)
    BEAM.opacity = n * 0.1
    CROWN_GLOW.opacity = n * 0.42
    LED_CYAN.color.set('#2a8a90').lerp(CYAN_ON, n)
    LED_WARM.color.set('#8a6a3a').lerp(WARM_ON, n)
    mosaic.color.setScalar(0.55 + n * 0.55)
  })

  return (
    <>
      <Instances geometry={GEO.box} material={BODY} items={plan.bodies} />
      <Instances geometry={GEO.box} material={WARM} items={plan.warm} />
      <Instances geometry={CUP_GEO} material={WARM} items={plan.cups} />
      <Instances geometry={DOT_GEO} material={WARM} items={plan.dots} />
      <Instances geometry={GEO.sphere} material={COLOR_GLOW} items={plan.colors} />
      <Instances geometry={BEAM_GEO} material={BEAM} items={plan.beams} />
      <Instances geometry={CROWN_GEO} material={CROWN_GLOW} items={plan.crownGlow} />
      {/* 색종이 모자이크 빛길 (사진 11) */}
      <mesh position={path.p} rotation={[-Math.PI / 2, path.ry, 0, 'YXZ']} material={mosaic}>
        <planeGeometry args={[4.6, path.len]} />
      </mesh>
      {/* 분수 광장 둘레 청록 LED 띠 (사진 6·7) */}
      <mesh position={[FOUNTAIN.x, 0.12, FOUNTAIN.z]} rotation-x={-Math.PI / 2} material={LED_CYAN}>
        <ringGeometry args={[FOUNTAIN.plaza - 0.12, FOUNTAIN.plaza + 0.05, 72]} />
      </mesh>
      {/* 데크 카페 난간 아래 따뜻한 LED (사진 4) */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[CAFE_DECK.x, 0.42, CAFE_DECK.z + (s * CAFE_DECK.d) / 2 + s * 0.05]} material={LED_WARM}>
          <boxGeometry args={[CAFE_DECK.w, 0.05, 0.05]} />
        </mesh>
      ))}
    </>
  )
}
const CYAN_ON = new THREE.Color('#5ff6ff')
const WARM_ON = new THREE.Color('#ffd27a')

import NearOnly from './HjNearOnly.jsx'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { GEO, Instances, mat } from '../kit.jsx'
import { getSignTexture } from '../textures.js'
import Carousel from './HjCarousel.jsx'
import ParkLights from './HjParkLights.jsx'
import { markTaken, useRemoteTaken } from './rideKit.js'
import FerrisWheel, { WHEEL_COLLIDERS } from './HjFerrisWheel.jsx'
import SwingRides, { SWING_COLLIDERS } from './HjSwingRides.jsx'
import ParkFacilities, { FACILITY_CLEARINGS, FACILITY_COLLIDERS } from './HjParkFacilities.jsx'
import { registerVehicle, updateVehicleWorld } from '../../../../components/movieZone/rideSeats.js'
import { sharedSeconds } from '../../../../components/movieZone/hjSync.js'
import { live } from '../../../timeOfDay.js'
import {
  AVENUE, BALLOON_DECOR, BALLOON_FIELD, BALLOON_PAD, CAFE_DECK, ENTRANCE, FOUNTAIN, GARDEN, GARDEN_TREES, GAZEBO, PARK, PARKING, PATHS, PATH_W,
  PICNICKERS, RIDES, SOUTH_GATE, WILLOW,
} from './themeParkLayout.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 (style: "hjThemePark") — 혜진 영화·드라마 구역, 경복궁 동쪽 빈 땅
// 동물원 지도처럼 빽빽한 숲 사이로 크림색 길이 굽이굽이 이어지는 작은 놀이공원 (압축판):
//  · 서쪽 입구 광장(주차장·매표소·꽃밭) → 남쪽 놀이기구: 관람차 · 회전목마(말 골라 타기) · 회전그네
//  · 가운데 열기구 마당: 줄에 매인 장식 열기구 + 타는 열기구(내려앉으면 E로 타기 → 공원 위를 한 바퀴)
//  · 북쪽 해월 공원 (11/29, 예전 사파리 자리): 음악 분수(밤엔 색 조명) · 가로수길(자전거길) · 붉은 정자 · 데크 카페 · 잔디와 버드나무
//  · 입구 두 곳: 서쪽 문(경복궁 동쪽 길) + 남쪽 문(데이트 코스 구역 카페 광장)
// 아이템 기준 좌표 = 공원 기준 (themeParkLayout.js). 놀이기구·열기구·지프는 서버 시각으로 움직여 모두 같은 화면을 봐요.

const P = mat('#ffffff', { roughness: 0.8 })
const SHINY = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.3 })
const BULB = mat('#fff3c4', { emissive: '#ffd77a', emissiveIntensity: 1.1 })
const FLAME = mat('#ffb347', { emissive: '#ff8a1f', emissiveIntensity: 1.6, transparent: true, opacity: 0.85 })
const WATER = mat('#5fb0c9', { transparent: true, opacity: 0.85, roughness: 0.15 })
const SPRAY = mat('#e8f8ff', { transparent: true, opacity: 0.45, roughness: 0.2 })
const LEAF = mat('#ffffff', { roughness: 0.95, flat: true })
const BARK = mat('#6b4f3a', { roughness: 0.95 })

// 숲 나무 (성능): 잎은 20면체, 줄기는 뚜껑 없는 6각 기둥 — 낮은 다각형 모양은 같고 삼각형은 1/4
const LOW_LEAF = new THREE.IcosahedronGeometry(1, 0)
const LOW_TRUNK = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)
const LOW_CONE = new THREE.ConeGeometry(1, 1, 6, 1, true)
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b)

// 점과 선분 거리 (나무를 길 위에 심지 않으려고)
function distToPaths(x, z) {
  let best = Infinity
  for (const line of PATHS) {
    for (let i = 1; i < line.length; i += 1) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const dx = bx - ax
      const dz = bz - az
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
    }
  }
  return best
}
const inRect = (x, z, r, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m

// ── 캔버스 무늬 ──
const texCache = new Map()
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key)
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return null
  draw(ctx, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  texCache.set(key, t)
  return t
}
const matCache = new Map()
const texMatOr = (t, color, extra = {}) => {
  if (!t) return mat(color)
  const key = t.uuid + JSON.stringify(extra)
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, ...extra }))
  return matCache.get(key)
}
// 세로 줄무늬 (차양·천막·열기구 풍선)
const stripeMat = (key, colors, n = 12) =>
  texMatOr(canvasTex(`tp-stripe-${key}`, 256, 64, (ctx, W, H) => {
    for (let i = 0; i < n; i += 1) {
      ctx.fillStyle = colors[i % colors.length]
      ctx.fillRect((i * W) / n, 0, W / n + 1, H)
    }
  }), colors[0], { side: THREE.DoubleSide })
// ── 땅: 입구 광장·주차장·길 (공원 잔디·호수는 GardenSet) ──
function Grounds() {
  const { segs, joints } = useMemo(() => {
    const segs = []
    const joints = []
    for (const line of PATHS) {
      line.forEach(([x, z], i) => {
        joints.push({ p: [x, 0.045, z], s: [PATH_W / 2, 0.03, PATH_W / 2], c: '#eadbb7' })
        if (!i) return
        const [ax, az] = line[i - 1]
        const len = Math.hypot(x - ax, z - az)
        segs.push({ p: [(x + ax) / 2, 0.045, (z + az) / 2], s: [PATH_W, 0.03, len], r: [0, Math.atan2(x - ax, z - az), 0], c: '#eadbb7' })
      })
    }
    // 길 테두리 돌 (양옆 가는 띠)
    return { segs, joints }
  }, [])
  return (
    <>
      {/* 입구 광장 + 주차장 (아스팔트·주차선) */}
      <mesh position={[(ENTRANCE.x0 + ENTRANCE.x1) / 2, 0.04, (ENTRANCE.z0 + ENTRANCE.z1) / 2]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[ENTRANCE.x1 - ENTRANCE.x0, ENTRANCE.z1 - ENTRANCE.z0]} />
        <meshStandardMaterial color="#e6d7b2" roughness={0.9} />
      </mesh>
      <mesh position={[(PARKING.x0 + PARKING.x1) / 2, 0.05, (PARKING.z0 + PARKING.z1) / 2]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[PARKING.x1 - PARKING.x0, PARKING.z1 - PARKING.z0]} />
        <meshStandardMaterial color="#55585d" roughness={0.95} />
      </mesh>
      {Array.from({ length: 3 }, (_, i) => (
        <mesh key={i} position={[PARKING.x0 + 1.5 + i * 2.8, 0.06, PARKING.z0 + 1.6]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.12, 3]} />
          <meshBasicMaterial color="#f2f2ee" />
        </mesh>
      ))}
      <Instances geometry={GEO.box} material={P} items={segs} />
      <Instances geometry={GEO.cyl} material={P} items={joints} />
    </>
  )
}

// ── 숲: 공원 둘레와 구역 사이를 빽빽하게 (지도처럼). 해월 공원 잔디 안은 비워 둬요 (공원 나무는 GardenSet) ──
function Forest() {
  const { trunks, crowns, pines } = useMemo(() => {
    const r = seeded(4242)
    const trunks = []
    const crowns = []
    const pines = []
    const greens = ['#3f7a3a', '#4f8a43', '#5e9a4c', '#2f6534', '#6fa755']
    const blocked = (x, z) => {
      if (distToPaths(x, z) < PATH_W / 2 + 1.6) return true
      if (inRect(x, z, ENTRANCE, 2)) return true
      if (inRect(x, z, GARDEN, 1.5)) return true
      if (Math.hypot(x - SOUTH_GATE.x, z - SOUTH_GATE.z) < 7) return true // 남쪽 문 앞
      for (const ride of Object.values(RIDES)) if (Math.hypot(x - ride.x, z - ride.z) < ride.r + 4.5) return true
      if (Math.hypot(x - BALLOON_FIELD.x, z - BALLOON_FIELD.z) < BALLOON_FIELD.r + 3) return true
      for (const [cx, cz, cr] of FACILITY_CLEARINGS) if (Math.hypot(x - cx, z - cz) < cr) return true // 매점·의자 무리는 나무에 가리지 않게
      for (const [bx, bz] of BALLOON_DECOR) if (Math.hypot(x - bx, z - bz) < 4) return true
      return false
    }
    for (let k = 0; k < 4000 && crowns.length + pines.length / 2 < 520; k += 1) {
      const x = -PARK.w / 2 + 1 + r() * (PARK.w - 2)
      const z = -PARK.d / 2 + 1 + r() * (PARK.d - 2)
      if (blocked(x, z)) continue
      const s = 0.9 + r() * 0.8
      if (r() < 0.3) {
        trunks.push({ p: [x, 1.0 * s, z], s: [0.18 * s, 2 * s, 0.18 * s] })
        const c = r() > 0.5 ? '#2f5f3a' : '#3b6f42'
        pines.push({ p: [x, 2.6 * s, z], s: [1.4 * s, 2.2 * s, 1.4 * s], c })
        pines.push({ p: [x, 3.9 * s, z], s: [1.0 * s, 1.7 * s, 1.0 * s], c })
      } else {
        trunks.push({ p: [x, 0.9 * s, z], s: [0.2 * s, 1.8 * s, 0.2 * s] })
        crowns.push({ p: [x, 2.6 * s, z], s: [1.8 * s, 1.6 * s, 1.8 * s], c: greens[Math.floor(r() * greens.length)] })
        if (r() > 0.5) crowns.push({ p: [x + 0.5 * s, 3.3 * s, z - 0.3 * s], s: [1.1 * s, 1.0 * s, 1.1 * s], c: greens[Math.floor(r() * greens.length)] })
      }
    }
    return { trunks, crowns, pines }
  }, [])
  return (
    <>
      <Instances geometry={LOW_TRUNK} material={BARK} items={trunks} />
      <Instances geometry={LOW_LEAF} material={LEAF} items={crowns} />
      <Instances geometry={LOW_CONE} material={LEAF} items={pines} />
    </>
  )
}

// ── 입구 광장 꽃밭 + 길가 가로등 (입구 문·매표소·매점·의자는 HjParkFacilities.jsx) ──
function Entrance() {
  const { boxes, cyls, flowers, lamps } = useMemo(() => {
    const r = seeded(9)
    const boxes = []
    const cyls = []
    const flowers = []
    const lamps = []
    // 꽃밭 (입구 광장 둘레)
    const palette = ['#f2c13d', '#e9692c', '#d8418a', '#f5f0e6', '#b04fc4', '#ff8fb1']
    for (const [x0, z0, w, d] of [[-41, -84.5, 6, 2]]) { // 주차장 쪽은 비우고 북쪽에만
      boxes.push({ p: [x0 + w / 2, 0.2, z0 + d / 2], s: [w, 0.4, d], c: '#7a5a3f' })
      for (let k = 0; k < 40; k += 1) flowers.push({ p: [x0 + 0.4 + r() * (w - 0.8), 0.52, z0 + 0.3 + r() * (d - 0.6)], s: [0.2, 0.16, 0.2], c: palette[Math.floor(r() * palette.length)] })
    }
    // 가로등: 길을 따라 (의자는 HjParkFacilities의 하얀 조약돌 의자)
    for (const line of PATHS) {
      for (let i = 1; i < line.length; i += 1) {
        const [ax, az] = line[i - 1]
        const [bx, bz] = line[i]
        const len = Math.hypot(bx - ax, bz - az)
        const nx = -(bz - az) / len
        const nz = (bx - ax) / len
        for (let t = 6; t < len - 2; t += 12) {
          const x = ax + ((bx - ax) * t) / len + nx * (PATH_W / 2 + 0.4)
          const z = az + ((bz - az) * t) / len + nz * (PATH_W / 2 + 0.4)
          cyls.push({ p: [x, 1.7, z], s: [0.07, 3.4, 0.07], c: '#2f3b48' })
          lamps.push({ p: [x, 3.5, z], s: [0.22, 0.28, 0.22] })
        }
      }
    }
    return { boxes, cyls, flowers, lamps }
  }, [])
  return (
    <>
      <Instances geometry={GEO.box} material={P} items={boxes} />
      <Instances geometry={GEO.cyl8} material={P} items={cyls} />
      <Instances geometry={GEO.sphere} material={P} items={flowers} />
      <Instances geometry={GEO.sphere} material={BULB} items={lamps} />
    </>
  )
}

// ── 회전목마: HjCarousel.jsx (11/29 사진처럼 다시 만들었어요 · 말을 골라 여러 명이 타요) ──

// ── 관람차: HjFerrisWheel.jsx · 회전그네·하늘 그네 타워: HjSwingRides.jsx (11/29 사진처럼 다시 · 타고 여러 명) ──

// ── 열기구 ──
// [3. 개발 > 프론트엔드] 열기구 천 (11/29 사진 참고): 무지개 가로띠 · 알록달록 바둑판 · 노랑 바탕 줄띠 · 세로 줄
// 물방울(눈물) 모양 풍선(LatheGeometry)에 감아요. 세로 꿰맨 선은 풍선 면 수(24)와 맞춰요.
const GORES = 24
const BALLOON_KINDS = ['rainbow', 'checker', 'yellow', 'gores']
const balloonTex = (kind) =>
  canvasTex(`balloon-${kind}`, 768, 384, (ctx, W, H) => {
    const r = seeded(77 + kind.length)
    const gw = W / GORES
    const rows = (cols, y0 = 0, y1 = H) => cols.forEach((c, k) => {
      ctx.fillStyle = c
      ctx.fillRect(0, y0 + ((y1 - y0) * k) / cols.length, W, (y1 - y0) / cols.length + 1)
    })
    if (kind === 'rainbow') {
      rows(['#3d2f5c', '#7a4fb0', '#3b6fd1', '#3faa5a', '#f2d03a', '#f08a2a', '#d8322e', '#e85a8a', '#d8322e', '#8a2a3a'])
      ctx.fillStyle = 'rgba(40,36,48,0.85)'
      for (let g = 0; g < GORES; g += 3) ctx.fillRect(g * gw, 0, gw, H) // 사진처럼 어두운 회색 천을 사이사이
    } else if (kind === 'checker') {
      const pal = ['#e2463c', '#f2d03a', '#3b8fd9', '#4fb36a', '#f08a2a', '#e85a8a', '#7a4fb0', '#7fd0e6', '#fbf3e4']
      const rowsN = 12
      for (let g = 0; g < GORES; g += 1) {
        for (let k = 0; k < rowsN; k += 1) {
          ctx.fillStyle = pal[Math.floor(r() * pal.length)]
          ctx.fillRect(g * gw, (k * H) / rowsN, gw + 1, H / rowsN + 1)
        }
      }
      ctx.fillStyle = '#c8322a'
      ctx.fillRect(0, H * 0.92, W, H * 0.08)
    } else if (kind === 'yellow') {
      rows(['#f5d43a'])
      rows(['#3faa5a', '#7a4fb0', '#3b6fd1', '#f08a2a', '#d8322e', '#7a4fb0'], H * 0.42, H * 0.66)
      rows(['#f08a2a', '#d8322e'], H * 0.84, H)
    } else {
      const pal = ['#e2463c', '#f2d03a', '#3b8fd9', '#4fb36a', '#f08a2a', '#8a5ad1']
      for (let g = 0; g < GORES; g += 1) {
        ctx.fillStyle = pal[g % pal.length]
        ctx.fillRect(g * gw, 0, gw + 1, H)
      }
    }
    ctx.fillStyle = 'rgba(30,24,20,0.35)' // 꿰맨 선
    for (let g = 0; g < GORES; g += 1) ctx.fillRect(g * gw, 0, 2, H)
  })
const balloonMats = new Map()
const balloonMat = (skin) => {
  const kind = BALLOON_KINDS[skin % BALLOON_KINDS.length]
  if (!balloonMats.has(kind)) {
    const t = balloonTex(kind)
    if (t) t.repeat.set(1, 1)
    balloonMats.set(kind, new THREE.MeshStandardMaterial({ map: t, color: t ? '#ffffff' : '#e2463c', roughness: 0.7 }))
  }
  return balloonMats.get(kind)
}
// 물방울 모양 (아래 입구 → 넓은 어깨 → 둥근 꼭대기)
const ENVELOPE_GEO = new THREE.LatheGeometry(
  [[0.82, 3.05], [1.3, 3.5], [2.2, 4.5], [3.0, 5.7], [3.45, 7.0], [3.5, 8.0], [3.25, 9.0], [2.6, 9.9], [1.6, 10.5], [0.5, 10.78], [0, 10.82]].map(([x, y]) => new THREE.Vector2(x, y)),
  GORES,
)
const SKIRT = mat('#c8322a', { double: true })
// 바구니 조각: 바닥, 벽 4면(높이 0.95), 위 가죽 테두리 4줄, 모서리 기둥
const BASKET = [
  { p: [0, 0.06, 0], s: [1.9, 0.12, 1.9], c: '#8a6440' },
  ...[-1, 1].flatMap((s) => [
    { p: [s * 0.92, 0.55, 0], s: [0.08, 0.95, 1.9], c: '#a77a4c' },
    { p: [0, 0.55, s * 0.92], s: [1.9, 0.95, 0.08], c: '#a77a4c' },
    { p: [s * 0.92, 1.05, 0], s: [0.16, 0.1, 2.0], c: '#6b4a2e' },
    { p: [0, 1.05, s * 0.92], s: [2.0, 0.1, 0.16], c: '#6b4a2e' },
  ]),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ p: [x * 0.92, 0.55, z * 0.92], s: [0.12, 1.0, 0.12], c: '#6b4a2e' })),
]
const WICKER = mat('#ffffff', { roughness: 0.95 })
function Balloon({ skin = 0, burner = null }) {
  return (
    <group>
      {/* 물방울 모양 풍선(사진 무늬) + 아래 빨간 입구 + 줄 + 버들 바구니 */}
      <mesh geometry={ENVELOPE_GEO} material={balloonMat(skin)} />
      <mesh position={[0, 2.85, 0]} material={SKIRT}>
        <cylinderGeometry args={[0.84, 0.7, 0.45, 24, 1, true]} />
      </mesh>
      {[[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].map(([x, z], i) => (
        <mesh key={i} geometry={GEO.cyl8} position={[x * 0.85, 1.9, z * 0.85]} rotation={[z * 0.35, 0, -x * 0.35]} scale={[0.025, 1.8, 0.025]}>
          <meshStandardMaterial color="#6b5a48" />
        </mesh>
      ))}
      {/* 버들 바구니: 속이 빈 상자 (바닥 + 낮은 벽 4면 + 위 테두리) → 안에 탄 사람이 보여요 */}
      <Instances geometry={GEO.box} material={WICKER} items={BASKET} />
      <mesh geometry={GEO.cyl8} position={[0, 2.35, 0]} scale={[0.25, 0.4, 0.25]} material={SHINY} />
      {burner && <mesh ref={burner} geometry={GEO.cone} position={[0, 2.95, 0]} scale={[0.22, 0.7, 0.22]} material={FLAME} />}
    </group>
  )
}
function DecorBalloons() {
  const refs = useRef([])
  useFrame(() => {
    const t = sharedSeconds()
    refs.current.forEach((g, i) => {
      if (!g) return
      g.position.y = 5.5 + Math.sin(t * 0.5 + i * 2) * 0.6
      g.rotation.y = Math.sin(t * 0.2 + i) * 0.3
    })
  })
  return BALLOON_DECOR.map(([x, z], i) => (
    <group key={i} position={[x, 0, z]}>
      <mesh geometry={GEO.cyl8} position={[0, 3, 0]} scale={[0.02, 6, 0.02]}>
        <meshStandardMaterial color="#e8e2d4" />
      </mesh>
      <mesh geometry={GEO.box} position={[0, 0.2, 0]} scale={[0.4, 0.4, 0.4]}>
        <meshStandardMaterial color="#8a8378" />
      </mesh>
      <group ref={(el) => (refs.current[i] = el)} scale={0.75}>
        <Balloon skin={i + 1} />
      </group>
    </group>
  ))
}

// 타는 열기구: 착륙 22초(E로 타기·내리기) → 10초 떠오름 → 46초 공원 위를 한 바퀴 → 10초 내려앉음
const B_SCHED = { LAND: 22, UP: 10, CRUISE: 46, DOWN: 10 }
const B_CENTER = [0, -20]
const B_RADIUS = 34
const B_HEIGHT = 24
const B_SEATS = [[-0.45, -0.45, Math.PI * 1.25], [0.45, -0.45, Math.PI * 0.75], [-0.45, 0.45, -Math.PI * 0.25], [0.45, 0.45, Math.PI * 0.25]].map(([x, z, yaw], i) => ({ id: `b${i}`, x, y: 0.12, z, yaw, taken: false })) // 바구니 바닥 (서서 타요)
function BalloonRide() {
  const ref = useRef(null)
  const flame = useRef(null)
  const vehicle = useMemo(() => ({ id: 'park_balloon', label: '열기구', stopped: true, w: 2.2, l: 2.2, reach: 2.6, seats: [] }), [])
  useEffect(() => registerVehicle(vehicle), [vehicle])
  const remoteTaken = useRemoteTaken()
  const phi0 = Math.atan2(BALLOON_PAD.z - B_CENTER[1], BALLOON_PAD.x - B_CENTER[0])
  // [11/30] 탈것 자리를 카메라보다 먼저 옮겨요 (1인칭 떨림 방지)
  useFrame(() => {
    const g = ref.current
    if (!g) return
    const { LAND, UP, CRUISE, DOWN } = B_SCHED
    const t = sharedSeconds() % (LAND + UP + CRUISE + DOWN)
    let k = 0 // 0 = 착륙 자리, 1 = 원 위
    let phi = phi0
    let y = 0
    let burn = 0
    if (t < LAND) {
      k = 0
    } else if (t < LAND + UP) {
      const u = (t - LAND) / UP
      k = smooth(0.2, 1, u)
      y = B_HEIGHT * smooth(0, 1, u)
      burn = 1
    } else if (t < LAND + UP + CRUISE) {
      const u = (t - LAND - UP) / CRUISE
      k = 1
      phi = phi0 + u * Math.PI * 2
      y = B_HEIGHT + Math.sin(u * Math.PI * 4) * 1.5
      burn = Math.sin(t * 3) > 0.6 ? 1 : 0
    } else {
      const u = (t - LAND - UP - CRUISE) / DOWN
      k = 1 - smooth(0, 0.8, u)
      phi = phi0 + Math.PI * 2
      y = B_HEIGHT * (1 - smooth(0, 1, u))
    }
    const cx = B_CENTER[0] + Math.cos(phi) * B_RADIUS
    const cz = B_CENTER[1] + Math.sin(phi) * B_RADIUS
    g.position.set(BALLOON_PAD.x + (cx - BALLOON_PAD.x) * k, y, BALLOON_PAD.z + (cz - BALLOON_PAD.z) * k)
    g.rotation.y = t * 0.05
    if (flame.current) {
      flame.current.visible = burn > 0
      flame.current.scale.y = 0.6 + Math.random() * 0.3
    }
    vehicle.stopped = t < LAND
    updateVehicleWorld(vehicle, g, B_SEATS, [0, 0.1, 2.4])
    // 바구니 네 귀퉁이에 서서 타요 (앉지 않음) · 다른 사람이 선 자리는 비켜요
    markTaken(vehicle, remoteTaken.current)
    for (const seat of vehicle.seats) seat.pose = 'stand'
  }, -2)
  return (
    <group ref={ref} position={[BALLOON_PAD.x, 0, BALLOON_PAD.z]}>
      <Balloon skin={0} burner={flame} />
    </group>
  )
}
function BalloonField() {
  const { x, z, r } = BALLOON_FIELD
  return (
    <>
      <mesh position={[x, 0.035, z]} scale={[r, 0.03, r]} geometry={GEO.cyl}>
        <meshStandardMaterial color="#7fae5a" roughness={1} />
      </mesh>
      {/* 착륙 표시 (흰 원 + H 대신 열기구 그림 판) */}
      <mesh position={[BALLOON_PAD.x, 0.06, BALLOON_PAD.z]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[2.4, 2.8, 32]} />
        <meshBasicMaterial color="#fbf3e4" />
      </mesh>
      <mesh position={[x + r - 0.6, 1.2, z]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[3.6, 0.9]} />
        <meshBasicMaterial map={getSignTexture('🎈 열기구 타는 곳 · 내려앉으면 E', '#fbf3e4', '#2b3a67', 4)} side={THREE.DoubleSide} />
      </mesh>
    </>
  )
}

// ── 해월 공원 (11/29, 예전 사파리 자리) — 사진 참고 ──
// 음악 분수 광장 · 가로수길(빨간 자전거길 + 초록 걷는 길) · 붉은 나무 정자 · 나무 데크 카페 · 넓은 잔디와 버드나무
const PARK_GREENS = ['#addc52', '#98d046', '#c2e46e', '#8cc84a'] // 사진처럼 밝은 연두색 잎

// 음악 분수: 타원형 돌 물그릇 + 가운데 줄 물줄기(가운데가 가장 높게) + 양옆 아치 물줄기 + 물안개 + 양끝 높은 물줄기
// 물줄기는 음악처럼 오르내리고, 밤(live.stars)이 되면 보라 → 파랑 → 초록 → 분홍 조명으로 물이 빛나요
const JET_GEO = new THREE.CylinderGeometry(0.05, 0.2, 1, 8, 1, true)
const ARC_GEO = new THREE.TorusGeometry(1, 0.05, 5, 22, Math.PI)
const RING_GEO = new THREE.TorusGeometry(1, 0.06, 5, 64)
const SHOW_COLORS = ['#b05cff', '#4a7dff', '#22e6a0', '#ff4fd8', '#7a5cff', '#36c8ff'].map((c) => new THREE.Color(c))
const WHITE = new THREE.Color('#eef8ff')
const JET_ROW = [5, 7, 9.5, 12, 15, 12, 9.5, 7, 5] // 가운데 줄 물줄기 높이 (m)
function MusicFountain() {
  const { x, z, rx, rz } = FOUNTAIN
  const jets = useRef([])
  const tops = useRef([])
  const arcs = useRef([])
  const sides = useRef([])
  const mats = useMemo(
    () => ({
      jet: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, transparent: true, opacity: 0.5, roughness: 0.15, depthWrite: false, side: THREE.DoubleSide }),
      mist: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, transparent: true, opacity: 0.2, roughness: 0.3, depthWrite: false, side: THREE.DoubleSide }),
      water: new THREE.MeshStandardMaterial({ color: '#4f9fbf', transparent: true, opacity: 0.88, roughness: 0.12 }),
      strip: new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd77a', emissiveIntensity: 0.15 }),
    }),
    [],
  )
  const color = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const t = sharedSeconds()
    // 밤 정도 (0 낮 ~ 1 밤): 저녁이 조금만 어두워져도 조명이 또렷하게 켜지도록 빠르게 1로
    const night = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    // 조명 색: 4초마다 다음 색으로 부드럽게
    const k = t / 4
    const i = Math.floor(k) % SHOW_COLORS.length
    color.copy(SHOW_COLORS[i]).lerp(SHOW_COLORS[(i + 1) % SHOW_COLORS.length], k - Math.floor(k))
    mats.jet.color.copy(WHITE).lerp(color, night * 0.9)
    mats.jet.emissive.copy(WHITE).lerp(color, night)
    mats.jet.emissiveIntensity = 0.35 + night * 1.6
    mats.jet.opacity = 0.5 + night * 0.3
    mats.mist.color.copy(WHITE).lerp(color, night * 0.9)
    mats.mist.emissive.copy(WHITE).lerp(color, night)
    mats.mist.emissiveIntensity = 0.25 + night * 0.7
    mats.mist.opacity = 0.2 + night * 0.18
    mats.water.emissive.copy(color).multiplyScalar(night * 0.8)
    mats.strip.emissive.copy(color).lerp(WHITE, 0.25)
    mats.strip.emissiveIntensity = 0.15 + night * 1.6
    // 음악처럼: 느린 물결 + 박자마다 솟구침
    const beat = Math.max(0, Math.sin(t * 2.2)) ** 3
    jets.current.forEach((m, j) => {
      if (!m) return
      const h = JET_ROW[j] * (0.62 + 0.28 * Math.sin(t * 1.3 + j * 0.8) + 0.22 * beat)
      m.scale.y = h
      m.position.y = 0.72 + h / 2
      const top = tops.current[j]
      if (top) {
        // 꼭대기: 길쭉하고 흐릿한 물보라 (화살촉처럼 보이지 않게 둥글게)
        top.position.y = 0.72 + h - 0.2
        const w = 0.18 + h * 0.016
        top.scale.set(w, w * 3, w)
      }
    })
    arcs.current.forEach((m, j) => {
      if (!m) return
      const s = 2.6 + 0.6 * Math.sin(t * 1.7 + j)
      m.scale.set(s, s * (1.1 + 0.3 * beat), s)
    })
    sides.current.forEach((m, j) => {
      if (!m) return
      const h = 9 * (0.75 + 0.25 * Math.sin(t * 0.9 + j * Math.PI))
      m.scale.y = h
      m.position.y = 0.72 + h / 2
    })
  })
  return (
    <group position={[x, 0, z]}>
      {/* 물그릇: 짙은 돌 벽 + 물 + 가장자리 조명 띠 */}
      <mesh geometry={GEO.cyl48} position-y={0.35} scale={[rx, 0.7, rz]}>
        <meshStandardMaterial color="#45484d" roughness={0.6} />
      </mesh>
      {/* 돌 벽 윗면(0.7)보다 물 윗면(0.74)이 높아야 물이 보여요 */}
      <mesh geometry={GEO.cyl48} position-y={0.72} scale={[rx - 0.45, 0.04, rz - 0.45]} material={mats.water} />
      <mesh geometry={RING_GEO} position-y={0.78} rotation-x={-Math.PI / 2} scale={[rx - 0.2, rz - 0.2, 1]} material={mats.strip} />
      {/* 앞·뒤 큰 돌 받침 (사진의 네모난 검은 돌) */}
      {[-1, 1].flatMap((side) =>
        [-6, 0, 6].map((dx) => (
          <mesh key={`${side}${dx}`} geometry={GEO.box} position={[dx, 0.6, side * (rz - 0.5)]} scale={[3.2, 1.2, 1.3]}>
            <meshStandardMaterial color="#2c2f33" roughness={0.5} />
          </mesh>
        )),
      )}
      {/* 가운데 줄 물줄기 + 꼭대기 물보라 */}
      {JET_ROW.map((_, j) => {
        const jx = (j - (JET_ROW.length - 1) / 2) * 1.9
        return (
          <group key={j}>
            <mesh ref={(el) => (jets.current[j] = el)} geometry={JET_GEO} position={[jx, 3, 0]} material={mats.jet} />
            <mesh ref={(el) => (tops.current[j] = el)} geometry={GEO.sphere} position={[jx, 6, 0]} material={mats.mist} />
          </group>
        )
      })}
      {/* 양옆 아치 물줄기 (바깥에서 안으로 휘어 들어와요) */}
      {[-1, 1].flatMap((side) =>
        [-1.6, 0, 1.6].map((dz, j) => (
          <mesh
            key={`${side}${j}`}
            ref={(el) => (arcs.current[(side > 0 ? 3 : 0) + j] = el)}
            geometry={ARC_GEO}
            position={[side * (rx - 3.4), 0.72, dz]}
            material={mats.jet}
          />
        )),
      )}
      {/* 물안개 (아래쪽 둥근 물보라) */}
      {[-6.5, -3, 0, 3, 6.5].map((dx) => (
        <mesh key={dx} geometry={GEO.dome} position={[dx, 0.72, 0]} scale={[2.2, 2.4, 1.8]} material={mats.mist} />
      ))}
      {/* 양끝 높은 물줄기 */}
      {[-1, 1].map((side, j) => (
        <mesh key={side} ref={(el) => (sides.current[j] = el)} geometry={JET_GEO} position={[side * (rx - 1.2), 5, 0]} material={mats.jet} />
      ))}
    </group>
  )
}

function GardenSet() {
  const { boxes, cyls, crowns, lines } = useMemo(() => {
    const r = seeded(808)
    const boxes = []
    const cyls = []
    const crowns = []
    const lines = []
    const tree = (x, z, s = 1, tall = 4.2) => {
      cyls.push({ p: [x, (tall * s) / 2, z], s: [0.2 * s, tall * s, 0.2 * s], c: '#4f3e31' })
      crowns.push({ p: [x, tall * s + 0.6 * s, z], s: [2.3 * s, 1.7 * s, 2.3 * s], c: PARK_GREENS[Math.floor(r() * PARK_GREENS.length)] })
      crowns.push({ p: [x + 0.8 * s, tall * s + 1.3 * s, z - 0.5 * s], s: [1.5 * s, 1.2 * s, 1.5 * s], c: PARK_GREENS[Math.floor(r() * PARK_GREENS.length)] })
      crowns.push({ p: [x - 0.7 * s, tall * s + 0.2 * s, z + 0.6 * s], s: [1.4 * s, 1.1 * s, 1.4 * s], c: PARK_GREENS[Math.floor(r() * PARK_GREENS.length)] })
    }
    // 가로수길: 걷는 길(초록) · 자전거길(빨강) · 가장자리 돌 · 가운데 흰 선 · 나무 세 줄
    const { z0, z1, walk, bike, treeX, step } = AVENUE
    const len = z1 - z0
    const mid = (z0 + z1) / 2
    boxes.push({ p: [(walk[0] + walk[1]) / 2, 0.06, mid], s: [walk[1] - walk[0], 0.04, len], c: '#3f7f74' })
    boxes.push({ p: [(bike[0] + bike[1]) / 2, 0.06, mid], s: [bike[1] - bike[0], 0.04, len], c: '#b65a50' })
    for (const ex of [walk[0], walk[1], bike[0], bike[1]]) boxes.push({ p: [ex, 0.09, mid], s: [0.16, 0.1, len], c: '#d9d4c7' })
    for (let zz = z0 + 1.5; zz < z1 - 1; zz += 3) lines.push({ p: [(bike[0] + bike[1]) / 2, 0.085, zz], s: [0.16, 0.01, 1.8], c: '#f4f2ec' })
    for (const tx of treeX) for (let zz = z0 + 3; zz < z1 - 1; zz += step) tree(tx, zz + (tx === treeX[1] ? step / 2 : 0), 0.95 + r() * 0.2, 4.4)
    // 잔디 위 나무
    for (const [x, z] of GARDEN_TREES) tree(x, z, 1 + r() * 0.35, 3.6)
    // 붉은 나무 정자: 기둥 + 난간 + 마루
    const { x: gx, z: gz, r: gr } = GAZEBO
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyls.push({ p: [gx + dx * gr, 1.45, gz + dz * gr], s: [0.14, 2.9, 0.14], c: '#8a2f25' })
    boxes.push({ p: [gx, 0.25, gz], s: [gr * 2 + 0.6, 0.5, gr * 2 + 0.6], c: '#b9a487' })
    for (const side of [-1, 1]) boxes.push({ p: [gx + side * gr, 0.95, gz], s: [0.1, 0.12, gr * 2], c: '#8a2f25' })
    boxes.push({ p: [gx, 0.95, gz + gr], s: [gr * 2, 0.12, 0.1], c: '#8a2f25' })
    boxes.push({ p: [gx, 2.75, gz], s: [gr * 2 + 0.3, 0.22, gr * 2 + 0.3], c: '#6e2a22' })
    // 나무 데크 카페: 회색 나무 마루 + 판자 줄 + 데크를 뚫고 자란 나무 + 동그란 테이블·의자
    const d = CAFE_DECK
    boxes.push({ p: [d.x, 0.12, d.z], s: [d.w, 0.24, d.d], c: '#8e8b84' })
    for (let k = -d.d / 2 + 0.5; k < d.d / 2; k += 0.5) lines.push({ p: [d.x, 0.245, d.z + k], s: [d.w, 0.01, 0.03], c: '#77746d' })
    for (const [tx, tz] of [[-4, -2], [3, 2.6], [-1, 3]]) tree(d.x + tx, d.z + tz, 1.1, 4.8)
    for (const [tx, tz] of [[-3, 1], [0, -1.5], [2.5, -0.8], [4.2, 1.8], [-1.5, 2]]) {
      cyls.push({ p: [d.x + tx, 0.95, d.z + tz], s: [0.45, 0.04, 0.45], c: '#2b2e30' })
      cyls.push({ p: [d.x + tx, 0.6, d.z + tz], s: [0.05, 0.7, 0.05], c: '#2b2e30' })
      for (const a of [0.4, 2.4, 4.3]) {
        const cx = d.x + tx + Math.cos(a) * 0.85
        const cz = d.z + tz + Math.sin(a) * 0.85
        boxes.push({ p: [cx, 0.68, cz], s: [0.45, 0.05, 0.45], c: '#2b2e30', r: [0, -a, 0] })
        boxes.push({ p: [cx + Math.cos(a) * 0.22, 0.95, cz + Math.sin(a) * 0.22], s: [0.05, 0.55, 0.45], c: '#2b2e30', r: [0, -a, 0] })
      }
    }
    // 버드나무: 굵은 줄기 + 둥근 머리 + 늘어진 가지
    const w = WILLOW
    cyls.push({ p: [w.x, 1.8, w.z], s: [0.45, 3.6, 0.45], c: '#4a3a2c' })
    crowns.push({ p: [w.x, 5.0, w.z], s: [3.6, 2.2, 3.6], c: '#9cc65a' })
    for (let k = 0; k < 14; k += 1) {
      const a = (k / 14) * Math.PI * 2
      crowns.push({ p: [w.x + Math.cos(a) * 3.1, 3.4, w.z + Math.sin(a) * 3.1], s: [0.8, 2.4, 0.8], c: k % 2 ? '#a9d06a' : '#8fbe50' })
    }
    // 피크닉 돗자리
    for (const [x, z] of PICNICKERS.slice(0, 3)) boxes.push({ p: [x, 0.04, z], s: [2.2, 0.02, 1.7], c: ['#f2e3c4', '#d8e7f2', '#f4d0d6'][Math.floor(r() * 3)] })
    return { boxes, cyls, crowns, lines }
  }, [])
  const sign = getSignTexture('🌳 해월 공원 · 음악 분수', '#2f5a3a', '#fbf3e4', 5)
  return (
    <>
      {/* 넓은 잔디 */}
      <mesh position={[(GARDEN.x0 + GARDEN.x1) / 2, 0.025, (GARDEN.z0 + GARDEN.z1) / 2]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[GARDEN.x1 - GARDEN.x0, GARDEN.z1 - GARDEN.z0]} />
        <meshStandardMaterial color="#7fb84f" roughness={1} />
      </mesh>
      {/* 분수 광장: 돌 포장 + 안쪽 테두리 */}
      <mesh geometry={GEO.cyl48} position={[FOUNTAIN.x, 0.04, FOUNTAIN.z]} scale={[FOUNTAIN.plaza, 0.06, FOUNTAIN.plaza * 0.8]}>
        <meshStandardMaterial color="#a9a59b" roughness={0.9} />
      </mesh>
      <mesh geometry={GEO.cyl48} position={[FOUNTAIN.x, 0.05, FOUNTAIN.z]} scale={[FOUNTAIN.rx + 2.5, 0.06, FOUNTAIN.rz + 2.5]}>
        <meshStandardMaterial color="#8d8a82" roughness={0.9} />
      </mesh>
      <MusicFountain />
      {/* 정자 지붕 */}
      <mesh position={[GAZEBO.x, 3.55, GAZEBO.z]} rotation-y={Math.PI / 4} scale={[GAZEBO.r * 1.85, 1.3, GAZEBO.r * 1.85]}>
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial color="#3a2f2c" roughness={0.8} flatShading />
      </mesh>
      {/* 공원 간판 (분수 광장 남쪽 입구) */}
      <group position={[-9.5, 0, 36]}>
        <mesh geometry={GEO.cyl8} position={[0, 1.2, 0]} scale={[0.08, 2.4, 0.08]} material={P} />
        <mesh position={[0, 2.3, 0.06]}>
          <planeGeometry args={[3.2, 0.7]} />
          <meshBasicMaterial map={sign} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <Instances geometry={GEO.box} material={P} items={boxes} />
      <Instances geometry={GEO.box} material={P} items={lines} />
      <Instances geometry={GEO.cyl8} material={P} items={cyls} />
      <Instances geometry={LOW_LEAF} material={LEAF} items={crowns} />
    </>
  )
}

export default function HjThemePark() {
  return (
    <group>
      <Grounds />
      <Forest />
      <Entrance />
      {/* 놀이기구·공원은 가까이 있을 때만 그려요 (성능). 열기구는 하늘에 떠 있어 멀리서도 보여요 */}
      <NearOnly radius={170} center={[0, 0, -60]}>
        <FerrisWheel />
        <Carousel />
        <SwingRides />
      </NearOnly>
      <NearOnly radius={200} center={[0, 0, -30]}>
        <ParkFacilities />
      </NearOnly>
      <BalloonField />
      <DecorBalloons />
      <BalloonRide />
      <NearOnly radius={150} center={[0, 0, 57]}>
        <GardenSet />
        <ParkLights />
      </NearOnly>
    </group>
  )
}

// ── 충돌 (물리 안에서 그려요: PalaceTourPresence) ──
export function ThemeParkColliders() {
  const boxes = useMemo(() => {
    const list = []
    const add = (x, y, z, w, h, d) => list.push([x, y, z, w, h, d])
    // 해월 공원: 음악 분수 물그릇(물 속으로 못 들어가게) · 정자 기둥 · 버드나무 줄기
    add(FOUNTAIN.x, 0.7, FOUNTAIN.z, FOUNTAIN.rx * 1.85, 1.4, FOUNTAIN.rz * 1.85)
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(GAZEBO.x + dx * GAZEBO.r, 1.5, GAZEBO.z + dz * GAZEBO.r, 0.3, 3, 0.3)
    add(WILLOW.x, 1.8, WILLOW.z, 0.9, 3.6, 0.9)
    for (const c of [...WHEEL_COLLIDERS, ...SWING_COLLIDERS, ...FACILITY_COLLIDERS]) add(...c) // 관람차 다리 · 그네 기둥·철탑 · 입구 문 기둥 · 매표소 · 매점
    // 회전목마: 마루·디딤단은 올라설 수 있게 아래 원기둥 충돌로 (CarouselColliders), 가운데 기둥만 막아요
    add(RIDES.carousel.x, 2.4, RIDES.carousel.z, 2.8, 4.8, 2.8)
    return list
  }, [])
  return (
    <RigidBody type="fixed" colliders={false} position={[PARK.x, 0, PARK.z]} name="HJ/theme_park">
      {boxes.map(([x, y, z, w, h, d], i) => (
        <CuboidCollider key={i} args={[w / 2, h / 2, d / 2]} position={[x, y, z]} />
      ))}
      {/* 회전목마 디딤단(0.16m) · 나무 마루(0.32m): 두 계단이라 걸어서 올라가요 */}
      <CylinderCollider args={[0.08, RIDES.carousel.r + 0.5]} position={[RIDES.carousel.x, 0.08, RIDES.carousel.z]} />
      <CylinderCollider args={[0.16, RIDES.carousel.r]} position={[RIDES.carousel.x, 0.16, RIDES.carousel.z]} />
    </RigidBody>
  )
}

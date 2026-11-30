import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { registerVehicle, updateAnchorSeats } from '../../../../components/movieZone/rideSeats.js'
import { sharedSeconds } from '../../../../components/movieZone/hjSync.js'
import { live } from '../../../timeOfDay.js'
import { RIDES } from './themeParkLayout.js'
import { RIDE_MAT, build, markTaken, nearestFree, seg, useRemoteTaken } from './rideKit.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 관람차 (11/29 · 혜진 영화·드라마 구역) — 사진 8장 참고
//  · 하얀 바퀴(두 겹 테·살·안쪽 고리) + 초록 A자 다리, 분홍·주황·청록 둥근 곤돌라 16칸
//  · 곤돌라 안: 마주 보는 파란 긴 의자 2개(한쪽에 2명씩 나란히 = 칸마다 4명) + 가운데 흰 탁자, 빨강·파랑 창틀, 큰 유리창
//  · 유리창이 허리 아래까지 내려와서 밖에서도 의자와 앉은 사람 다리가 보여요
// 타는 법: 바퀴가 한 칸씩 돌다가 10초 쉬어요 → 그때 맨 아래 칸 옆에서 E (가장 가까운 빈 의자에 앉아요).
//          한 바퀴(약 4분) 동안 공원·경복궁·경성거리를 내려다보고, 내 칸이 다시 맨 아래에 와서 멈추면 E로 내려요.
//          여러 칸에 여러 사람이 탈 수 있고, 다른 사람이 앉은 의자는 비켜 옆자리에 앉아요 (겹쳐 앉지 않아요).
// 밤: 테 전구 · 곤돌라 천장 조명 · 창틀 위 띠 조명이 켜져 야경을 보며 타요. 탄 동안은 1인칭 (IndoorView 'ride'): 아래를 보면 내 다리와 의자, 둘러보면 창밖 야경.

const N = 16
const STEP = 16 // 한 칸 도는 데 6초 + 쉬기 10초
const MOVE = 6
const HANG = 2.75 // 매단 점 → 곤돌라 바닥
const SEAT_Y = 0.47 // 의자 윗면 (바닥 기준)
const RIM_Z = 1.6 // 두 겹 테 사이 반폭

const WHITE = '#f4f3ee'
const LOOKS = [
  { body: '#e8789a', roof: '#4fb3a0', frame: '#d8322e' },
  { body: '#ee8a4a', roof: '#4fb3a0', frame: '#2f5fb5' },
  { body: '#4fb3a0', roof: '#e8789a', frame: '#d8322e' },
  { body: '#f2a0b4', roof: '#3fa0a8', frame: '#2f5fb5' },
]
// 곤돌라 (바닥 가운데 = 원점). 의자는 x축으로 마주 보고, 유리는 따로 (투명)
function cabinParts(look) {
  const BLUE = '#2d4f8f'
  const CREAM = '#efe6d2'
  const parts = [
    ['cyl', '#3a4f7a', [0, 0.04, 0], null, [1.1, 0.08, 1.04]], // 바닥
    ['bowl', look.body, [0, 0.3, 0], null, [1.18, 0.65, 1.12]], // 아래 둥근 몸체 (허리 0.3까지)
    ['tube', look.frame, [0, 0.32, 0], null, [1.2, 0.08, 1.14]], // 허리 띠
    ['tube', look.frame, [0, 1.85, 0], null, [1.19, 0.08, 1.13]], // 지붕 띠
    ['dome', look.roof, [0, 1.85, 0], null, [1.18, 0.5, 1.12]], // 지붕
    ['cyl', WHITE, [0, 2.4, 0], null, [0.16, 0.12, 0.16]],
    ['cyl', CREAM, [0, 1.83, 0], null, [0.95, 0.03, 0.9]], // 천장 판
  ]
  // 창틀 기둥 6개
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6
    parts.push(['box', look.frame, [Math.cos(a) * 1.16, 1.08, Math.sin(a) * 1.1], [0, -a, 0], [0.06, 1.55, 0.09]])
  }
  // 마주 보는 긴 의자 (크림 받침 + 파란 방석 + 파란 등받이)
  for (const sx of [-1, 1]) {
    parts.push(['box', CREAM, [sx * 0.8, 0.2, 0], null, [0.4, 0.4, 1.5]])
    parts.push(['box', BLUE, [sx * 0.78, 0.42, 0], null, [0.46, 0.1, 1.6]])
    parts.push(['box', BLUE, [sx * 1.0, 0.72, 0], [0, 0, sx * 0.14], [0.1, 0.5, 1.6]]) // 등받이 (눈높이보다 낮게 → 뒤 창밖도 보여요)
    parts.push(['box', CREAM, [sx * 1.0, 0.98, 0], [0, 0, sx * 0.14], [0.11, 0.06, 1.6]])
  }
  // 가운데 흰 탁자 (길쭉한 타원 + 기둥)
  parts.push(['sph', '#fbfaf6', [0, 0.72, 0], null, [0.17, 0.03, 0.52]])
  parts.push(['cyl', '#d9dde2', [0, 0.36, 0], null, [0.035, 0.72, 0.035]])
  // 매다는 막대
  parts.push(seg('cyl', WHITE, [0, 2.4, 0], [0, HANG, 0], 0.07))
  return parts
}
// 좌석 4개 (바닥 기준): 왼쪽 의자 2명 → +x 바라봄, 오른쪽 의자 2명 → -x 바라봄. 나란히 0.84m 간격
const SEATS = [
  { p: [-0.74, SEAT_Y, -0.42], ry: Math.PI / 2 },
  { p: [-0.74, SEAT_Y, 0.42], ry: Math.PI / 2 },
  { p: [0.74, SEAT_Y, -0.42], ry: -Math.PI / 2 },
  { p: [0.74, SEAT_Y, 0.42], ry: -Math.PI / 2 },
]

const GLASS_MAT = new THREE.MeshStandardMaterial({ color: '#a8dbe4', transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false })
const LIGHT_MAT = new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffe3a8', emissiveIntensity: 0.2 })
const LED_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffd9f0', emissiveIntensity: 0.1 })
const BULB_MAT = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffd27a', emissiveIntensity: 0.6, roughness: 0.4 })
const WHEEL_MAT = new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.35, metalness: 0.35 })
const LEG_MAT = new THREE.MeshStandardMaterial({ color: '#3a9a7a', roughness: 0.45, metalness: 0.3 })
const BULB_GEO = new THREE.SphereGeometry(1, 8, 6)
const GLASS_GEO = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true)
const LIGHT_GEO = new THREE.CircleGeometry(0.42, 20)
const LED_GEO = new THREE.TorusGeometry(1, 0.03, 6, 32)

const smooth01 = (x) => THREE.MathUtils.smoothstep(x, 0, 1)
// 바퀴 각도 (한 칸씩 돌고 쉬기) + 지금 맨 아래에서 쉬고 있는 칸 (없으면 -1)
function wheelAt(t) {
  const k = Math.floor(t / STEP)
  const u = t - k * STEP
  const d = (Math.PI * 2) / N
  if (u < MOVE) return { phi: (k + smooth01(u / MOVE)) * d, bottom: -1 }
  const bottom = ((-(k + 1) % N) + N) % N
  return { phi: (k + 1) * d, bottom: u > MOVE + 0.3 && u < STEP - 0.3 ? bottom : -1 }
}

export default function FerrisWheel() {
  const { x, z, r } = RIDES.wheel
  const hub = r + HANG + 0.35 // 맨 아래 칸 바닥이 땅 위 0.35m
  const wheel = useRef(null)
  const uprights = useRef([])
  const cabins = useRef([])
  const anchors = useRef(Array.from({ length: N }, () => []))
  const geos = useMemo(() => LOOKS.map((l) => build(cabinParts(l))), [])
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos])
  const vehicles = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => {
        const v = { id: `park_wheel_${i}`, label: '관람차', stopped: false, w: 2.4, l: 2.4, reach: 1.6, seats: [] }
        v.pickSeat = (px, pz) => nearestFree(v, px, pz)
        return v
      }),
    [],
  )
  useEffect(() => {
    const offs = vehicles.map((v) => registerVehicle(v))
    return () => offs.forEach((off) => off())
  }, [vehicles])
  const remoteTaken = useRemoteTaken()

  const { spokes, bulbs, truss } = useMemo(() => {
    const spokes = []
    const bulbs = []
    const truss = []
    const inner = r * 0.55
    for (let i = 0; i < 32; i += 1) {
      const a = (i / 32) * Math.PI * 2
      for (const dz of [-RIM_Z, RIM_Z]) spokes.push({ p: [(Math.cos(a) * r) / 2, (Math.sin(a) * r) / 2, dz * 0.6], s: [0.05, r, 0.05], r: [0, 0, a + Math.PI / 2] })
    }
    for (let i = 0; i < N * 2; i += 1) {
      const a = (i / (N * 2)) * Math.PI * 2
      const b = ((i + 1) / (N * 2)) * Math.PI * 2
      // 테와 안쪽 고리 사이 삼각 버팀
      for (const dz of [-RIM_Z, RIM_Z]) {
        const x0 = Math.cos(a) * r
        const y0 = Math.sin(a) * r
        const x1 = Math.cos(b) * inner
        const y1 = Math.sin(b) * inner
        truss.push({ p: [(x0 + x1) / 2, (y0 + y1) / 2, dz], s: [0.1, Math.hypot(x1 - x0, y1 - y0), 0.1], r: [0, 0, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2] })
      }
    }
    for (let i = 0; i < 64; i += 1) {
      const a = (i / 64) * Math.PI * 2
      for (const dz of [-RIM_Z, RIM_Z]) bulbs.push({ p: [Math.cos(a) * (r + 0.2), Math.sin(a) * (r + 0.2), dz], s: [0.11, 0.11, 0.11] })
    }
    return { spokes, bulbs, truss }
  }, [r])

  // [11/30] 탈것 자리를 카메라보다 먼저 옮겨요 (1인칭 떨림 방지)
  useFrame(() => {
    const t = sharedSeconds()
    const { phi, bottom } = wheelAt(t)
    if (wheel.current) wheel.current.rotation.z = phi
    for (const u of uprights.current) if (u) u.rotation.z = -phi
    vehicles.forEach((v, i) => {
      v.stopped = i === bottom
      updateAnchorSeats(v, cabins.current[i], anchors.current[i], [0, 0.05, 2.6])
      markTaken(v, remoteTaken.current)
      v.seats.forEach((seat, j) => {
        if (!seat.name) seat.name = `관람차 ${i + 1}번 칸 (${j < 2 ? '왼쪽' : '오른쪽'} 의자)`
      })
    })
    const night = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    BULB_MAT.emissiveIntensity = 0.6 + night * 2.2
    LIGHT_MAT.emissiveIntensity = 0.2 + night * 2.0
    LED_MAT.emissiveIntensity = 0.1 + night * 1.8
    GLASS_MAT.opacity = 0.26 - night * 0.08 // 밤엔 유리를 조금 더 맑게 (야경이 잘 보이게)
  }, -2)

  return (
    <group position={[x, 0, z]} rotation-y={Math.PI / 2}>
      {/* 타는 곳 바닥 + 초록 A자 다리 4개 + 굴대 */}
      <mesh geometry={GEO.cyl48} position={[0, 0.03, 0]} scale={[6.5, 0.06, 4.2]}>
        <meshStandardMaterial color="#d9cdb4" roughness={0.9} />
      </mesh>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} geometry={GEO.cyl8} material={LEG_MAT} {...(() => {
            const a = [sx * 4.6, 0, sz * 2.7]
            const b = [0, hub, sz * 2.0]
            const s = seg('cyl', '', a, b, 0.24)
            return { position: s[2], quaternion: s[5], scale: s[4] }
          })()} />
        )),
      )}
      <mesh geometry={GEO.cyl} material={WHEEL_MAT} position={[0, hub, 0]} rotation-x={Math.PI / 2} scale={[0.5, 5.6, 0.5]} />
      <group ref={wheel} position={[0, hub, 0]}>
        <mesh geometry={GEO.cyl} material={WHEEL_MAT} rotation-x={Math.PI / 2} scale={[1.1, 3.4, 1.1]} />
        {[-RIM_Z, RIM_Z].map((dz) => (
          <group key={dz}>
            <mesh position={[0, 0, dz]} material={WHEEL_MAT}>
              <torusGeometry args={[r, 0.16, 8, 96]} />
            </mesh>
            <mesh position={[0, 0, dz]} material={WHEEL_MAT}>
              <torusGeometry args={[r * 0.55, 0.12, 8, 64]} />
            </mesh>
          </group>
        ))}
        <Instances geometry={GEO.box} material={WHEEL_MAT} items={spokes} />
        <Instances geometry={GEO.box} material={WHEEL_MAT} items={truss} />
        <Instances geometry={BULB_GEO} material={BULB_MAT} items={bulbs} />
        {Array.from({ length: N }, (_, i) => {
          const a = -Math.PI / 2 + (i / N) * Math.PI * 2
          return (
            <group key={i} position={[Math.cos(a) * r, Math.sin(a) * r, 0]}>
              {/* 두 테를 잇는 굴대 (곤돌라를 매다는 곳) */}
              <mesh geometry={GEO.cyl8} material={WHEEL_MAT} rotation-x={Math.PI / 2} scale={[0.09, RIM_Z * 2, 0.09]} />
              <group ref={(el) => (uprights.current[i] = el)}>
                <group ref={(el) => (cabins.current[i] = el)} position={[0, -HANG, 0]}>
                  <mesh geometry={geos[i % geos.length]} material={RIDE_MAT} />
                  <mesh geometry={GLASS_GEO} material={GLASS_MAT} position={[0, 1.08, 0]} scale={[1.17, 1.53, 1.11]} />
                  <mesh geometry={LIGHT_GEO} material={LIGHT_MAT} position={[0, 1.81, 0]} rotation-x={Math.PI / 2} />
                  <mesh geometry={LED_GEO} material={LED_MAT} position={[0, 1.9, 0]} rotation-x={Math.PI / 2} scale={[1.2, 1.14, 1]} />
                  {SEATS.map((s, j) => (
                    <group key={j} ref={(el) => (anchors.current[i][j] = el)} position={s.p} rotation-y={s.ry} />
                  ))}
                </group>
              </group>
            </group>
          )
        })}
      </group>
    </group>
  )
}

// 충돌: 다리 발 4곳만 (가운데 맨 아래 칸 옆은 비워서 걸어가 탈 수 있게). 공원 기준 [x, y, z, w, h, d]
// 바퀴 그룹이 y축으로 90° 돌아 있어서 (바퀴 기준 x, z) → (공원 기준 +z, -x)
export const WHEEL_COLLIDERS = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [RIDES.wheel.x + sz * 2.7, 1.5, RIDES.wheel.z - sx * 4.6, 1.0, 3, 1.0]))

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { registerVehicle, updateAnchorSeats } from '../../../../components/movieZone/rideSeats.js'
import { sharedSeconds } from '../../../../components/movieZone/hjSync.js'
import { usePalaceSeatStore } from '../../../../components/movieZone/palaceSeating.js'
import { live } from '../../../timeOfDay.js'
import { RIDES } from './themeParkLayout.js'
import { RIDE_MAT, build, canvasTex, glowMat, markTaken, nearestFree, rideAt, seg, useRemoteTaken } from './rideKit.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 그네 놀이기구 두 개 (11/29 · 혜진 영화·드라마 구역) — 사진 2장 참고
//  · 회전그네 (사진 1): 주황·노랑 그림 지붕(초록 덩굴무늬·타원 거울·빨간 테 흰 점) 아래 사슬 그네 16개
//  · 하늘 그네 타워 (사진 2): 빨강·파랑·노랑 철탑을 따라 분홍 고리와 별 모양 팔 16개가 높이 올라가요
// 움직임: 멈춰서 땅까지 "내려와" 있을 때(20초) 빈 의자 옆에서 E로 타기 →
//          천천히 돌면서 위로 "올라가고", 빨리 돌면 의자가 바깥으로 날아올라요 → 다시 내려와 멈추면 E로 내려요.
// 의자는 한 사람씩: 다른 사람이 앉은 의자는 고를 수 없어서 겹쳐 앉지 않아요. 사진 속 사람들은 넣지 않았어요.
// 모든 움직임은 서버 시계(sharedSeconds) → 접속한 모든 사람 화면에서 같은 높이·같은 각도예요.

const smooth01 = (x) => THREE.MathUtils.smoothstep(x, 0, 1)
// 올라가는 정도 0~1 (운행 시작 rise초 동안 올라가고, 끝나기 rise초 전부터 내려와요)
function liftAt(s, rise, ride) {
  if (s < 0) return 0
  if (s < rise) return smooth01(s / rise)
  if (s > ride - rise) return smooth01((ride - s) / rise)
  return 1
}

const SILVER = '#c9ced4'
const BULB_MAT = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffd27a', emissiveIntensity: 0.7, roughness: 0.4 })
const ARROW_MAT = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb800', emissiveIntensity: 0.9 })
const BULB_GEO = new THREE.SphereGeometry(1, 8, 6)
const _v = new THREE.Vector3()

// 그네 의자 (기준점 = 사슬이 매달린 점, 의자는 +z를 바라봐요). L = 사슬 길이, hood = 머리 위 덮개(하늘 그네 타워)
function chairParts(color, L, hood) {
  const parts = [
    seg('cyl', SILVER, [0.05, 0, 0], [0.26, -L + 0.66, -0.2], 0.014),
    seg('cyl', SILVER, [-0.05, 0, 0], [-0.26, -L + 0.66, -0.2], 0.014),
    seg('cyl', SILVER, [0.05, 0, 0], [0.26, -L + 0.36, 0.22], 0.012),
    seg('cyl', SILVER, [-0.05, 0, 0], [-0.26, -L + 0.36, 0.22], 0.012),
    ['box', color, [0, -L, 0], null, [0.54, 0.08, 0.5]], // 좌판 (윗면 -L + 0.04)
    ['box', color, [0, -L + 0.33, -0.25], [-0.12, 0, 0], [0.54, 0.66, 0.07]], // 등판
    ['box', '#3a3f46', [0.28, -L + 0.18, -0.02], null, [0.04, 0.36, 0.5]], // 옆 틀
    ['box', '#3a3f46', [-0.28, -L + 0.18, -0.02], null, [0.04, 0.36, 0.5]],
    ['cyl', SILVER, [0, -L + 0.36, 0.24], [0, 0, Math.PI / 2], [0.022, 0.6, 0.022]], // 앞 안전 막대
    ['box', '#3a3f46', [0, -L - 0.42, 0.34], null, [0.46, 0.04, 0.12]], // 발판
    seg('cyl', '#3a3f46', [0.2, -L - 0.04, 0.2], [0.2, -L - 0.42, 0.34], 0.015),
    seg('cyl', '#3a3f46', [-0.2, -L - 0.04, 0.2], [-0.2, -L - 0.42, 0.34], 0.015),
  ]
  if (hood) {
    parts.push(['box', color, [0, -L + 0.86, -0.12], [0.35, 0, 0], [0.6, 0.06, 0.62]])
    parts.push(['box', '#ffffff', [0, -L + 0.7, -0.27], null, [0.56, 0.18, 0.05]])
  }
  return parts
}

// ── 공용 그네 놀이기구 몸체 ──
// cfg: id·label·n(의자 수)·pivotR(매단 점 반지름)·pivotY·L(사슬)·low/high(운반 고리 높이)·rise·sched(rideAt)·maxSwing·wave·colors·hood·exitR
// Static = 땅에 서 있는 부분, Carrier = 오르내리며 도는 부분 (지붕·고리·팔)
function SwingCore({ cfg, x, z, Static, Carrier, onNight }) {
  const root = useRef(null)
  const lift = useRef(null)
  const tilt = useRef(null)
  const spin = useRef(null)
  const pivots = useRef([])
  const anchors = useRef([])
  const arrow = useRef(null)
  const geos = useMemo(() => cfg.colors.map((c) => build(chairParts(c, cfg.L, cfg.hood))), [cfg])
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos])
  const ids = useMemo(() => Array.from({ length: cfg.n }, (_, i) => `s${i}`), [cfg.n])
  const vehicle = useMemo(() => {
    const v = { id: cfg.id, label: cfg.label, stopped: true, w: (cfg.pivotR + 1.2) * 2, l: (cfg.pivotR + 1.2) * 2, reach: 0.8, seats: [], center: [0, 0] }
    v.pickSeat = (px, pz) => nearestFree(v, px, pz)
    v.exitOf = (seat) => {
      const [cx, cz] = v.center
      let dx = seat.position[0] - cx
      let dz = seat.position[2] - cz
      const len = Math.hypot(dx, dz) || 1
      dx /= len
      dz /= len
      return [cx + dx * cfg.exitR, 0.1, cz + dz * cfg.exitR]
    }
    return v
  }, [cfg])
  useEffect(() => registerVehicle(vehicle), [vehicle])
  const remoteTaken = useRemoteTaken()

  // [11/30] 탈것 자리를 카메라보다 먼저 옮겨요 (1인칭 떨림 방지)
  useFrame(() => {
    const t = sharedSeconds()
    const r = rideAt(t, cfg.sched)
    const up = liftAt(r.s, cfg.rise, cfg.sched.ride)
    if (lift.current) lift.current.position.y = cfg.low + (cfg.high - cfg.low) * up
    if (spin.current) spin.current.rotation.y = r.angle
    if (tilt.current) {
      const w = cfg.wave * r.k
      tilt.current.rotation.x = w * Math.sin(r.angle * 0.3)
      tilt.current.rotation.z = w * Math.cos(r.angle * 0.3)
    }
    const swing = cfg.maxSwing * r.k * r.k
    for (const p of pivots.current) if (p) p.rotation.z = swing
    vehicle.stopped = r.stopped
    if (root.current) {
      _v.set(0, 0, 0)
      root.current.localToWorld(_v)
      vehicle.center[0] = _v.x
      vehicle.center[1] = _v.z
    }
    updateAnchorSeats(vehicle, root.current, anchors.current, [0, 0.1, cfg.exitR], ids)
    markTaken(vehicle, remoteTaken.current)
    vehicle.seats.forEach((seat, i) => {
      if (!seat.name) seat.name = `${cfg.label} ${i + 1}번 의자`
    })
    // 고른 의자 위 금빛 화살표
    const a = arrow.current
    if (a && root.current) {
      const { seated, nearby } = usePalaceSeatStore.getState()
      const pick = !seated && nearby?.board === vehicle ? nearby.seat : null
      a.visible = Boolean(pick)
      if (pick) {
        _v.fromArray(pick.surface)
        root.current.worldToLocal(_v)
        a.position.set(_v.x, _v.y + 1.35 + Math.sin(t * 4) * 0.08, _v.z)
        a.rotation.y = t * 2
      }
    }
    const night = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    BULB_MAT.emissiveIntensity = 0.7 + night * 2.0
    onNight?.(night)
  }, -2)

  return (
    <group ref={root} position={[x, 0, z]}>
      <Static />
      <group ref={lift} position={[0, cfg.low, 0]}>
        <group ref={tilt}>
          <group ref={spin}>
            <Carrier />
            {Array.from({ length: cfg.n }, (_, i) => (
              <group key={i} rotation-y={(i / cfg.n) * Math.PI * 2}>
                <group ref={(el) => (pivots.current[i] = el)} position={[cfg.pivotR, cfg.pivotY, 0]}>
                  {/* 의자는 도는 방향(팔 기준 -z)을 바라봐요 */}
                  <group rotation-y={Math.PI}>
                    <mesh geometry={geos[i % geos.length]} material={RIDE_MAT} />
                    <group ref={(el) => (anchors.current[i] = el)} position={[0, -cfg.L + 0.04, 0.02]} />
                  </group>
                </group>
              </group>
            ))}
          </group>
        </group>
      </group>
      <mesh ref={arrow} visible={false} rotation-x={Math.PI} scale={[0.18, 0.32, 0.18]} geometry={GEO.cone} material={ARROW_MAT} />
    </group>
  )
}

// ── 회전그네 (사진 1) ──
// 지붕 옆띠: 주황 바탕 + 빨간 테에 흰 점 + 청록 테 타원 그림 + 초록 덩굴무늬
const swingBandTex = () =>
  canvasTex('sw-band', 1024, 192, (ctx, W, H) => {
    ctx.fillStyle = '#eaa43c'
    ctx.fillRect(0, 0, W, H)
    for (const y of [0, H - 26]) {
      ctx.fillStyle = '#c8322a'
      ctx.fillRect(0, y, W, 26)
      ctx.fillStyle = '#fff6e6'
      for (let x = 8; x < W; x += 22) {
        ctx.beginPath()
        ctx.arc(x, y + 13, 5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    for (let k = 0; k < 4; k += 1) {
      const cx = (k + 0.5) * (W / 4)
      ctx.fillStyle = '#2f8f8a'
      ctx.beginPath()
      ctx.ellipse(cx, H / 2, 74, 52, 0, 0, Math.PI * 2)
      ctx.fill()
      const g = ctx.createLinearGradient(cx, 50, cx, 140)
      g.addColorStop(0, '#d9b38a')
      g.addColorStop(1, '#5a3f30')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(cx, H / 2, 62, 42, 0, 0, Math.PI * 2)
      ctx.fill()
      // 덩굴무늬
      const fx = k * (W / 4)
      ctx.strokeStyle = '#3f8a5a'
      ctx.lineWidth = 7
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(fx + s * 30, H / 2, 22, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2.4 : Math.PI * 1.4)
        ctx.stroke()
      }
      ctx.fillStyle = '#c8322a'
      ctx.beginPath()
      ctx.arc(fx, H / 2, 9, 0, Math.PI * 2)
      ctx.fill()
    }
  }, 5)
// 지붕 아래면: 바깥 빨간 테 · 노랑 바탕 · 타원 그림 8개 · 초록 덩굴 · 가운데 빨강
const swingUnderTex = () =>
  canvasTex('sw-under', 512, 512, (ctx, S) => {
    const c = S / 2
    ctx.fillStyle = '#c8322a'
    ctx.fillRect(0, 0, S, S)
    ctx.fillStyle = '#f0c14e'
    ctx.beginPath()
    ctx.arc(c, c, c - 22, 0, Math.PI * 2)
    ctx.fill()
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2
      ctx.save()
      ctx.translate(c + Math.cos(a) * 160, c + Math.sin(a) * 160)
      ctx.rotate(a)
      ctx.fillStyle = '#2f8f8a'
      ctx.beginPath()
      ctx.ellipse(0, 0, 44, 30, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#7a5440'
      ctx.beginPath()
      ctx.ellipse(0, 0, 36, 23, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.strokeStyle = '#3f8a5a'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.arc(c + Math.cos(a + 0.4) * 110, c + Math.sin(a + 0.4) * 110, 26, 0, Math.PI * 1.3)
      ctx.stroke()
    }
    ctx.fillStyle = '#c8322a'
    ctx.beginPath()
    ctx.arc(c, c, 58, 0, Math.PI * 2)
    ctx.fill()
  })
const swingRoofTex = () =>
  canvasTex('sw-roof', 512, 64, (ctx, W, H) => {
    const cols = ['#d8402e', '#f2b23a', '#e8742e', '#f2d04a']
    for (let i = 0; i < 24; i += 1) {
      ctx.fillStyle = cols[i % cols.length]
      ctx.fillRect((i * W) / 24, 0, W / 24 + 1, H)
    }
  })

const WAVE_CFG = {
  id: 'park_swing', label: '회전그네', n: 16, pivotR: 3.9, pivotY: -0.5, L: 4.5, low: 5.6, high: 8.6, rise: 5,
  sched: { load: 20, ride: 36, ramp: 5, w: 1.25 }, maxSwing: 0.78, wave: 0.1, hood: false, exitR: 5.8,
  colors: ['#f08a2a', '#f2c33a', '#4fb36a', '#e2463c', '#3b8fd9'],
}
export function WaveSwinger() {
  const { x, z } = RIDES.swing
  const mats = useMemo(() => ({
    band: glowMat(swingBandTex(), '#eaa43c', { side: THREE.DoubleSide }),
    under: glowMat(swingUnderTex(), '#f0c14e', { side: THREE.DoubleSide }),
    roof: glowMat(swingRoofTex(), '#e8742e', { side: THREE.DoubleSide }),
    pole: new THREE.MeshStandardMaterial({ color: '#2f8f8a', roughness: 0.4, metalness: 0.3 }),
    gold: new THREE.MeshStandardMaterial({ color: '#e0b84a', roughness: 0.3, metalness: 0.6 }),
  }), [])
  const bulbs = useMemo(() => {
    const out = []
    for (let k = 0; k < 64; k += 1) {
      const a = (k / 64) * Math.PI * 2
      for (const y of [-0.48, 0.48]) out.push({ p: [Math.sin(a) * 4.32, y, Math.cos(a) * 4.32], s: [0.07, 0.07, 0.07] })
    }
    return out
  }, [])
  const Static = useMemo(
    () =>
      function WaveStatic() {
        return (
          <>
            <mesh geometry={GEO.cyl48} position={[0, 0.06, 0]} scale={[6.4, 0.12, 6.4]}>
              <meshStandardMaterial color="#d9cdb4" roughness={0.9} />
            </mesh>
            <mesh geometry={GEO.cyl} position={[0, 0.3, 0]} scale={[1.4, 0.6, 1.4]} material={mats.pole} />
            <mesh geometry={GEO.cyl} position={[0, 2.6, 0]} scale={[0.55, 5.2, 0.55]} material={mats.pole} />
            <mesh geometry={GEO.cyl} position={[0, 5.15, 0]} scale={[0.68, 0.2, 0.68]} material={mats.gold} />
          </>
        )
      },
    [mats],
  )
  const Carrier = useMemo(
    () =>
      function WaveCarrier() {
        return (
          <>
            {/* 올라갈 때 기둥 속에서 빠져나오는 안쪽 기둥 */}
            <mesh geometry={GEO.cyl} position={[0, -2.4, 0]} scale={[0.42, 4.8, 0.42]} material={mats.gold} />
            <mesh position={[0, 0, 0]} material={mats.band}>
              <cylinderGeometry args={[4.3, 4.3, 1.0, 64, 1, true]} />
            </mesh>
            <mesh position={[0, -0.5, 0]} rotation-x={Math.PI / 2} material={mats.under}>
              <circleGeometry args={[4.3, 48]} />
            </mesh>
            <mesh position={[0, 1.35, 0]} material={mats.roof}>
              <coneGeometry args={[4.55, 1.7, 48, 1, true]} />
            </mesh>
            <mesh geometry={GEO.cyl} position={[0, 2.3, 0]} scale={[0.5, 0.4, 0.5]} material={mats.band} />
            <mesh geometry={GEO.sphere} position={[0, 2.75, 0]} scale={[0.3, 0.3, 0.3]} material={mats.gold} />
            <mesh geometry={GEO.cone} position={[0, 3.3, 0]} scale={[0.1, 0.8, 0.1]} material={mats.gold} />
            <Instances geometry={BULB_GEO} material={BULB_MAT} items={bulbs} />
          </>
        )
      },
    [mats, bulbs],
  )
  const onNight = (n) => {
    mats.band.emissiveIntensity = 0.05 + n * 0.5
    mats.under.emissiveIntensity = 0.05 + n * 0.6
  }
  return <SwingCore cfg={WAVE_CFG} x={x} z={z} Static={Static} Carrier={Carrier} onNight={onNight} />
}

// ── 하늘 그네 타워 (사진 2) ──
const TOWER_H = 32
const STAR_CFG = {
  id: 'park_star', label: '하늘 그네', n: 16, pivotR: 7.4, pivotY: 0.35, L: 4.4, low: 4.65, high: 23, rise: 12,
  sched: { load: 20, ride: 48, ramp: 8, w: 1.0 }, maxSwing: 0.85, wave: 0, hood: true, exitR: 9.4,
  colors: ['#2f6fd1', '#f2c33a', '#e2463c', '#f08a2a'],
}
const TOWER_COLORS = ['#e2463c', '#2f6fd1', '#f2c33a', '#4fb36a']
const ARM_COLORS = ['#4fb36a', '#f2c33a', '#e2463c', '#2f6fd1']
export function StarFlyer() {
  const { x, z } = RIDES.star
  const mats = useMemo(() => ({
    pink: new THREE.MeshStandardMaterial({ color: '#e0508a', roughness: 0.4, metalness: 0.2 }),
    lattice: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.2 }),
    gold: new THREE.MeshStandardMaterial({ color: '#f2c33a', roughness: 0.35, metalness: 0.4 }),
  }), [])
  // 철탑: 모서리 기둥 4개 + 층마다 X자 버팀대 (빨강·파랑·노랑·초록 번갈아)
  const tower = useMemo(() => {
    const out = []
    const h = 0.75
    for (const [i, [sx, sz]] of [[1, 1], [1, -1], [-1, -1], [-1, 1]].entries()) out.push({ p: [sx * h, TOWER_H / 2, sz * h], s: [0.14, TOWER_H, 0.14], c: TOWER_COLORS[i] })
    for (let y = 0.8; y < TOWER_H - 0.5; y += 1.6) {
      const c = TOWER_COLORS[Math.floor(y / 1.6) % TOWER_COLORS.length]
      for (const [px, pz, ry] of [[0, h, 0], [0, -h, 0], [h, 0, Math.PI / 2], [-h, 0, Math.PI / 2]]) {
        out.push({ p: [px, y, pz], s: [1.5, 0.08, 0.08], r: [0, ry, 0], c })
        out.push({ p: [px, y + 0.8, pz], s: [0.07, 2.15, 0.07], r: [0, ry, (Math.PI / 2 - 0.82) * (Math.floor(y) % 2 ? 1 : -1)], c })
      }
    }
    return out
  }, [])
  // 별 모양 팔: 위·아래 막대 + 끝 버팀대 + 끝 전구
  const arms = useMemo(() => {
    const out = []
    const bulbs = []
    for (let i = 0; i < STAR_CFG.n; i += 1) {
      const a = (i / STAR_CFG.n) * Math.PI * 2
      const c = ARM_COLORS[i % ARM_COLORS.length]
      const dir = [Math.cos(a), -Math.sin(a)] // rotation-y a 의 +x 방향
      const from = 1.7
      const to = STAR_CFG.pivotR
      for (const [y0, y1] of [[0.55, 0.45], [-0.4, 0.3]]) {
        const mx = (dir[0] * (from + to)) / 2
        const mz = (dir[1] * (from + to)) / 2
        const len = to - from
        out.push({ p: [mx, (y0 + y1) / 2, mz], s: [len, 0.1, 0.1], r: [0, a, Math.atan2(y1 - y0, len)], c })
      }
      out.push({ p: [dir[0] * (to - 0.1), 0.4, dir[1] * (to - 0.1)], s: [0.08, 0.9, 0.08], r: [0, a, 0], c })
      bulbs.push({ p: [dir[0] * (to + 0.12), 0.5, dir[1] * (to + 0.12)], s: [0.1, 0.1, 0.1] })
      bulbs.push({ p: [dir[0] * ((from + to) / 2), 0.62, dir[1] * ((from + to) / 2)], s: [0.08, 0.08, 0.08] })
    }
    return { out, bulbs }
  }, [])
  const crownBulbs = useMemo(() => Array.from({ length: 24 }, (_, k) => {
    const a = (k / 24) * Math.PI * 2
    return { p: [Math.cos(a) * 1.9, TOWER_H + 0.9, Math.sin(a) * 1.9], s: [0.1, 0.1, 0.1] }
  }), [])
  const Static = useMemo(
    () =>
      function StarStatic() {
        return (
          <>
            <mesh geometry={GEO.cyl48} position={[0, 0.06, 0]} scale={[10.4, 0.12, 10.4]}>
              <meshStandardMaterial color="#d9cdb4" roughness={0.9} />
            </mesh>
            <mesh geometry={GEO.box} position={[0, 0.4, 0]} scale={[2.4, 0.8, 2.4]}>
              <meshStandardMaterial color="#8a8f98" roughness={0.8} />
            </mesh>
            <Instances geometry={GEO.box} material={mats.lattice} items={tower} />
            {/* 꼭대기 왕관: 분홍 고리 + 노란 왕관 + 둥근 고리 + 뾰족탑 */}
            <mesh geometry={GEO.cyl} position={[0, TOWER_H + 0.3, 0]} scale={[1.9, 0.6, 1.9]} material={mats.pink} />
            {Array.from({ length: 8 }, (_, k) => {
              const a = (k / 8) * Math.PI * 2
              return <mesh key={k} geometry={GEO.cone} position={[Math.cos(a) * 1.6, TOWER_H + 1.2, Math.sin(a) * 1.6]} scale={[0.28, 0.9, 0.28]} material={mats.gold} />
            })}
            {[0, Math.PI / 2].map((ry) => (
              <mesh key={ry} position={[0, TOWER_H + 2.4, 0]} rotation-y={ry}>
                <torusGeometry args={[1.3, 0.07, 6, 32]} />
                <meshStandardMaterial color="#f2c33a" roughness={0.35} metalness={0.4} />
              </mesh>
            ))}
            <mesh geometry={GEO.cone} position={[0, TOWER_H + 4.2, 0]} scale={[0.12, 1.4, 0.12]} material={mats.gold} />
            <Instances geometry={BULB_GEO} material={BULB_MAT} items={crownBulbs} />
          </>
        )
      },
    [mats, tower, crownBulbs],
  )
  const Carrier = useMemo(
    () =>
      function StarCarrier() {
        return (
          <>
            <mesh geometry={GEO.cyl} position={[0, 0, 0]} scale={[1.75, 1.3, 1.75]} material={mats.pink} />
            <mesh position={[0, 0.66, 0]} rotation-x={Math.PI / 2}>
              <torusGeometry args={[1.75, 0.1, 6, 32]} />
              <meshStandardMaterial color="#f2c33a" roughness={0.35} metalness={0.4} />
            </mesh>
            <mesh position={[0, -0.66, 0]} rotation-x={Math.PI / 2}>
              <torusGeometry args={[1.75, 0.1, 6, 32]} />
              <meshStandardMaterial color="#2f6fd1" roughness={0.35} metalness={0.4} />
            </mesh>
            <Instances geometry={GEO.box} material={mats.lattice} items={arms.out} />
            <Instances geometry={BULB_GEO} material={BULB_MAT} items={arms.bulbs} />
          </>
        )
      },
    [mats, arms],
  )
  return <SwingCore cfg={STAR_CFG} x={x} z={z} Static={Static} Carrier={Carrier} />
}

// 그네 둘 다 (HjThemePark에서 놀이기구 묶음 안에 놓아요)
export default function SwingRides() {
  return (
    <>
      <WaveSwinger />
      <StarFlyer />
    </>
  )
}

// 충돌용: 회전그네 기둥·하늘 그네 타워 철탑 (공원 기준 좌표 [x, y, z, w, h, d])
export const SWING_COLLIDERS = [
  [RIDES.swing.x, 2.6, RIDES.swing.z, 2.8, 5.2, 2.8],
  [RIDES.star.x, TOWER_H / 2, RIDES.star.z, 2.6, TOWER_H, 2.6],
]
// 의자 매단 점의 바깥 반지름 (숲 비우기 등에서 참고)
export const SWING_REACH = { swing: WAVE_CFG.pivotR + Math.sin(WAVE_CFG.maxSwing) * WAVE_CFG.L, star: STAR_CFG.pivotR + Math.sin(STAR_CFG.maxSwing) * STAR_CFG.L }

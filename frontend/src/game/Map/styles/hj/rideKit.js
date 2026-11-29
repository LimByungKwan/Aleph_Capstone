import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useRemoteSeats } from '../../../../components/movieZone/hjSync.js'
import { usePalaceSeatStore } from '../../../../components/movieZone/palaceSeating.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 놀이기구 공용 도구 (11/29 · 혜진 영화·드라마 구역)
// 회전목마(HjCarousel) · 회전그네·하늘 그네 타워(HjSwingRides) · 관람차(HjFerrisWheel)가 같이 써요.
//  · build(): 여러 도형을 색과 함께 한 덩어리로 합쳐 "그리기 1번"으로 (말·의자·곤돌라 수십 개를 가볍게)
//  · canvasTex(): 캔버스 무늬 (한 번만 그려요)
//  · rideAt(): 서버 시계로 "멈춤(타고 내리기) → 서서히 빨라짐 → 돌기 → 서서히 멈춤" 회전 각도
//  · useRemoteTaken()/markTaken(): 다른 사람이 앉은 자리는 "빈자리"가 아니에요

export const BASE = {
  sph: new THREE.SphereGeometry(1, 14, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(1, 1, 10),
  bowl: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), // 아래 반구
  dome: new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), // 위 반구
  tube: new THREE.CylinderGeometry(1, 1, 1, 18, 1, true), // 뚜껑 없는 원통
  ring: new THREE.TorusGeometry(1, 0.06, 6, 24), // 얇은 고리 (scale로 굵기는 함께 커져요)
  oct: new THREE.CylinderGeometry(1, 1, 1, 8), // 팔각 기둥 (매표소)
  octCone: new THREE.ConeGeometry(1, 1, 8), // 팔각 지붕
  pyr: new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), // 네모 지붕 (모서리가 x·z 대각선)
}
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Color()
const UP = new THREE.Vector3(0, 1, 0)

// part: [모양, 색, 위치, 회전(xyz) 또는 null, 크기, 회전 쿼터니언(선택)]
export function build(parts) {
  const geos = parts.map(([kind, color, p, r, s, q]) => {
    const g = BASE[kind].clone()
    if (q) _q.copy(q)
    else _q.setFromEuler(_e.set(...(r ?? [0, 0, 0])))
    _m.compose(_p.set(...p), _q, _s.set(...s))
    g.applyMatrix4(_m)
    _c.set(color)
    const n = g.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i += 1) {
      col[i * 3] = _c.r
      col[i * 3 + 1] = _c.g
      col[i * 3 + 2] = _c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  })
  const merged = mergeGeometries(geos)
  geos.forEach((g) => g.dispose())
  merged.computeBoundingSphere()
  return merged
}
// a → b 로 이어지는 막대 (다리·사슬·고삐)
export function seg(kind, color, a, b, rad) {
  _a.set(...a)
  _b.set(...b)
  const len = _a.distanceTo(_b)
  const q = new THREE.Quaternion().setFromUnitVectors(UP, _b.clone().sub(_a).normalize())
  const [rx, rz] = Array.isArray(rad) ? rad : [rad, rad]
  return [kind, color, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], null, [rx, len, rz], q]
}

const texCache = new Map()
export function canvasTex(key, w, h, draw, repeat = 1) {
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
  t.wrapS = THREE.RepeatWrapping
  t.repeat.set(repeat, 1)
  t.anisotropy = 4
  texCache.set(key, t)
  return t
}
// 무늬 재질: 밤엔 같은 무늬로 스스로 빛나요 (조명 켜진 천장처럼)
export function glowMat(tex, color, extra = {}) {
  if (!tex) return new THREE.MeshStandardMaterial({ color, ...extra })
  return new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.05, roughness: 0.6, ...extra })
}
export const RIDE_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.08 })

/**
 * 놀이기구 한 바퀴 일정 (모두 같은 서버 시계 → 모든 화면에서 같은 자리)
 * load초 멈춤(타고 내리기) → ride초 운행 (처음·끝 ramp초는 서서히). w = 가장 빠를 때 각속도
 * 반환 { angle(누적 회전), k(속도 비율 0~1), s(운행 중 경과 초, 멈춤이면 -1), stopped }
 */
export function rideAt(t, { load, ride, ramp, w }) {
  const cycle = load + ride
  const n = Math.floor(t / cycle)
  const s = t - n * cycle - load
  const per = w * (ride - ramp) // 한 번 운행할 때 도는 각도
  const base = n * per
  if (s <= 0) return { angle: base, k: 0, s: -1, stopped: s < -0.3 }
  if (s < ramp) return { angle: base + (w * s * s) / (2 * ramp), k: s / ramp, s, stopped: false }
  if (s < ride - ramp) return { angle: base + w * (ramp / 2 + s - ramp), k: 1, s, stopped: false }
  const left = ride - s
  return { angle: base + per - (w * left * left) / (2 * ramp), k: left / ramp, s, stopped: false }
}

// 다른 사람이 앉은 좌석 id 모음 (hj.sit)
export function useRemoteTaken() {
  const ref = useRef(new Set())
  useEffect(() => {
    const sync = (s) => {
      const set = new Set()
      for (const v of Object.values(s.seats ?? {})) if (v?.seat) set.add(v.seat)
      ref.current = set
    }
    sync(useRemoteSeats.getState())
    return useRemoteSeats.subscribe(sync)
  }, [])
  return ref
}
// 좌석 주인 표시: 내가 앉은 자리 + 다른 사람이 앉은 자리 → taken (빈자리 고르기·겹쳐 앉기 방지)
export function markTaken(vehicle, remote) {
  const { seated } = usePalaceSeatStore.getState()
  for (const seat of vehicle.seats) seat.taken = seated === seat || remote.has(seat.id)
}
// 가장 가까운 빈자리 고르기 + 좌석마다 바깥쪽으로 내리기 (vehicle.pickSeat / exitOf)
export function nearestFree(vehicle, x, z) {
  let best = null
  let bestD = Infinity
  for (const seat of vehicle.seats) {
    if (seat.taken) continue
    const d = Math.hypot(seat.position[0] - x, seat.position[2] - z)
    if (d < bestD) {
      bestD = d
      best = seat
    }
  }
  return best
}

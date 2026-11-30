import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { registerPalaceSeat } from '../../../../components/movieZone/palaceSeating.js'
import { live } from '../../../timeOfDay.js'
import { BENCH_CLUSTERS, BOOTHS, ENTRANCE, MAIN_GATE, PATHS, PATH_W, SHOPS, SIGNPOSTS, SOUTH_GATE, parkToWorld } from './themeParkLayout.js'
import { build, canvasTex, seg, useRemoteTaken } from './rideKit.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 편의 시설 (11/29 · 혜진 영화·드라마 구역) — 사진 참고, 이름은 모두 가상
//  · 입구 문: 크림색 아치 회랑 + 하늘·남색 테두리, 기둥 위 탑과 구릿빛 양파 지붕, 처마 위 하얀 공 조명(초록 잎 받침),
//    아치마다 부채꼴 장식·번호 원판·"입장" 표지·개찰구 (서쪽 4칸, 남쪽 데이트 코스 쪽 2칸)
//  · 매표소: 팔각 건물 · 회색 팔각 지붕 · 하늘색 기둥과 뾰족탑 · 파란 간판 · 주황 줄무늬 차양 · 꼭대기 "i" 원판
//  · 매점: 빨강·노랑 팝콘 가게(전구 간판·줄무늬 차양) / 나뭇가지 장식 나무 오두막 스낵 — 주변 숲을 비워 나무에 가리지 않아요
//  · 방향 표지판 가로등: 남색 기둥 · 공 조명 · "매표소 →", "← 해월 드림파크"
//  · 하얀 조약돌 의자: 등받이 의자·둥근 의자·콩 모양 2인 의자 — 공원 잔디(나무 둘레)와 길가에. 누구나 E로 앉고,
//    자리마다 한 사람씩이라 여러 명이 나란히 앉아도 겹치지 않아요 (다른 사람이 앉은 자리는 비켜요).
//    좌판 높이 0.435m · 앞이 트여 있어 앉은 다리가 의자를 뚫지 않고 앞으로 내려와요.

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 })
const STONE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })
const GLOW = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffd98a', emissiveIntensity: 0.5, roughness: 0.4 })
const WINDOW = new THREE.MeshStandardMaterial({ color: '#5f7f99', emissive: '#ffcf8a', emissiveIntensity: 0, roughness: 0.15, metalness: 0.3 })
const LANTERN = new THREE.MeshStandardMaterial({ color: '#ffd28a', emissive: '#ffb04a', emissiveIntensity: 0.4 })
const WARM = new THREE.MeshStandardMaterial({ color: '#f6dfb0', emissive: '#ffc070', emissiveIntensity: 0.35, roughness: 0.3 }) // 나무 스낵 진열장·안쪽 불빛
const BULB_GEO = new THREE.SphereGeometry(1, 8, 6)

// 글씨 판 (캔버스) — 배경색·글자색·글자 줄
function textTex(key, w, h, bg, fg, lines, { border, radius = 0, font = 'bold' } = {}) {
  return canvasTex(`fac-${key}`, w, h, (ctx, W, H) => {
    ctx.fillStyle = bg
    if (radius) {
      ctx.beginPath()
      ctx.roundRect(4, 4, W - 8, H - 8, radius)
      ctx.fill()
    } else ctx.fillRect(0, 0, W, H)
    if (border) {
      ctx.strokeStyle = border
      ctx.lineWidth = Math.max(4, H * 0.06)
      ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, W - ctx.lineWidth * 2, H - ctx.lineWidth * 2)
    }
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    lines.forEach(([text, size, y], i) => {
      ctx.font = `${font} ${size}px "Noto Sans KR", "Malgun Gothic", sans-serif`
      ctx.fillText(text, W / 2, y ?? (H * (i + 1)) / (lines.length + 1))
    })
  })
}
function Board({ tex, w, h, position, rotation, color = '#ffffff', double = false, transparent = false }) {
  if (!tex) return null
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial map={tex} color={color} roughness={0.6} side={double ? THREE.DoubleSide : THREE.FrontSide} transparent={transparent} alphaTest={transparent ? 0.4 : 0} />
    </mesh>
  )
}

// ── 아치 입구 문 ──
const CREAM = '#f1e6c8'
const TRIM = '#5b74a6' // 남색·하늘색 테두리
const BRONZE = '#7a5236'
const ARCH_W = 3.4
const PILLAR_W = 1.0
const ARCH_Y = 3.0 // 아치가 둥글어지기 시작하는 높이
const WALL_TOP = 5.2
const SOFFIT_GEO = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2)
// 아치 위 벽: 크림 바탕에 반원을 뚫고, 그 안에 부채꼴 살 + 번호 원판
const archTex = (n) =>
  canvasTex(`fac-arch-${n}`, 340, 220, (ctx, W, H) => {
    const R = W / 2 - 2
    ctx.fillStyle = CREAM
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath()
    ctx.arc(W / 2, H, R, Math.PI, 0)
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
    // 부채꼴 장식 (위쪽 띠)
    ctx.strokeStyle = '#eef4f8'
    ctx.lineWidth = 4
    for (let k = 0; k <= 12; k += 1) {
      const a = Math.PI + (k / 12) * Math.PI
      ctx.beginPath()
      ctx.moveTo(W / 2 + Math.cos(a) * R * 0.55, H + Math.sin(a) * R * 0.55)
      ctx.lineTo(W / 2 + Math.cos(a) * R, H + Math.sin(a) * R)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(W / 2, H, R * 0.55, Math.PI, 0)
    ctx.stroke()
    ctx.strokeStyle = TRIM
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(W / 2, H, R - 4, Math.PI, 0)
    ctx.stroke()
    // 번호 원판
    ctx.fillStyle = '#f7f3e8'
    ctx.beginPath()
    ctx.arc(W / 2, 34, 26, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = TRIM
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.fillStyle = '#2b3a67'
    ctx.font = 'bold 32px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(n), W / 2, 36)
  })
const ARCH_MAT = new Map()
const archMat = (n) => {
  if (!ARCH_MAT.has(n)) {
    const t = archTex(n)
    ARCH_MAT.set(n, new THREE.MeshStandardMaterial({ map: t, color: t ? '#ffffff' : CREAM, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 }))
  }
  return ARCH_MAT.get(n)
}
const CREAM_MAT = new THREE.MeshStandardMaterial({ color: CREAM, roughness: 0.75, side: THREE.DoubleSide })

function gateLayout(n) {
  const W = n * ARCH_W + (n + 1) * PILLAR_W
  const pillars = Array.from({ length: n + 1 }, (_, i) => -W / 2 + PILLAR_W / 2 + i * (ARCH_W + PILLAR_W))
  const arches = Array.from({ length: n }, (_, i) => -W / 2 + PILLAR_W + ARCH_W / 2 + i * (ARCH_W + PILLAR_W))
  const towers = new Set([0, n, Math.floor(n / 2)])
  return { W, pillars, arches, towers, center: Math.floor(n / 2) }
}
function gateParts(n) {
  const { W, pillars, towers, center } = gateLayout(n)
  const parts = []
  pillars.forEach((z, i) => {
    parts.push(['box', CREAM, [0, WALL_TOP / 2, z], null, [1.6, WALL_TOP, PILLAR_W]])
    parts.push(['box', '#dcd0b2', [0, 0.3, z], null, [1.7, 0.6, PILLAR_W + 0.1]]) // 아래 띠
    parts.push(['box', '#d9a54a', [0, ARCH_Y - 0.1, z], null, [1.7, 0.22, PILLAR_W + 0.25]]) // 금빛 기둥머리
    parts.push(['box', TRIM, [0, 1.0, z], null, [1.64, 0.08, PILLAR_W + 0.02]])
    if (towers.has(i)) {
      const tw = i === center ? 2.6 : PILLAR_W + 0.3
      parts.push(['box', CREAM, [0, WALL_TOP + 0.95, z], null, [1.9, 1.5, tw]])
      parts.push(['box', TRIM, [0, WALL_TOP + 1.75, z], null, [2.0, 0.16, tw + 0.1]])
      parts.push(['cyl', TRIM, [0, WALL_TOP + 2.0, z], null, [0.6, 0.3, 0.6]])
      parts.push(['sph', BRONZE, [0, WALL_TOP + 2.55, z], null, [0.82, 0.95, 0.82]]) // 양파 지붕
      parts.push(['cone', BRONZE, [0, WALL_TOP + 3.65, z], null, [0.14, 0.6, 0.14]])
      parts.push(['sph', '#d9a54a', [0, WALL_TOP + 4.0, z], null, [0.1, 0.1, 0.1]])
      if (i !== center) {
        for (const sx of [-1, 1]) {
          parts.push(['cyl', '#d9a54a', [sx * 0.96, WALL_TOP + 0.95, z], [0, 0, Math.PI / 2], [0.36, 0.04, 0.36]])
          parts.push(['cyl', TRIM, [sx * 0.98, WALL_TOP + 0.95, z], [0, 0, Math.PI / 2], [0.24, 0.04, 0.24]])
        }
      }
    } else {
      parts.push(['box', CREAM, [0, WALL_TOP + 0.45, z], null, [1.75, 0.5, PILLAR_W + 0.1]])
      parts.push(['sph', BRONZE, [0, WALL_TOP + 0.95, z], null, [0.42, 0.55, 0.42]])
      parts.push(['cone', BRONZE, [0, WALL_TOP + 1.6, z], null, [0.08, 0.4, 0.08]])
    }
  })
  parts.push(['box', TRIM, [0, WALL_TOP + 0.1, 0], null, [1.8, 0.22, W + 0.3]]) // 처마 띠
  return parts
}
function ArcadeGate({ x, z, rotation, n, nameTex, numberFrom = 1 }) {
  const { W, arches, pillars, center } = useMemo(() => gateLayout(n), [n])
  const geo = useMemo(() => build(gateParts(n)), [n])
  useEffect(() => () => geo.dispose(), [geo])
  const { lamps, leaves, turnstiles } = useMemo(() => {
    const lamps = []
    const leaves = []
    const turnstiles = []
    for (let zz = -W / 2 + 0.6; zz < W / 2; zz += 1.25) {
      if (pillars.some((p, i) => Math.abs(zz - p) < (i === center ? 1.5 : 0.7))) continue
      for (const sx of [-0.78, 0.78]) {
        lamps.push({ p: [sx, WALL_TOP + 0.48, zz], s: [0.19, 0.19, 0.19] })
        leaves.push({ p: [sx, WALL_TOP + 0.28, zz], s: [0.2, 0.24, 0.2], r: [Math.PI, 0, 0], c: '#3f9a7a' })
      }
    }
    for (const az of arches) for (const dz of [-1.15, 1.15]) turnstiles.push({ p: [0, 0.48, az + dz], s: [0.8, 0.95, 0.3], c: '#8a8f98' })
    return { lamps, leaves, turnstiles }
  }, [W, arches, pillars, center])
  const enterTex = textTex('enter', 256, 64, '#bfe0ee', '#2b3a67', [['입장 · ENTRANCE', 26]], { radius: 14 })
  const infoTex = textTex('info', 128, 300, '#f7f3e8', '#2b3a67', [['안내', 34, 60], ['10:00', 26, 150], ['~ 22:00', 26, 190]], { border: TRIM })
  return (
    <group position={[x, 0, z]} rotation-y={rotation}>
      <mesh geometry={geo} material={STONE} />
      {arches.map((az, i) => (
        <group key={az} position={[0, 0, az]}>
          {/* 아치 위 벽 (앞뒤) + 아치 안쪽 둥근 천장 */}
          {[-0.62, 0.62].map((sx) => (
            <mesh key={sx} position={[sx, (ARCH_Y + WALL_TOP) / 2, 0]} rotation-y={Math.PI / 2} material={archMat(numberFrom + i)}>
              <planeGeometry args={[ARCH_W, WALL_TOP - ARCH_Y]} />
            </mesh>
          ))}
          <mesh geometry={SOFFIT_GEO} material={CREAM_MAT} position={[0, ARCH_Y, 0]} scale={[1.24, ARCH_W / 2, ARCH_W / 2]} />
          {[-1, 1].map((s) => (
            <Board key={s} tex={enterTex} w={1.5} h={0.38} position={[s * 0.3, ARCH_Y - 0.35, 0]} rotation={[0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0]} />
          ))}
        </group>
      ))}
      {/* 끝 기둥 안내판 · 가운데 탑 이름판 */}
      {[pillars[0], pillars[pillars.length - 1]].map((pz) => [-1, 1].map((s) => (
        <Board key={`${pz}${s}`} tex={infoTex} w={0.55} h={1.3} position={[s * 0.81, 2.1, pz]} rotation={[0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0]} />
      )))}
      {[-1, 1].map((s) => (
        <Board key={s} tex={nameTex} w={2.3} h={0.7} position={[s * 0.96, WALL_TOP + 0.95, pillars[center]]} rotation={[0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0]} />
      ))}
      <Instances geometry={BULB_GEO} material={GLOW} items={lamps} />
      <Instances geometry={GEO.cone} material={STONE_LEAF} items={leaves} />
      <Instances geometry={GEO.box} material={STONE_LEAF} items={turnstiles} />
    </group>
  )
}
const STONE_LEAF = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0.2 })

// ── 매표소 (팔각) ──
const SKY = '#9cc0e2'
function boothParts() {
  const p = [
    ['oct', '#e2d6bd', [0, 0.12, 0], null, [2.05, 0.24, 2.05]],
    ['oct', '#f1e8d6', [0, 1.52, 0], null, [1.95, 2.56, 1.95]],
    ['oct', '#e6dcc6', [0, 0.5, 0], null, [1.97, 0.52, 1.97]],
    ['oct', '#f3ecdc', [0, 2.62, 0], null, [2.0, 0.3, 2.0]],
    ['oct', '#8fb4d8', [0, 3.0, 0], null, [2.2, 0.42, 2.2]], // 하늘색 처마
    ['octCone', '#5f6872', [0, 3.86, 0], null, [2.3, 1.3, 2.3]], // 회색 지붕
    ['box', '#f3ecdc', [Math.sin(-Math.PI / 8) * 1.9, 3.55, Math.cos(-Math.PI / 8) * 1.9], [-0.5, -Math.PI / 8, 0, 'YXZ'], [0.95, 0.5, 0.1]], // 앞 지붕 장식 (몸체가 π/8 돌아가니 미리 반대로)
    ['cyl', '#2f3440', [0, 5.05, 0], null, [0.04, 1.4, 0.04]],
  ]
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2
    p.push(['box', SKY, [Math.sin(a) * 1.97, 1.52, Math.cos(a) * 1.97], [0, a, 0], [0.24, 2.56, 0.24]])
    if (k % 2 === 0) {
      p.push(['cyl', SKY, [Math.sin(a) * 2.2, 3.45, Math.cos(a) * 2.2], null, [0.17, 0.5, 0.17]])
      p.push(['cone', SKY, [Math.sin(a) * 2.2, 3.98, Math.cos(a) * 2.2], null, [0.25, 0.6, 0.25]])
      p.push(['cyl', '#2f3440', [Math.sin(a) * 2.2, 4.55, Math.cos(a) * 2.2], null, [0.025, 0.6, 0.025]])
    }
  }
  return p
}
// 창문 (팔각의 면마다 하나, 뒤쪽 두 면 빼고. 앞면은 유리문) — 밤엔 불빛
function boothWindows() {
  const p = []
  const ap = 1.95 * Math.cos(Math.PI / 8) + 0.03
  for (let k = 0; k < 8; k += 1) {
    const a = ((k + 0.5) / 8) * Math.PI * 2 - Math.PI / 8 // 면 가운데 (k = 0 → 앞 +z)
    if (k === 4) continue
    const door = k === 0
    p.push(['box', SKY, [Math.sin(a) * (ap - 0.01), door ? 1.27 : 1.55, Math.cos(a) * (ap - 0.01)], [0, a, 0], [1.2, door ? 2.2 : 1.5, 0.03]])
    p.push(['box', '#5f7f99', [Math.sin(a) * ap, door ? 1.25 : 1.55, Math.cos(a) * ap], [0, a, 0], [1.02, door ? 2.05 : 1.3, 0.03]])
  }
  return p
}
const awningTex = () =>
  canvasTex('fac-awning-orange', 256, 64, (ctx, W, H) => {
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = i % 2 ? '#fbf1df' : '#e8843a'
      ctx.fillRect((i * W) / 12, 0, W / 12 + 1, H)
    }
  })
function TicketBooth({ x, z, yaw, label }) {
  const geos = useMemo(() => ({ body: build(boothParts()), win: build(boothWindows()) }), [])
  useEffect(() => () => {
    geos.body.dispose()
    geos.win.dispose()
  }, [geos])
  const signTex = textTex(`booth-${label}`, 512, 96, '#2f5fb5', '#ffffff', [[label, 46]], { border: '#cfe0f4' })
  const iTex = canvasTex('fac-i', 128, 128, (ctx, W) => {
    ctx.fillStyle = '#8a3f8a'
    ctx.beginPath()
    ctx.arc(W / 2, W / 2, W / 2 - 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#3a6fb5'
    ctx.lineWidth = 8
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 80px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('i', W / 2, W / 2 + 4)
  })
  const aw = awningTex()
  const ap = 1.95 * Math.cos(Math.PI / 8)
  return (
    <group position={[x, 0, z]} rotation-y={yaw}>
      <group rotation-y={Math.PI / 8}>
        <mesh geometry={geos.body} material={MAT} />
      </group>
      <mesh geometry={geos.win} material={WINDOW} />
      <Board tex={signTex} w={2.5} h={0.42} position={[0, 3.0, 2.06]} />
      <Board tex={iTex} w={0.75} h={0.75} position={[0, 5.9, 0]} double transparent />
      {aw &&
        [-1, 1].map((k) => {
          const a = (k * Math.PI * 2) / 8
          return (
            <mesh key={k} position={[Math.sin(a) * (ap + 0.25), 2.45, Math.cos(a) * (ap + 0.25)]} rotation={[0.55, a, 0, 'YXZ']}>
              <planeGeometry args={[1.25, 0.6]} />
              <meshStandardMaterial map={aw} side={THREE.DoubleSide} roughness={0.8} />
            </mesh>
          )
        })}
    </group>
  )
}

// ── 팝콘 가게 (빨강·노랑, 전구 간판) — 앞 = +z ──
const RED = '#d8232a'
const YELLOW = '#f5b800'
function popcornParts() {
  const p = [
    ['box', '#a12a2a', [0, 0.075, 0], null, [3.3, 0.15, 2.5]],
    ['box', '#4a2620', [0, 1.4, -1.1], null, [3.0, 2.5, 0.12]],
    ['box', RED, [0, 0.62, 1.05], null, [3.0, 1.0, 0.35]], // 카운터
    ['box', '#b51d22', [0, 1.14, 1.0], null, [3.12, 0.08, 0.58]],
    ['box', '#2a2a2a', [-0.6, 2.2, -1.03], null, [0.9, 0.45, 0.03]], // 메뉴판
    ['box', '#2a2a2a', [0.6, 2.2, -1.03], null, [0.9, 0.45, 0.03]],
    ['box', '#c9ced4', [0.85, 1.45, -0.6], null, [0.75, 0.7, 0.55]], // 팝콘 기계
    ['sph', '#f2c94a', [0.85, 1.25, -0.42], null, [0.3, 0.18, 0.18]],
    ['box', RED, [0, 2.75, 0], null, [3.7, 0.18, 2.9]],
    ['box', '#f3e6c4', [0, 3.25, 0], null, [3.5, 0.85, 2.7]], // 간판 띠
    ['box', RED, [0, 3.75, 0], null, [3.7, 0.18, 2.9]],
    ['box', RED, [0, 4.15, 1.12], null, [2.4, 0.72, 0.14]], // 꼭대기 장식
    ['cyl', RED, [0, 4.5, 1.12], [Math.PI / 2, 0, 0], [1.2, 0.14, 0.42]],
  ]
  for (const sx of [-1, 1]) {
    p.push(['box', RED, [sx * 1.5, 0.6, 0], null, [0.12, 1.0, 2.0]])
    p.push(['box', YELLOW, [sx * 1.51, 0.6, 0], null, [0.12, 0.8, 1.6]])
    p.push(['box', RED, [sx * 1.52, 0.6, 0], null, [0.12, 0.66, 1.46]])
    for (const sz of [-1, 1]) {
      p.push(['box', YELLOW, [sx * 1.52, 1.4, sz * 1.1], null, [0.28, 2.7, 0.28]])
      p.push(['box', YELLOW, [sx * 1.62, 4.05, sz * 1.27], null, [0.42, 0.45, 0.42]])
      p.push(['sph', '#f7d36a', [sx * 1.62, 4.45, sz * 1.27], null, [0.22, 0.22, 0.22]])
    }
  }
  return p
}
function popcornWindows() {
  return [-1, 1].map((sx) => ['box', '#8fa6b8', [sx * 1.5, 1.7, 0], null, [0.06, 1.2, 1.9]])
}
const stripeTex = (key, a, b) =>
  canvasTex(`fac-stripe-${key}`, 256, 64, (ctx, W, H) => {
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = i % 2 ? b : a
      ctx.fillRect((i * W) / 16, 0, W / 16 + 1, H)
    }
  })
function PopcornKiosk({ x, z, yaw }) {
  const geos = useMemo(() => ({ body: build(popcornParts()), win: build(popcornWindows()) }), [])
  useEffect(() => () => {
    geos.body.dispose()
    geos.win.dispose()
  }, [geos])
  const header = textTex('pop-head2', 640, 110, '#f3e6c4', RED, [['POPCORN · 해월 팝콘', 54]])
  const counter = textTex('pop-counter', 512, 140, RED, YELLOW, [['갓 튀긴 팝콘', 46, 50], ['따끈한 핫도그', 40, 100]], { border: YELLOW })
  const crest = textTex('pop-crest', 256, 80, '#f3e6c4', RED, [['POP!', 52]], { border: RED })
  const awn = stripeTex('red', RED, '#fbf1df')
  const bulbs = useMemo(() => {
    const out = []
    for (const y of [2.75, 3.75]) {
      for (let bx = -1.7; bx <= 1.71; bx += 0.3) out.push({ p: [bx, y, 1.47], s: [0.07, 0.07, 0.07] })
      for (const sx of [-1, 1]) for (let bz = -1.25; bz <= 1.26; bz += 0.3) out.push({ p: [sx * 1.87, y, bz], s: [0.07, 0.07, 0.07] })
    }
    return out
  }, [])
  return (
    <group position={[x, 0, z]} rotation-y={yaw}>
      <mesh geometry={geos.body} material={MAT} />
      <mesh geometry={geos.win} material={WINDOW} />
      <Board tex={header} w={3.3} h={0.72} position={[0, 3.25, 1.36]} />
      <Board tex={counter} w={2.6} h={0.72} position={[0, 0.62, 1.23]} />
      <Board tex={crest} w={1.6} h={0.5} position={[0, 4.15, 1.2]} />
      {awn && (
        <mesh position={[0, 2.42, 1.42]} rotation-x={0.55}>
          <planeGeometry args={[3.0, 0.8]} />
          <meshStandardMaterial map={awn} side={THREE.DoubleSide} roughness={0.8} />
        </mesh>
      )}
      <Instances geometry={BULB_GEO} material={GLOW} items={bulbs} />
    </group>
  )
}

// ── 나무 오두막 스낵 (나뭇가지 장식 지붕, 따뜻한 등) — 앞 = +z ──
function woodParts() {
  const WOOD = '#6b4a30'
  const p = [
    ['box', '#5a4a3a', [0, 0.06, 0], null, [3.6, 0.12, 2.8]],
    ['box', WOOD, [0, 1.2, -1.25], null, [3.4, 2.3, 0.12]],
    ['box', WOOD, [-1.7, 1.2, 0], null, [0.12, 2.3, 2.6]],
    ['box', WOOD, [1.7, 1.2, 0], null, [0.12, 2.3, 2.6]],
    ['box', '#5a3d26', [0, 0.52, 1.25], null, [3.4, 1.0, 0.12]],
    ['box', WOOD, [0, 2.12, 1.25], null, [3.4, 0.45, 0.12]],
    ['box', '#b88a5a', [0, 1.05, 1.32], null, [3.5, 0.08, 0.45]], // 카운터
    ['box', '#3a2c22', [0, 2.38, 0], null, [3.9, 0.12, 3.1]],
    ['pyr', '#4a3b30', [0, 3.05, 0], null, [2.85, 1.3, 2.45]], // 너와 지붕
    ['box', '#7a5a3a', [0, 3.55, 0.85], [-0.35, 0, 0], [1.9, 0.5, 0.08]], // 간판 판
    ['box', '#4a3424', [0, 1.9, -1.15], null, [2.8, 0.06, 0.3]], // 선반
    ['box', '#4a3424', [0, 1.4, -1.15], null, [2.8, 0.06, 0.3]],
  ]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(['box', '#4a3220', [sx * 1.68, 1.2, sz * 1.24], null, [0.2, 2.4, 0.2]])
  // 지붕 위로 뻗은 나뭇가지
  const tips = [[-1.3, 4.6, 0.5], [-0.6, 4.9, -0.4], [0.2, 5.0, 0.6], [0.9, 4.8, -0.2], [1.4, 4.5, 0.4], [-1.0, 4.4, -0.9], [0.6, 4.4, -1.0]]
  for (const t of tips) p.push(seg('cyl', '#7a5a40', [t[0] * 0.3, 3.4, t[2] * 0.3], t, 0.045))
  // 앞 줄 기둥 (줄 세우기)
  for (const bx of [-1.2, 0, 1.2]) {
    p.push(['cyl', '#b9bec4', [bx, 0.45, 2.3], null, [0.035, 0.9, 0.035]])
    p.push(['cyl', '#9aa0a6', [bx, 0.03, 2.3], null, [0.16, 0.06, 0.16]])
  }
  return p
}
function WoodSnack({ x, z, yaw }) {
  const geo = useMemo(() => build(woodParts()), [])
  const glass = useMemo(() => build([['box', '#e8d2a8', [-0.7, 1.33, 1.1], null, [1.2, 0.5, 0.4]], ['box', '#e8d2a8', [0, 1.75, -1.17], null, [2.6, 0.5, 0.04]]]), [])
  useEffect(() => () => {
    geo.dispose()
    glass.dispose()
  }, [geo, glass])
  const sign = textTex('wood-sign', 384, 100, '#7a5a3a', '#fbe9c8', [['숲속 스낵', 54]])
  const lanterns = useMemo(() => [-1.55, 1.55].flatMap((lx) => [1.35, -1.35].map((lz) => ({ p: [lx, 2.15, lz], s: [0.18, 0.26, 0.18] }))), [])
  return (
    <group position={[x, 0, z]} rotation-y={yaw}>
      <mesh geometry={geo} material={MAT} />
      <mesh geometry={glass} material={WARM} />
      <Board tex={sign} w={1.8} h={0.46} position={[0, 3.56, 0.9]} rotation={[-0.35, 0, 0]} />
      <Instances geometry={GEO.box} material={LANTERN} items={lanterns} />
    </group>
  )
}

// ── 방향 표지판 가로등 ──
const NAVY = '#22355f'
function SignPost({ x, z, yaw }) {
  const geo = useMemo(
    () =>
      build([
        ['cyl', '#1f2a40', [0, 0.35, 0], null, [0.22, 0.7, 0.22]],
        ['cyl', '#1f2a40', [0, 2.4, 0], null, [0.08, 4.4, 0.08]],
        seg('cyl', '#1f2a40', [0, 4.25, 0], [0.45, 4.55, 0], 0.035),
        seg('cyl', '#1f2a40', [0, 4.25, 0], [-0.45, 4.55, 0], 0.035),
        ['box', NAVY, [0.78, 3.25, 0], null, [1.45, 0.36, 0.06]],
        ['box', NAVY, [-0.78, 2.75, 0], null, [1.45, 0.36, 0.06]],
      ]),
    [],
  )
  useEffect(() => () => geo.dispose(), [geo])
  const t1 = textTex('post-1', 384, 96, NAVY, '#ffffff', [['매표소  Ticket  →', 40]], { border: '#c9a24a' })
  const t2 = textTex('post-2', 384, 96, NAVY, '#ffffff', [['←  해월 드림파크', 40]], { border: '#c9a24a' })
  const globes = useMemo(() => [{ p: [0.45, 4.78, 0], s: [0.24, 0.24, 0.24] }, { p: [-0.45, 4.78, 0], s: [0.24, 0.24, 0.24] }, { p: [0, 4.95, 0], s: [0.22, 0.22, 0.22] }], [])
  return (
    <group position={[x, 0, z]} rotation-y={yaw}>
      <mesh geometry={geo} material={MAT} />
      {[0.035, -0.035].map((dz) => (
        <group key={dz}>
          <Board tex={t1} w={1.4} h={0.33} position={[0.78, 3.25, dz]} rotation={[0, dz < 0 ? Math.PI : 0, 0]} />
          <Board tex={t2} w={1.4} h={0.33} position={[-0.78, 2.75, dz]} rotation={[0, dz < 0 ? Math.PI : 0, 0]} />
        </group>
      ))}
      <Instances geometry={BULB_GEO} material={GLOW} items={globes} />
    </group>
  )
}

// ── 하얀 조약돌 의자 ──
const WHITE = '#eceae4'
const SEAT_TOP = 0.435
// 의자 모양: 좌판은 평평, 아래는 둥글게. seats = 앉는 자리 [x, z] (모두 +z를 바라봐요, 앞은 트여 있어요)
const BENCH_TYPES = {
  stool: { parts: [['bowl', WHITE, [0, 0.42, 0], null, [0.38, 0.42, 0.38]], ['cyl', WHITE, [0, 0.42, 0], null, [0.38, 0.03, 0.38]]], seats: [[0, -0.04]] },
  chair: {
    parts: [
      ['bowl', WHITE, [0, 0.42, 0], null, [0.5, 0.42, 0.48]],
      ['cyl', WHITE, [0, 0.42, 0], null, [0.5, 0.03, 0.48]],
      ['sph', WHITE, [0, 0.72, -0.4], [-0.28, 0, 0], [0.5, 0.62, 0.17]], // 높은 등받이
      ['sph', WHITE, [0, 0.4, -0.4], null, [0.5, 0.4, 0.22]],
    ],
    seats: [[0, -0.1]],
  },
  bean: {
    parts: [
      ['bowl', WHITE, [-0.58, 0.42, 0], null, [0.5, 0.42, 0.44]],
      ['bowl', WHITE, [0.58, 0.42, 0], null, [0.5, 0.42, 0.44]],
      ['bowl', WHITE, [0, 0.42, -0.05], null, [0.42, 0.42, 0.36]],
      ['cyl', WHITE, [-0.58, 0.42, 0], null, [0.5, 0.03, 0.44]],
      ['cyl', WHITE, [0.58, 0.42, 0], null, [0.5, 0.03, 0.44]],
      ['cyl', WHITE, [0, 0.42, -0.05], null, [0.42, 0.03, 0.36]],
    ],
    seats: [[-0.58, -0.1], [0.58, -0.1]],
  },
}
// 나무 둘레에 둥글게 (사진처럼): [모양, x, z, 바라보는 각도(가운데 쪽)]
const CLUSTER = [['chair', -2.6, 0.6], ['bean', 0.6, -2.7], ['stool', 2.6, 0.4], ['chair', 0.5, 2.6], ['stool', -2.0, -2.0], ['stool', 2.0, 2.1]]
const rotXZ = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]

function useBenchPlan() {
  return useMemo(() => {
    const pieces = [] // { type, x, z, yaw } (공원 기준)
    const trees = []
    BENCH_CLUSTERS.forEach(([cx, cz, rot]) => {
      for (const [type, lx, lz] of CLUSTER) {
        const [rx, rz] = rotXZ(lx, lz, rot)
        // 가운데(나무)를 바라봐요: 바라보는 방향 = 가운데 - 자리
        const yaw = Math.atan2(-rx, -rz)
        pieces.push({ type, x: cx + rx, z: cz + rz, yaw })
      }
      trees.push([cx, cz])
    })
    // 길가: 24m마다 길을 바라보는 콩 모양 의자 + 둥근 의자
    for (const line of PATHS) {
      for (let i = 1; i < line.length; i += 1) {
        const [ax, az] = line[i - 1]
        const [bx, bz] = line[i]
        const len = Math.hypot(bx - ax, bz - az)
        const nx = -(bz - az) / len
        const nz = (bx - ax) / len
        for (let t = 12; t < len - 4; t += 24) {
          const off = PATH_W / 2 + 1.0
          const x = ax + ((bx - ax) * t) / len - nx * off
          const z = az + ((bz - az) * t) / len - nz * off
          if (x > ENTRANCE.x0 - 1 && x < ENTRANCE.x1 + 1 && z > ENTRANCE.z0 - 1 && z < ENTRANCE.z1 + 1) continue
          if (SHOPS.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) continue
          const yaw = Math.atan2(nx, nz) // 길 쪽(+n)을 바라봐요
          pieces.push({ type: 'bean', x, z, yaw })
          const [sx, sz] = [x + ((bx - ax) / len) * 1.8, z + ((bz - az) / len) * 1.8]
          pieces.push({ type: 'stool', x: sx, z: sz, yaw })
        }
      }
    }
    // 앉는 자리 (월드 좌표)
    const seats = []
    pieces.forEach((pc, k) => {
      BENCH_TYPES[pc.type].seats.forEach(([sx, sz], j) => {
        const [rx, rz] = rotXZ(sx, sz, pc.yaw)
        const [wx, , wz] = parkToWorld(pc.x + rx, pc.z + rz)
        seats.push({ id: `pk_bench_${k}_${j}`, label: '의자', position: [wx, SEAT_TOP + 0.91, wz], yaw: pc.yaw, surfaceY: SEAT_TOP, taken: false })
      })
    })
    return { pieces, trees, seats }
  }, [])
}
function ParkBenches() {
  const { pieces, trees, seats } = useBenchPlan()
  const geos = useMemo(() => Object.fromEntries(Object.entries(BENCH_TYPES).map(([k, v]) => [k, build(v.parts)])), [])
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos])
  useEffect(() => {
    for (const s of seats) registerPalaceSeat(s)
  }, [seats])
  const remote = useRemoteTaken()
  useFrame(() => {
    // 다른 사람이 앉은 자리는 "앉기"가 뜨지 않아요 (palaceSeating이 taken을 건너뛰어요)
    for (const s of seats) s.taken = remote.current.has(s.id)
  })
  const treeItems = useMemo(() => {
    const trunks = []
    const crowns = []
    for (const [x, z] of trees) {
      trunks.push({ p: [x, 1.3, z], s: [0.16, 2.6, 0.16], c: '#5a4632' })
      crowns.push({ p: [x, 3.3, z], s: [1.9, 1.3, 1.9], c: '#8cc84a' })
      crowns.push({ p: [x + 0.6, 3.9, z - 0.3], s: [1.2, 0.9, 1.2], c: '#a6d65a' })
    }
    return { trunks, crowns }
  }, [trees])
  return (
    <>
      {Object.keys(BENCH_TYPES).map((type) => (
        <Instances key={type} geometry={geos[type]} material={STONE} items={pieces.filter((pc) => pc.type === type).map((pc) => ({ p: [pc.x, 0, pc.z], r: [0, pc.yaw, 0] }))} />
      ))}
      <Instances geometry={GEO.cyl8} material={STONE_LEAF} items={treeItems.trunks} />
      <Instances geometry={GEO.ico} material={STONE_LEAF} items={treeItems.crowns} />
    </>
  )
}

// ── 전부 ──
export default function ParkFacilities() {
  const nameTex = textTex('gate-name', 384, 120, '#2f5fb5', '#ffffff', [['해월 드림파크', 50, 52], ['DREAM PARK', 26, 95]], { radius: 20, border: '#f2e6c4' })
  useFrame(() => {
    const night = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    GLOW.emissiveIntensity = 0.5 + night * 2.0
    WINDOW.emissiveIntensity = night * 0.9
    LANTERN.emissiveIntensity = 0.4 + night * 2.0
    WARM.emissiveIntensity = 0.35 + night * 1.2
  })
  return (
    <>
      <ArcadeGate x={MAIN_GATE.x} z={MAIN_GATE.z} rotation={Math.PI / 2} n={2} nameTex={nameTex} />
      {/* 예전 서쪽 문 자리: 입구 광장 서쪽은 산울타리로 막아요 */}
      <mesh position={[ENTRANCE.x0 - 0.2, 0.7, (ENTRANCE.z0 + ENTRANCE.z1) / 2 + 1.5]} scale={[1.0, 1.4, ENTRANCE.z1 - ENTRANCE.z0 - 3]}>
        <boxGeometry />
        <meshStandardMaterial color="#3f7a3a" roughness={0.95} />
      </mesh>
      <ArcadeGate x={SOUTH_GATE.x} z={SOUTH_GATE.z} rotation={Math.PI / 2} n={2} nameTex={nameTex} numberFrom={5} />
      {BOOTHS.map((b) => (
        <TicketBooth key={b.label} x={b.x} z={b.z} yaw={Math.PI} label={b.label} />
      ))}
      {SHOPS.map((s) => (s.kind === 'popcorn' ? <PopcornKiosk key={`${s.x}${s.z}`} {...s} /> : <WoodSnack key={`${s.x}${s.z}`} {...s} />))}
      {SIGNPOSTS.map((s) => (
        <SignPost key={`${s.x}${s.z}`} {...s} />
      ))}
      <ParkBenches />
    </>
  )
}

// 충돌 (공원 기준 [x, y, z, w, h, d]): 문 기둥 · 매표소 · 매점 · 표지판 기둥. 의자는 E로 앉기만 (부딪히지 않아요)
export const FACILITY_COLLIDERS = (() => {
  const out = []
  out.push([ENTRANCE.x0 - 0.2, 1.0, (ENTRANCE.z0 + ENTRANCE.z1) / 2 + 1.5, 1.0, 2.0, ENTRANCE.z1 - ENTRANCE.z0 - 3]) // 서쪽 산울타리
  for (const [gx, gz, rot, n] of [[MAIN_GATE.x, MAIN_GATE.z, Math.PI / 2, 2], [SOUTH_GATE.x, SOUTH_GATE.z, Math.PI / 2, 2]]) {
    for (const pz of gateLayout(n).pillars) {
      const [rx, rz] = rotXZ(0, pz, rot)
      const sw = rot ? [PILLAR_W, 1.6] : [1.6, PILLAR_W]
      out.push([gx + rx, 2.6, gz + rz, sw[0], 5.2, sw[1]])
    }
  }
  for (const b of BOOTHS) out.push([b.x, 1.5, b.z, 3.6, 3, 3.6])
  for (const s of SHOPS) out.push([s.x, 1.4, s.z, 3.4, 2.8, 2.6])
  for (const s of SIGNPOSTS) out.push([s.x, 1.2, s.z, 0.4, 2.4, 0.4])
  return out
})()
// 숲을 비울 곳 (매점·의자 무리가 나무에 가리지 않게): [x, z, 반지름]
export const FACILITY_CLEARINGS = [
  ...SHOPS.map((s) => [s.x, s.z, 7]),
  ...BENCH_CLUSTERS.map(([x, z]) => [x, z, 4.5]),
  ...SIGNPOSTS.map((s) => [s.x, s.z, 2]),
]

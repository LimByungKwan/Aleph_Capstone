import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { GEO, Instances } from '../kit.jsx'
import { registerVehicle, updateVehicleWorld } from '../../../../components/movieZone/rideSeats.js'
import { sharedSeconds } from '../../../../components/movieZone/hjSync.js'
import { usePalaceSeatStore } from '../../../../components/movieZone/palaceSeating.js'
import { live } from '../../../timeOfDay.js'
import { RIDES } from './themeParkLayout.js'
import { RIDE_MAT, build, canvasTex, glowMat, markTaken, nearestFree, seg, useRemoteTaken } from './rideKit.js'

// [3. 개발 > 프론트엔드] 해월 드림파크 회전목마 (11/29 · 혜진 영화·드라마 구역) — 사진 4장 참고
//  · 금빛 테두리 왕관 지붕 + 둥근 거울·얼굴 장식, 가장자리마다 꼬마전구 (밤엔 환하게)
//  · 천장 안쪽: 바깥 둘레는 구름·날개 달린 말이 그려진 하늘, 가운데는 남색 + 작은 조명
//  · 가운데 기둥: 붉은 아치·청록 마름모 · 파란 옷 여인 조각 · 금빛 띠
//  · 나무 마루 위에 흰 목마(빨강·파랑·초록·청록·보라 안장 천) 18마리 + 파란 바퀴 황금 마차 2대 → 여러 명이 동시에 타요
// 타는 법: 회전목마가 멈춰 있을 때(20초) 타고 싶은 말 옆으로 가면 그 말 위에 금빛 화살표 → E로 타기.
//          40초 동안 천천히 돌고(말이 오르내려요) 다시 멈추면 E로 내려요 (탄 말 바깥쪽 땅으로).
// 다리: 말 위에서는 다리를 말 옆구리 양쪽으로 벌려 내리고 두 손으로 기둥을 잡아요 (ridePose.js).
// 사진 속 사람들은 넣지 않았어요 (말·마차는 비어 있고, 접속한 사람만 타요).

const { x: CX, z: CZ, r: R } = RIDES.carousel
const STEP_Y = 0.16 // 바깥 디딤단 높이
const FLOOR_Y = 0.32 // 마루 높이
const CEIL_Y = 4.5 // 천장 높이
const RIM = R + 0.4 // 지붕 둘레 반지름
const DRUM_R = 1.9 // 가운데 기둥 반지름
const OUTER = { ring: 4.85, n: 12 }
const INNER = { ring: 3.35, n: 8, chariots: [0, 4] } // 안쪽 줄 0·4번 자리는 황금 마차
const POLE_Z = 0.28 // 말 기준 기둥 자리 (안장 바로 앞, 두 손으로 잡는 곳)
const SADDLE = 0.31 // 말 몸통 가운데 → 안장 윗면
const HORSE_Y = FLOOR_Y + 1.05 // 말 몸통 가운데 기본 높이
const BOB = 0.2 // 오르내리는 폭
const CHARIOT_SEAT = { y: FLOOR_Y + 0.53, z: -0.2 }

// 한 바퀴 일정 (모두 같은 서버 시계 → 모든 화면에서 같은 자리): 20초 멈춤(타고 내리기) → 40초 돌기
const LOAD = 20
const RIDE = 40
const RAMP = 5 // 서서히 빨라지고 느려지는 시간
const TURNS = 2 // 한 번 돌 때 몇 바퀴
const W = (TURNS * Math.PI * 2) / (RIDE - RAMP) // 가장 빠를 때 각속도
// 지금 회전 각도 (가속·등속·감속 사다리꼴 속도를 적분한 값) + 지금 속도 비율(0~1)
function spinAt(t) {
  const cycle = LOAD + RIDE
  const k = Math.floor(t / cycle)
  const s = t - k * cycle - LOAD
  const base = k * TURNS * Math.PI * 2
  if (s <= 0) return [base, 0]
  if (s < RAMP) return [base + (W * s * s) / (2 * RAMP), s / RAMP]
  if (s < RIDE - RAMP) return [base + W * (RAMP / 2 + s - RAMP), 1]
  const left = RIDE - s
  return [base + W * (RIDE - RAMP) - (W * left * left) / (2 * RAMP), left / RAMP]
}

// ── 색 ──
const WHITE = '#f6f1e6'
const GOLD = '#d9b04a'
const HORSE_LOOKS = [
  { name: '빨간 안장 흰 말', blanket: '#c8323a', saddle: '#9e1f2c', mane: '#e2b64a' },
  { name: '파란 안장 흰 말', blanket: '#2f6fb5', saddle: '#f2c54a', mane: '#e8c86a' },
  { name: '해바라기 안장 흰 말', blanket: '#4f8f4a', saddle: '#e07a2e', mane: '#e2b64a' },
  { name: '청록 안장 흰 말', blanket: '#2aa39a', saddle: '#d8403a', mane: '#f3e3b0' },
  { name: '보라 안장 흰 말', blanket: '#7a4fb0', saddle: '#f2a33a', mane: '#e2b64a' },
  { name: '금빛 안장 흰 말', blanket: '#e3b23c', saddle: '#c8323a', mane: '#f6e7c1' },
]

// 목마 한 마리 (몸통 가운데 = 원점, +z를 바라봐요). 달리는 자세: 앞다리는 접어 올리고 뒷다리는 뒤로 뻗어요
function horseParts(look) {
  const W_ = WHITE
  const parts = [
    ['sph', W_, [0, 0, 0], null, [0.22, 0.26, 0.6]], // 몸통 (좁게 → 탄 사람 다리가 양옆으로 내려와요)
    ['sph', W_, [0, 0.04, 0.42], null, [0.2, 0.24, 0.26]], // 가슴
    ['sph', W_, [0, 0.02, -0.4], null, [0.22, 0.25, 0.27]], // 엉덩이
    // 목: 둥근 덩어리 세 개를 겹쳐 굵고 휘어진 목 (원기둥은 끝면이 납작하게 보여요)
    ['sph', W_, [0, 0.2, 0.5], [0.55, 0, 0], [0.15, 0.2, 0.18]],
    ['sph', W_, [0, 0.38, 0.62], [0.6, 0, 0], [0.13, 0.19, 0.16]],
    ['sph', W_, [0, 0.54, 0.74], [0.7, 0, 0], [0.11, 0.16, 0.13]],
    ['sph', W_, [0, 0.62, 0.92], [0.85, 0, 0], [0.1, 0.12, 0.24]], // 머리
    ['sph', '#e9dfd2', [0, 0.48, 1.06], null, [0.085, 0.085, 0.1]], // 주둥이
    ['cone', W_, [0.05, 0.8, 0.8], [-0.2, 0, 0], [0.035, 0.12, 0.03]], // 귀
    ['cone', W_, [-0.05, 0.8, 0.8], [-0.2, 0, 0], [0.035, 0.12, 0.03]],
    ['sph', '#2a2320', [0.085, 0.66, 0.93], null, [0.025, 0.025, 0.025]], // 눈
    ['sph', '#2a2320', [-0.085, 0.66, 0.93], null, [0.025, 0.025, 0.025]],
    seg('box', look.mane, [0, 0.175, 0.367], [0, 0.675, 0.697], [0.05, 0.1]), // 갈기 (금빛)
    ['sph', look.mane, [0, 0.76, 0.86], null, [0.05, 0.05, 0.07]], // 앞머리
    seg('cone', look.mane, [0, -0.42, -0.98], [0, 0.06, -0.66], 0.1), // 꼬리
    // 안장 천 + 금빛 테두리 두 줄
    ['sph', look.blanket, [0, 0.03, 0.02], null, [0.235, 0.24, 0.36]],
    ['sph', GOLD, [0, -0.07, 0.02], null, [0.245, 0.03, 0.37]],
    ['sph', GOLD, [0, 0.13, 0.02], null, [0.238, 0.022, 0.365]],
    // 안장 (윗면 y = 0.305)
    ['box', look.saddle, [0, 0.27, 0], null, [0.22, 0.07, 0.32]],
    ['box', GOLD, [0, 0.31, -0.16], null, [0.2, 0.1, 0.05]],
    ['box', GOLD, [0, 0.31, 0.16], null, [0.08, 0.1, 0.06]],
    // 가슴 장식 · 굴레 · 고삐
    ['sph', GOLD, [0, 0.12, 0.68], null, [0.07, 0.07, 0.03]],
    ['box', '#c8323a', [0, 0.53, 1.0], [0.85, 0, 0], [0.215, 0.028, 0.03]],
    seg('box', '#c8323a', [0.09, 0.5, 1.0], [0.08, 0.32, 0.18], [0.012, 0.012]),
    seg('box', '#c8323a', [-0.09, 0.5, 1.0], [-0.08, 0.32, 0.18], [0.012, 0.012]),
    // 어깨·넓적다리 근육
    ['sph', W_, [0.12, -0.06, 0.42], null, [0.09, 0.15, 0.12]],
    ['sph', W_, [-0.12, -0.06, 0.42], null, [0.09, 0.15, 0.12]],
    ['sph', W_, [0.12, -0.08, -0.42], null, [0.1, 0.17, 0.15]],
    ['sph', W_, [-0.12, -0.08, -0.42], null, [0.1, 0.17, 0.15]],
  ]
  // 다리 4개: [어깨/엉덩이, 무릎, 발굽]
  const legs = [
    [[0.11, -0.12, 0.42], [0.11, -0.36, 0.66], [0.11, -0.53, 0.5]],
    [[-0.11, -0.12, 0.42], [-0.11, -0.42, 0.6], [-0.11, -0.61, 0.47]],
    [[0.12, -0.14, -0.42], [0.12, -0.42, -0.62], [0.12, -0.62, -0.86]],
    [[-0.12, -0.14, -0.42], [-0.12, -0.45, -0.56], [-0.12, -0.68, -0.74]],
  ]
  for (const [a, b, c] of legs) {
    parts.push(seg('cyl', W_, a, b, 0.07))
    parts.push(['sph', W_, b, null, [0.055, 0.055, 0.055]])
    parts.push(seg('cyl', W_, b, c, 0.048))
    const d = new THREE.Vector3(...c).sub(new THREE.Vector3(...b)).normalize().multiplyScalar(0.05)
    parts.push(seg('cyl', GOLD, c, [c[0] + d.x, c[1] + d.y, c[2] + d.z], 0.058)) // 금빛 발굽
  }
  return parts
}

// 황금 마차 (바닥 = 마루 높이 0, +z를 바라봐요). 파란 바퀴 + 금빛 등판 + 붉은 의자
function chariotParts() {
  const NAVY = '#24407a'
  const parts = [
    ['box', GOLD, [0, 0.25, 0], null, [0.95, 0.14, 1.25]],
    ['box', '#8e2b45', [0, 0.47, -0.2], null, [0.82, 0.1, 0.44]], // 의자 (윗면 0.52)
    ['box', GOLD, [0, 1.0, -0.47], null, [0.98, 1.05, 0.1]], // 등판
    ['sph', GOLD, [0, 1.55, -0.47], null, [0.52, 0.24, 0.08]],
    ['sph', '#f4ecd6', [0, 1.05, -0.41], null, [0.28, 0.3, 0.03]], // 등판 거울
    ['box', GOLD, [0.47, 0.58, -0.05], null, [0.06, 0.5, 1.05]],
    ['box', GOLD, [-0.47, 0.58, -0.05], null, [0.06, 0.5, 1.05]],
    ['box', '#2aa39a', [0.505, 0.6, -0.05], null, [0.02, 0.3, 0.7]],
    ['box', '#2aa39a', [-0.505, 0.6, -0.05], null, [0.02, 0.3, 0.7]],
    ['box', GOLD, [0, 0.55, 0.58], null, [0.95, 0.45, 0.06]],
    ['sph', GOLD, [0, 0.85, 0.62], null, [0.18, 0.18, 0.06]],
  ]
  for (const [wx, wz, wr] of [[0.55, -0.3, 0.38], [-0.55, -0.3, 0.38], [0.55, 0.42, 0.28], [-0.55, 0.42, 0.28]]) {
    parts.push(['cyl', NAVY, [wx, wr, wz], [0, 0, Math.PI / 2], [wr, 0.06, wr]])
    parts.push(['cyl', GOLD, [wx * 1.04, wr, wz], [0, 0, Math.PI / 2], [wr * 0.28, 0.08, wr * 0.28]])
    for (let k = 0; k < 4; k += 1) parts.push(['box', GOLD, [wx * 1.02, wr, wz], [(k * Math.PI) / 4, 0, 0], [0.03, wr * 1.8, 0.035]])
  }
  return parts
}

const GOLD_MAT = new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.32, metalness: 0.65 })
const BRASS_MAT = new THREE.MeshStandardMaterial({ color: '#e0bd62', roughness: 0.25, metalness: 0.75 })
const BULB_MAT = new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffd98a', emissiveIntensity: 0.7, roughness: 0.4 })
const ARROW_MAT = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb800', emissiveIntensity: 0.9 })
const BULB_GEO = new THREE.SphereGeometry(1, 8, 6)
const _p = new THREE.Vector3()

// 천장: 가운데 남색 + 작은 조명, 둘레는 구름·리본·날개 달린 말이 그려진 하늘
const ceilingTex = () =>
  canvasTex('cr-ceiling', 1024, 1024, (ctx, S) => {
    const c = S / 2
    const inner = (3.0 / RIM) * c
    ctx.fillStyle = '#28305e'
    ctx.fillRect(0, 0, S, S)
    const g = ctx.createRadialGradient(c, c, inner, c, c, c)
    g.addColorStop(0, '#a9cfe6')
    g.addColorStop(1, '#5f9fc6')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(c, c, c, 0, Math.PI * 2)
    ctx.arc(c, c, inner, 0, Math.PI * 2, true)
    ctx.fill()
    const rnd = ((seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647))(91)
    // 리본 (청록 + 금빛 테두리)
    for (let k = 0; k < 12; k += 1) {
      const a0 = (k / 12) * Math.PI * 2
      const a1 = a0 + (Math.PI * 2) / 12
      const p = (a, r) => [c + Math.cos(a) * r, c + Math.sin(a) * r]
      for (const [col, lw] of [['#3e7c80', 16], ['#d2b064', 4]]) {
        ctx.strokeStyle = col
        ctx.lineWidth = lw
        ctx.beginPath()
        ctx.moveTo(...p(a0, inner + 30))
        ctx.bezierCurveTo(...p(a0 + 0.2, c * 0.95), ...p(a1 - 0.25, inner + 10), ...p(a1, c * 0.9))
        ctx.stroke()
      }
    }
    // 구름
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    for (let k = 0; k < 22; k += 1) {
      const a = rnd() * Math.PI * 2
      const r = inner + 30 + rnd() * (c - inner - 60)
      const x = c + Math.cos(a) * r
      const y = c + Math.sin(a) * r
      for (let j = 0; j < 5; j += 1) {
        ctx.beginPath()
        ctx.arc(x + (rnd() - 0.5) * 50, y + (rnd() - 0.5) * 22, 12 + rnd() * 14, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // 날개 달린 흰 말 (단순한 모양)
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2 + 0.3
      const r = (inner + c) / 2
      ctx.save()
      ctx.translate(c + Math.cos(a) * r, c + Math.sin(a) * r)
      ctx.rotate(a + Math.PI / 2)
      ctx.fillStyle = '#fbf8f0'
      ctx.beginPath()
      ctx.ellipse(0, 0, 34, 15, 0, 0, Math.PI * 2) // 몸
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(30, -16, 9, 16, -0.6, 0, Math.PI * 2) // 목·머리
      ctx.fill()
      ctx.beginPath() // 날개
      ctx.moveTo(-6, -8)
      ctx.quadraticCurveTo(-20, -62, 18, -58)
      ctx.quadraticCurveTo(6, -30, 10, -8)
      ctx.fill()
      ctx.fillRect(-26, 8, 5, 22) // 다리
      ctx.fillRect(16, 8, 5, 20)
      ctx.restore()
    }
    // 금빛 경계 + 남색 천장의 작은 조명
    ctx.strokeStyle = '#d4b25a'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(c, c, inner, 0, Math.PI * 2)
    ctx.stroke()
    for (const [r, n] of [[inner * 0.38, 8], [inner * 0.62, 14], [inner * 0.85, 20]]) {
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * Math.PI * 2
        const x = c + Math.cos(a) * r
        const y = c + Math.sin(a) * r
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 12)
        glow.addColorStop(0, '#fff7d6')
        glow.addColorStop(1, 'rgba(255,240,200,0)')
        ctx.fillStyle = glow
        ctx.fillRect(x - 12, y - 12, 24, 24)
      }
    }
  })
// 가운데 기둥: 위 금빛 띠(타원 그림) · 붉은 아치(청록 마름모) · 파란 옷 여인 조각 · 아래 크림색 꽃무늬
const drumTex = () =>
  canvasTex('cr-drum', 1024, 512, (ctx, Wd, H) => {
    ctx.fillStyle = '#c9a24a'
    ctx.fillRect(0, 0, Wd, H)
    // 위 띠: 크림 타원 그림
    for (let k = 0; k < 4; k += 1) {
      const x = (k + 0.5) * (Wd / 4)
      ctx.fillStyle = '#f2e6c9'
      ctx.beginPath()
      ctx.ellipse(x, 48, 70, 30, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = k % 2 ? '#e6a9a0' : '#9cc3d6'
      ctx.beginPath()
      ctx.ellipse(x, 48, 52, 20, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    // 가운데: 붉은 아치 2개 + 파란 옷 여인 2명
    for (let k = 0; k < 4; k += 1) {
      const x0 = k * (Wd / 4)
      const w = Wd / 4
      if (k % 2 === 0) {
        ctx.fillStyle = '#8c6a2a'
        ctx.fillRect(x0 + 18, 110, w - 36, 290)
        ctx.fillStyle = '#c8323a'
        ctx.beginPath()
        ctx.moveTo(x0 + 34, 392)
        ctx.lineTo(x0 + 34, 170)
        ctx.arc(x0 + w / 2, 170, w / 2 - 34, Math.PI, 0)
        ctx.lineTo(x0 + w - 34, 392)
        ctx.fill()
        ctx.fillStyle = '#3ec1b3'
        for (const y of [220, 320]) {
          ctx.beginPath()
          ctx.moveTo(x0 + w / 2, y - 34)
          ctx.lineTo(x0 + w / 2 + 22, y)
          ctx.lineTo(x0 + w / 2, y + 34)
          ctx.lineTo(x0 + w / 2 - 22, y)
          ctx.fill()
        }
      } else {
        ctx.fillStyle = '#e9dcc0'
        ctx.fillRect(x0 + 30, 110, w - 60, 290)
        const cx = x0 + w / 2
        ctx.fillStyle = '#5fb6c9' // 파란 옷
        ctx.beginPath()
        ctx.moveTo(cx - 26, 190)
        ctx.lineTo(cx + 26, 190)
        ctx.lineTo(cx + 46, 395)
        ctx.lineTo(cx - 46, 395)
        ctx.fill()
        ctx.fillStyle = '#f1d2b4'
        ctx.beginPath()
        ctx.arc(cx, 165, 22, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#7a4a2a'
        ctx.beginPath()
        ctx.arc(cx, 155, 22, Math.PI, 0)
        ctx.fill()
        ctx.fillStyle = '#e08a3a' // 바구니
        ctx.fillRect(cx - 30, 120, 60, 20)
        ctx.fillStyle = '#f1d2b4'
        ctx.fillRect(cx - 34, 140, 8, 50)
        ctx.fillRect(cx + 26, 140, 8, 50)
      }
      ctx.fillStyle = '#e2c46a' // 금빛 기둥
      ctx.fillRect(x0, 100, 14, 300)
    }
    // 아래 띠: 크림색 + 금빛 꽃
    ctx.fillStyle = '#efe3c2'
    ctx.fillRect(0, 410, Wd, 102)
    ctx.fillStyle = '#c8323a'
    ctx.fillRect(0, 500, Wd, 12)
    for (let k = 0; k < 16; k += 1) {
      const x = (k + 0.5) * (Wd / 16)
      ctx.fillStyle = '#d4a84a'
      for (let j = 0; j < 6; j += 1) {
        const a = (j / 6) * Math.PI * 2
        ctx.beginPath()
        ctx.ellipse(x + Math.cos(a) * 12, 456 + Math.sin(a) * 12, 9, 5, a, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#c8323a'
      ctx.beginPath()
      ctx.arc(x, 456, 6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#8c6a2a'
    ctx.fillRect(0, 100, Wd, 8)
    ctx.fillRect(0, 400, Wd, 10)
  }, 3)
// 지붕 둘레 띠: 크림 바탕 + 청록 타원 틀 속 거울 + 금빛 얼굴 장식
const fasciaTex = () =>
  canvasTex('cr-fascia', 1024, 192, (ctx, Wd, H) => {
    ctx.fillStyle = '#f3e8cc'
    ctx.fillRect(0, 0, Wd, H)
    ctx.fillStyle = '#d4ac4c'
    ctx.fillRect(0, 0, Wd, 22)
    ctx.fillRect(0, H - 22, Wd, 22)
    ctx.fillStyle = '#2f7f7a'
    ctx.fillRect(0, 22, Wd, 8)
    ctx.fillRect(0, H - 30, Wd, 8)
    for (let k = 0; k < 4; k += 1) {
      const x = (k + 0.5) * (Wd / 4)
      ctx.fillStyle = '#d4ac4c'
      ctx.beginPath()
      ctx.ellipse(x, H / 2, 86, 56, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#2f7f7a'
      ctx.beginPath()
      ctx.ellipse(x, H / 2, 76, 48, 0, 0, Math.PI * 2)
      ctx.fill()
      const g = ctx.createLinearGradient(x - 60, 60, x + 60, 130)
      g.addColorStop(0, '#e9f2f6')
      g.addColorStop(0.5, '#9fb7c4')
      g.addColorStop(1, '#dfe9ee')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(x, H / 2, 62, 36, 0, 0, Math.PI * 2)
      ctx.fill()
      // 사이 금빛 얼굴 장식
      const fx = k * (Wd / 4)
      ctx.fillStyle = '#c9a03e'
      ctx.beginPath()
      ctx.arc(fx, H / 2, 44, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#e8c870'
      ctx.beginPath()
      ctx.arc(fx, H / 2, 30, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#9a7428'
      ctx.fillRect(fx - 12, H / 2 - 8, 6, 6)
      ctx.fillRect(fx + 6, H / 2 - 8, 6, 6)
      ctx.fillRect(fx - 8, H / 2 + 10, 16, 4)
    }
  }, 4)
// 나무 마루 (나란한 널빤지)
const woodTex = () =>
  canvasTex('cr-wood', 512, 512, (ctx, S) => {
    const tones = ['#dcb985', '#d3ad78', '#e2c293', '#cfa56f']
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = tones[i % tones.length]
      ctx.fillRect(i * 32, 0, 32, S)
      ctx.fillStyle = 'rgba(90,60,30,0.35)'
      ctx.fillRect(i * 32, 0, 2, S)
      for (let j = 0; j < 3; j += 1) ctx.fillRect(i * 32, ((i * 97 + j * 173) % S), 32, 2)
    }
  })
// 지붕: 크림·청록 줄무늬
const roofTex = () =>
  canvasTex('cr-roof', 512, 64, (ctx, Wd, H) => {
    for (let i = 0; i < 24; i += 1) {
      ctx.fillStyle = i % 2 ? '#2f8a7a' : '#f3ead2'
      ctx.fillRect((i * Wd) / 24, 0, Wd / 24 + 1, H)
    }
    ctx.fillStyle = '#d4ac4c'
    for (let i = 0; i < 24; i += 1) ctx.fillRect((i * Wd) / 24 - 2, 0, 4, H)
  })

// ── 자리 목록 (회전하는 판 기준) ──
// 각 자리 각도 a: 위치 (sin a, cos a) × 반지름. 판이 +y로 돌면 앞으로 가는 방향 = (cos a, -sin a)
function buildSlots() {
  const slots = []
  const add = (ring, n, offset, inner) => {
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + offset
      const yaw = Math.atan2(Math.cos(a), -Math.sin(a))
      const chariot = inner && INNER.chariots.includes(i)
      slots.push({ a, ring, yaw, chariot, x: Math.sin(a) * ring, z: Math.cos(a) * ring })
    }
  }
  add(OUTER.ring, OUTER.n, 0, false)
  add(INNER.ring, INNER.n, Math.PI / INNER.n, true)
  let horse = 0
  let chariot = 0
  return slots.map((s, i) => {
    if (s.chariot) {
      chariot += 1
      return { ...s, idx: i, kind: 'chariot', name: `황금 마차 ${chariot}`, look: null }
    }
    horse += 1
    const look = HORSE_LOOKS[(i * 5) % HORSE_LOOKS.length]
    return { ...s, idx: i, kind: 'horse', name: `${look.name} ${horse}번`, look, phase: i * 1.7 }
  })
}

export default function Carousel() {
  const slots = useMemo(buildSlots, [])
  const geos = useMemo(() => {
    const horse = new Map(HORSE_LOOKS.map((look) => [look, build(horseParts(look))]))
    return { horse, chariot: build(chariotParts()) }
  }, [])
  useEffect(() => () => {
    geos.horse.forEach((g) => g.dispose())
    geos.chariot.dispose()
  }, [geos])

  // 좌석 (회전판 기준): 말은 안장 윗면, 마차는 의자 윗면. id 'h…' = 말(다리 벌린 자세), 'c…' = 마차(의자 자세)
  const localSeats = useMemo(
    () =>
      slots.map((s) => {
        if (s.kind === 'chariot') {
          const off = CHARIOT_SEAT.z
          return { id: `c${s.idx}`, x: s.x + Math.sin(s.yaw) * off, y: CHARIOT_SEAT.y, z: s.z + Math.cos(s.yaw) * off, yaw: s.yaw, taken: false }
        }
        return { id: `h${s.idx}`, x: s.x, y: HORSE_Y + SADDLE, z: s.z, yaw: s.yaw, taken: false }
      }),
    [slots],
  )
  const vehicle = useMemo(() => {
    const v = { id: 'park_carousel', label: '회전목마', stopped: true, w: R * 2, l: R * 2, reach: 0.6, seats: [], center: [0, 0] }
    // 가장 가까운 빈 말(마차)을 골라요 → 그 위에 금빛 화살표, E로 타기
    v.pickSeat = (x, z) => nearestFree(v, x, z)
    // 내리는 자리: 탄 말에서 바깥쪽으로 판 밖 땅
    v.exitOf = (seat) => {
      const [cx, cz] = v.center
      let dx = seat.position[0] - cx
      let dz = seat.position[2] - cz
      const len = Math.hypot(dx, dz) || 1
      dx /= len
      dz /= len
      return [cx + dx * (R + 1.4), 0.1, cz + dz * (R + 1.4)]
    }
    return v
  }, [])
  useEffect(() => registerVehicle(vehicle), [vehicle])

  // 다른 사람이 앉은 좌석 id (hj.sit) → 그 말은 "빈 말"이 아니에요
  const remoteTaken = useRemoteTaken()

  const spin = useRef(null)
  const bobs = useRef([])
  const arrow = useRef(null)
  const ceilMats = useMemo(() => ({ ceiling: glowMat(ceilingTex(), '#6fa6c8', { side: THREE.DoubleSide }), fascia: glowMat(fasciaTex(), '#f3e8cc', { side: THREE.DoubleSide }), drum: glowMat(drumTex(), '#c9a24a', { side: THREE.DoubleSide }) }), [])
  const wood = useMemo(() => {
    const t = woodTex()
    return new THREE.MeshStandardMaterial({ map: t, color: t ? '#ffffff' : '#d8b483', roughness: 0.7 })
  }, [])
  const roof = useMemo(() => {
    const t = roofTex()
    return new THREE.MeshStandardMaterial({ map: t, color: t ? '#ffffff' : '#f3ead2', roughness: 0.55, side: THREE.DoubleSide })
  }, [])

  // [11/30] 탈것 자리를 카메라보다 먼저 옮겨요 (1인칭 떨림 방지)
  useFrame(() => {
    const g = spin.current
    if (!g) return
    const t = sharedSeconds()
    const [angle, speed] = spinAt(t)
    g.rotation.y = angle
    // 말 오르내리기 (돌 때만; 멈추면 그 높이에 서 있어요)
    slots.forEach((s, i) => {
      if (s.kind !== 'horse') return
      const y = HORSE_Y + Math.sin(angle * 3 + s.phase) * BOB
      const b = bobs.current[i]
      if (b) b.position.y = y
      localSeats[i].y = y + SADDLE
    })
    const cycle = t % (LOAD + RIDE)
    vehicle.stopped = cycle < LOAD - 0.3 && speed === 0
    // 판의 월드 중심 (내리는 자리 계산용)
    if (g.parent) {
      _p.set(0, 0, 0)
      g.localToWorld(_p)
      vehicle.center[0] = _p.x
      vehicle.center[1] = _p.z
    }
    updateVehicleWorld(vehicle, g, localSeats, [0, 0.1, R + 1.4])
    // 좌석 주인 표시: 내가 탄 자리 + 다른 사람이 탄 자리
    markTaken(vehicle, remoteTaken.current)
    const { seated, nearby } = usePalaceSeatStore.getState()
    for (const seat of vehicle.seats) {
      if (seat.pose === undefined) {
        const s = slots[vehicle.seats.indexOf(seat)]
        seat.pose = s.kind === 'horse' ? 'horse' : 'chair'
        seat.name = s.name
        seat.slot = s.idx
      }
    }
    // 고른 말 위 금빛 화살표 (멈춰 있고, 내가 아직 안 탔을 때)
    const a = arrow.current
    if (a) {
      const pick = !seated && nearby?.board === vehicle ? nearby.seat : null
      a.visible = Boolean(pick)
      if (pick) {
        const ls = localSeats[pick.slot]
        a.position.set(ls.x, ls.y + 0.95 + Math.sin(t * 4) * 0.08, ls.z)
        a.rotation.y = t * 2
      }
    }
    // 밤 조명: 전구·천장 그림이 환해져요
    const night = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    BULB_MAT.emissiveIntensity = 0.7 + night * 1.9
    ceilMats.ceiling.emissiveIntensity = 0.05 + night * 0.55
    ceilMats.fascia.emissiveIntensity = 0.05 + night * 0.5
    ceilMats.drum.emissiveIntensity = 0.04 + night * 0.4
  }, -2)

  // 전구 (지붕 둘레 위·아래 줄, 천장 들보, 가운데 기둥 위, 둘레 거울 장식)
  const bulbs = useMemo(() => {
    const out = []
    const s = [0.07, 0.07, 0.07]
    for (let k = 0; k < 96; k += 1) {
      const a = (k / 96) * Math.PI * 2
      out.push({ p: [Math.sin(a) * (RIM + 0.03), CEIL_Y + 0.02, Math.cos(a) * (RIM + 0.03)], s })
      out.push({ p: [Math.sin(a) * (RIM + 0.03), CEIL_Y + 1.02, Math.cos(a) * (RIM + 0.03)], s })
    }
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + Math.PI / 12
      for (let r = DRUM_R + 0.3; r < RIM - 0.2; r += 0.42) out.push({ p: [Math.sin(a) * r, CEIL_Y - 0.12, Math.cos(a) * r], s: [0.06, 0.06, 0.06] })
    }
    for (let k = 0; k < 36; k += 1) {
      const a = (k / 36) * Math.PI * 2
      out.push({ p: [Math.sin(a) * 3.0, CEIL_Y - 0.08, Math.cos(a) * 3.0], s: [0.055, 0.055, 0.055] })
      out.push({ p: [Math.sin(a) * (DRUM_R + 0.06), CEIL_Y - 0.35, Math.cos(a) * (DRUM_R + 0.06)], s: [0.06, 0.06, 0.06] })
    }
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2
      for (let j = 0; j < 10; j += 1) {
        const b = (j / 10) * Math.PI * 2
        const rr = RIM + 0.05
        const lx = Math.cos(b) * 0.52
        const ly = Math.sin(b) * 0.52
        out.push({ p: [Math.sin(a) * rr + Math.cos(a) * lx, CEIL_Y + 1.5 + ly, Math.cos(a) * rr - Math.sin(a) * lx], s: [0.05, 0.05, 0.05] })
      }
    }
    return out
  }, [])
  // 천장 들보 (금빛) · 거울 방패 장식
  const beams = useMemo(() => {
    const out = []
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + Math.PI / 12
      const mid = (DRUM_R + RIM) / 2
      out.push({ p: [Math.sin(a) * mid, CEIL_Y - 0.06, Math.cos(a) * mid], s: [0.12, 0.1, RIM - DRUM_R], r: [0, a, 0] })
    }
    return out
  }, [])
  const shields = useMemo(() => {
    const out = []
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2
      out.push({ a, p: [Math.sin(a) * (RIM + 0.02), CEIL_Y + 1.5, Math.cos(a) * (RIM + 0.02)] })
    }
    return out
  }, [])

  return (
    <group position={[CX, 0, CZ]}>
      {/* 바깥 디딤단 (돌지 않아요) */}
      <mesh geometry={GEO.cyl48} position={[0, STEP_Y / 2, 0]} scale={[R + 0.5, STEP_Y, R + 0.5]}>
        <meshStandardMaterial color="#a0566a" roughness={0.85} />
      </mesh>
      <mesh position={[0, STEP_Y + 0.005, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[R + 0.32, R + 0.48, 64]} />
        <meshStandardMaterial color="#e8c13a" roughness={0.6} />
      </mesh>
      <group ref={spin}>
        {/* 나무 마루 + 금빛 테두리 */}
        <mesh geometry={GEO.cyl48} position={[0, (STEP_Y + FLOOR_Y) / 2, 0]} scale={[R, FLOOR_Y - STEP_Y, R]} material={GOLD_MAT} />
        <mesh position={[0, FLOOR_Y + 0.004, 0]} rotation-x={-Math.PI / 2} material={wood}>
          <circleGeometry args={[R, 64]} />
        </mesh>
        <mesh position={[0, FLOOR_Y + 0.01, 0]} rotation-x={-Math.PI / 2}>
          <torusGeometry args={[R - 0.06, 0.06, 6, 64]} />
          <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.6} />
        </mesh>
        {/* 가운데 기둥 */}
        <mesh position={[0, (FLOOR_Y + CEIL_Y) / 2, 0]} material={ceilMats.drum}>
          <cylinderGeometry args={[DRUM_R, DRUM_R, CEIL_Y - FLOOR_Y, 36, 1, true]} />
        </mesh>
        <mesh geometry={GEO.cyl} position={[0, FLOOR_Y + 0.12, 0]} scale={[DRUM_R + 0.12, 0.24, DRUM_R + 0.12]} material={GOLD_MAT} />
        <mesh geometry={GEO.cyl} position={[0, CEIL_Y - 0.2, 0]} scale={[DRUM_R + 0.15, 0.4, DRUM_R + 0.15]} material={GOLD_MAT} />
        {/* 천장 (아래를 바라봐요) */}
        <mesh position={[0, CEIL_Y, 0]} rotation-x={Math.PI / 2} material={ceilMats.ceiling}>
          <circleGeometry args={[RIM, 64]} />
        </mesh>
        <mesh position={[0, CEIL_Y - 0.03, 0]} rotation-x={-Math.PI / 2}>
          <torusGeometry args={[3.0, 0.05, 6, 48]} />
          <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.6} />
        </mesh>
        <Instances geometry={GEO.box} material={GOLD_MAT} items={beams} />
        {/* 지붕 둘레 띠 + 위·아래 금빛 테 */}
        <mesh position={[0, CEIL_Y + 0.52, 0]} material={ceilMats.fascia}>
          <cylinderGeometry args={[RIM, RIM, 1.0, 64, 1, true]} />
        </mesh>
        {[CEIL_Y + 0.02, CEIL_Y + 1.02].map((y) => (
          <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[RIM, 0.07, 6, 64]} />
            <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.6} />
          </mesh>
        ))}
        {/* 왕관 장식: 둥근 거울 방패 12개 */}
        {shields.map((s) => (
          <group key={s.a} position={s.p} rotation-y={s.a}>
            <mesh geometry={GEO.cyl} rotation-x={Math.PI / 2} scale={[0.5, 0.08, 0.5]} material={GOLD_MAT} />
            <mesh geometry={GEO.cyl} position={[0, 0, 0.045]} rotation-x={Math.PI / 2} scale={[0.32, 0.02, 0.32]}>
              <meshStandardMaterial color="#cfe0ea" roughness={0.08} metalness={0.9} />
            </mesh>
            <mesh geometry={GEO.sphere} position={[0, 0.62, 0]} scale={[0.12, 0.12, 0.12]} material={GOLD_MAT} />
          </group>
        ))}
        {/* 지붕 + 꼭대기 장식 */}
        <mesh position={[0, CEIL_Y + 1.7, 0]} material={roof}>
          <coneGeometry args={[RIM + 0.15, 1.4, 48, 1, true]} />
        </mesh>
        <mesh geometry={GEO.cyl} position={[0, CEIL_Y + 2.55, 0]} scale={[0.7, 0.55, 0.7]} material={ceilMats.fascia} />
        <mesh geometry={GEO.dome} position={[0, CEIL_Y + 2.82, 0]} scale={[0.75, 0.55, 0.75]} material={GOLD_MAT} />
        <mesh geometry={GEO.sphere} position={[0, CEIL_Y + 3.5, 0]} scale={[0.2, 0.2, 0.2]} material={BULB_MAT} />
        <Instances geometry={BULB_GEO} material={BULB_MAT} items={bulbs} />
        {/* 목마·마차 + 놋쇠 기둥 */}
        {slots.map((s, i) => (
          <group key={s.idx} position={[s.x, 0, s.z]} rotation-y={s.yaw}>
            {s.kind === 'horse' ? (
              <>
                <mesh geometry={GEO.cyl8} material={BRASS_MAT} position={[0, (FLOOR_Y + CEIL_Y) / 2, POLE_Z]} scale={[0.035, CEIL_Y - FLOOR_Y, 0.035]} />
                <mesh geometry={GEO.cyl8} material={GOLD_MAT} position={[0, CEIL_Y - 0.25, POLE_Z]} scale={[0.07, 0.3, 0.07]} />
                <group ref={(el) => (bobs.current[i] = el)} position={[0, HORSE_Y, 0]}>
                  <mesh geometry={geos.horse.get(s.look)} material={RIDE_MAT} />
                </group>
              </>
            ) : (
              <mesh geometry={geos.chariot} material={RIDE_MAT} position={[0, FLOOR_Y, 0]} />
            )}
          </group>
        ))}
        {/* 고른 말 표시 */}
        <mesh ref={arrow} visible={false} rotation-x={Math.PI} scale={[0.18, 0.32, 0.18]} geometry={GEO.cone} material={ARROW_MAT} />
      </group>
    </group>
  )
}

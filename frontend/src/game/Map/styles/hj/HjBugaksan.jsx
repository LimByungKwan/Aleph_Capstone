import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody, TrimeshCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { GEO, Instances, mat } from '../kit.jsx'
import { live } from '../../../timeOfDay.js'
import { getSignTexture } from '../textures.js'
import { HanokHall, ashlarMat } from './HjHanok.jsx'
import { StoneFloor } from './HjPalaceGround.jsx'
import { GATE, GATE_TOP, Sukjeongmun } from './HjSukjeongmun.jsx'

// [3. 개발 > 프론트엔드] 북악산 (style: "hjBugaksan") — 혜진 영화·드라마 구역, 사진 기반
// 경복궁 북쪽 뒤로 솟은 삼각뿔 모양 산: 짙은 초록 숲 + 군데군데 드러난 흰 화강암 바위,
// 왼쪽(서)에는 바위가 많은 인왕산, 오른쪽(동)으로 이어지는 낮은 능선, 멀리 푸르스름한 북한산 봉우리들.
// 궁궐 뒤 산(HjBugaksan)은 경복궁과 경성거리 사이 자리에 놓인 지형이에요 (아래 설명).
// MountainRange는 현대 서울(HjModernSeoul)에서도 같은 북악산 배경으로 다시 써요.

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b)
const cone = (x, z, cx, cz, rx, rz, h, p = 1.5) => h * Math.pow(Math.max(0, 1 - Math.hypot((x - cx) / rx, (z - cz) / rz)), p)

// 봉우리 목록: [cx, cz, rx, rz, 높이, 뾰족함, 바위 많음(0~1), 먼 산(0~1)]
export const BUGAK_PEAKS = [
  [12, 100, 92, 78, 96, 1.55, 0.55, 0], // 북악산 (가운데 삼각뿔)
  [70, 112, 70, 52, 52, 1.35, 0.25, 0], // 북악산 동쪽 능선
  [-128, 78, 62, 58, 72, 1.6, 0.9, 0], // 인왕산 (바위산)
  [-60, 92, 55, 45, 38, 1.3, 0.3, 0], // 사이 고개
  [150, 96, 72, 60, 48, 1.3, 0.2, 0], // 동쪽 낮은 산
  [40, 235, 120, 70, 150, 1.25, 0.6, 1], // 북한산 (멀리)
  [-80, 220, 110, 60, 118, 1.3, 0.5, 1],
  [175, 215, 90, 60, 122, 1.35, 0.55, 1],
]

// 높이 함수 (아이템 기준 x, z)
function heightAt(peaks, x, z, edgeX) {
  let h = 6 * smooth(0, 40, z) + 18 * smooth(30, 140, z) // 기슭 → 뒤로 갈수록 높은 바탕
  for (const [cx, cz, rx, rz, ph, p] of peaks) h = Math.max(h, cone(x, z, cx, cz, rx, rz, ph, p) + 4 * smooth(0, 40, z))
  h += (Math.sin(x * 0.09 + z * 0.05) * 2.2 + Math.cos(x * 0.05 - z * 0.11) * 1.8) * smooth(0, 30, z)
  h *= smooth(0, 14, z) // 맵 끝(z 0)에서는 땅 높이와 같게
  h *= 1 - smooth(edgeX * 0.82, edgeX, Math.abs(x)) * 0.85 // 양 끝은 낮게 (바깥 산과 이어지게)
  return Math.max(0, h)
}
// 이 자리 바위가 얼마나 드러나는지 (0~1)
function rockAt(peaks, x, z) {
  let rock = 0
  for (const [cx, cz, rx, rz, , , r] of peaks) {
    const k = 1 - Math.hypot((x - cx) / rx, (z - cz) / rz)
    if (k > 0) rock = Math.max(rock, r * smooth(0.25, 0.75, k))
  }
  const n = Math.sin(x * 0.31 + z * 0.17) * Math.cos(x * 0.13 - z * 0.27)
  return rock * smooth(0.15, 0.55, n + rock * 0.35)
}

const FOREST = [new THREE.Color('#3f6b3a'), new THREE.Color('#4f7d43'), new THREE.Color('#5e8a4c'), new THREE.Color('#6f9655')]
const GRANITE = new THREE.Color('#d2cdbf')
const FAR = new THREE.Color('#8fa6ad')
const FOOT = new THREE.Color('#6d8f55')
const AUTUMN = [new THREE.Color('#c9652a'), new THREE.Color('#b8432a'), new THREE.Color('#d99a32'), new THREE.Color('#8a6a2e')]
const SNOW = new THREE.Color('#eef2f4')

/**
 * 산줄기 지형. width × depth 땅에 peaks로 솟은 산을 그려요 (아이템 기준 x: -width/2~width/2, z: 0~depth)
 */
export function MountainRange({ peaks = BUGAK_PEAKS, width = 460, depth = 300, step = 4, trees = 700, rocks = 46 }) {
  const { geometry, treeItems, rockItems } = useMemo(() => {
    const nx = Math.round(width / step)
    const nz = Math.round(depth / step)
    const pos = []
    const col = []
    const idx = []
    const edgeX = width / 2
    let seed = 5
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let j = 0; j <= nz; j += 1) {
      for (let i = 0; i <= nx; i += 1) {
        const x = -width / 2 + i * step
        const z = j * step
        const h = heightAt(peaks, x, z, edgeX)
        pos.push(x, h, z)
        // 숲 색: 칸마다 짙고 옅은 초록이 섞이고, 바위 자리는 흰 화강암, 먼 산은 푸르스름하게
        const c = FOREST[Math.floor((Math.sin(x * 0.37 + z * 0.23) * 0.5 + 0.5) * 3.99)].clone()
        c.lerp(FOOT, (1 - smooth(4, 26, h)) * 0.5)
        c.lerp(GRANITE, rockAt(peaks, x, z) * smooth(18, 50, h) * 0.85)
        c.lerp(FAR, smooth(150, 230, z) * 0.6)
        col.push(c.r, c.g, c.b)
        if (i && j) {
          const a = j * (nx + 1) + i
          idx.push(a - nx - 2, a - 1, a - nx - 1, a - nx - 1, a - 1, a)
        }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()

    // 나무: 기슭~중턱 숲 (바위 자리·먼 산 제외), 둥근 잎 덩어리
    const treeItems = []
    for (let k = 0; k < trees * 3 && treeItems.length < trees; k += 1) {
      const x = (r() - 0.5) * width * 0.9
      const z = 6 + r() * 150
      const h = heightAt(peaks, x, z, edgeX)
      if (h > 70 || rockAt(peaks, x, z) > 0.35) continue
      const s = 1.6 + r() * 2.2
      treeItems.push({ p: [x, h + s * 0.55, z], s: [s, s * 1.25, s], c: FOREST[Math.floor(r() * 4)].getStyle() })
    }
    // 드러난 화강암 바위 (사진처럼 흰 바위 덩어리)
    const rockItems = []
    for (let k = 0; k < rocks * 40 && rockItems.length < rocks; k += 1) {
      const x = (r() - 0.5) * width * 0.8
      const z = 20 + r() * 140
      const h = heightAt(peaks, x, z, edgeX)
      if (h < 24 || rockAt(peaks, x, z) < 0.45) continue
      const s = 3 + r() * 6
      rockItems.push({ p: [x, h - s * 0.2, z], s: [s * 1.4, s * 0.55, s], r: [0, r() * 3, 0], c: r() > 0.5 ? '#ddd8ca' : '#c9c3b4' })
    }
    return { geometry: g, treeItems, rockItems }
  }, [peaks, width, depth, step, trees, rocks])

  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial vertexColors roughness={1} flatShading />
      </mesh>
      <Instances geometry={GEO.ico} material={LEAVES} items={treeItems} />
      <Instances geometry={GEO.rock} material={ROCK} items={rockItems} />
    </group>
  )
}
const LEAVES = mat('#ffffff', { roughness: 0.95, flat: true })
const FALL_LEAVES = ['#d9532a', '#e07a2a', '#e8b23a', '#c0392b', '#f0c24a', '#b85a2a']
// [11/30] 등산로 옆 낙엽 (자세히): 예전엔 납작한 빨강·노랑 상자라 점처럼 보였어요.
//  단풍잎(손바닥 모양 5갈래 + 잎자루) · 은행잎(부채 모양 + 가운데 갈라짐) 모양을 만들고, 가장자리를 살짝 말아 올려요.
//  크기 1 = 지름 약 1m 모양 → 놓을 때 0.1~0.17배로 줄여요. 바닥에 눕힌 모양(XZ 평면)이에요.
function leafGeometry(shape, curl) {
  const g = new THREE.ShapeGeometry(shape, 6)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    // 눕히기 (y → -z) + 가장자리 말림 (가운데서 멀수록 살짝 위로)
    pos.setXYZ(i, x, curl * (x * x + y * y), -y)
  }
  g.computeVertexNormals()
  return g
}
const MAPLE_LEAF = (() => {
  const sh = new THREE.Shape()
  const lobes = 5
  const pts = []
  for (let k = 0; k <= lobes * 2; k += 1) {
    // 갈래 끝(바깥)과 갈래 사이 오목한 곳(안쪽)을 번갈아, 위쪽 반원 + 아래로 조금
    const a = Math.PI * 1.15 - (k / (lobes * 2)) * Math.PI * 1.3
    const tip = k % 2 === 0
    const r = tip ? (k === lobes ? 0.5 : 0.44) : 0.2
    pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.95 + 0.05])
    if (tip) pts.push([Math.cos(a - 0.12) * r * 0.82, Math.sin(a - 0.12) * r * 0.82 + 0.05]) // 갈래 끝 톱니
  }
  sh.moveTo(0, -0.08)
  for (const [x, y] of pts) sh.lineTo(x, y)
  sh.lineTo(0.02, -0.08)
  // 잎자루
  sh.lineTo(0.015, -0.32)
  sh.lineTo(-0.01, -0.32)
  sh.lineTo(0, -0.08)
  return leafGeometry(sh, 0.18)
})()
const GINKGO_LEAF = (() => {
  const sh = new THREE.Shape()
  sh.moveTo(0, -0.3) // 잎자루 끝
  sh.lineTo(0.02, -0.06)
  sh.quadraticCurveTo(0.5, 0.05, 0.46, 0.3) // 오른쪽 부채
  sh.quadraticCurveTo(0.3, 0.42, 0.06, 0.36)
  sh.lineTo(0, 0.24) // 가운데 갈라짐
  sh.lineTo(-0.06, 0.36)
  sh.quadraticCurveTo(-0.3, 0.42, -0.46, 0.3) // 왼쪽 부채
  sh.quadraticCurveTo(-0.5, 0.05, -0.02, -0.06)
  sh.lineTo(0, -0.3)
  return leafGeometry(sh, 0.14)
})()
const LEAF_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide })
const MAPLE_COLS = ['#c8321f', '#d9532a', '#b3261e', '#e0702a', '#9e2a1c', '#e88a2c']
const GINKGO_COLS = ['#f0c24a', '#e8b23a', '#f3d05a', '#d9a22e']
const DRY_COLS = ['#8a5a32', '#9b6a3a', '#7a4e2c']
const ROCK = mat('#ffffff', { roughness: 0.9, flat: true })

// ─────────────────────────────────────────────────────────────────────────────
// [3. 개발 > 프론트엔드] 경복궁과 경성거리 사이 북악산 (style: "hjBugaksan", 사진 기반)
// 경성거리(hj_drama.json gs_*)를 북쪽으로 60m 옮겨 생긴 자리(아이템 기준 z 0 = 궁궐 뒤 길 바로 북쪽 ~ z 59 = 경성 시계탑 광장 입구)에
//  · 가운데 동쪽: 둥근 삼각뿔 북악산 봉우리(약 44m) + 꼭대기 팔각정
//  · 서쪽: 흰 화강암이 드러난 바위 봉우리(인왕산 느낌) → 바다 쪽 곶으로 낮아짐
//  · 산등성이를 따라 한양도성 성곽(여장 포함), 고갯길 위에 숙정문(돌 홍예문 + 문루)
//  · 신무문 앞에서 시계탑 광장까지 고갯길(돌길 + 양쪽 석축 + 석등), 궁궐 쪽 산자락은 장대석 석축
//  · 소나무·활엽수 숲, 비탈에 드러난 너럭바위, 서쪽 산자락으로 기찻길 터널(gs_tunnel_s)이 뚫려 있어요
// 아이템 기준 x = 구역 x, +z = 북쪽. 산은 지형 그대로 충돌(TrimeshCollider) + 석축·숙정문은 상자 충돌.
export const PASS = { x0: -2.5, x1: 11.5 } // 고갯길 (신무문 x 0, 인력거 길 x 8.6)
export const BUGAK_DEPTH = 59
const GATE_Z = 29 // 숙정문 (고갯길 위 성곽 줄)
const SUMMIT = { x: 23, z: 31 } // 북악산 꼭대기 (팔각정)
const TUNNEL = { x0: -53.5, x1: -39.7, z0: 45.6 } // 기찻길 터널 입구 (gs_tunnel_s) — 이 북쪽은 평지

// 봉우리: [cx, cz, rx, rz, 높이, 뾰족함, 바위(0~1)]
const PASS_PEAKS = [
  [SUMMIT.x, SUMMIT.z, 28, 27, 42, 1.05, 0.32], // 북악산 (대부분 숲, 군데군데 흰 바위)
  [-22, 29, 22, 23, 40, 1.45, 1.0], // 서쪽 바위 봉우리 (11/30: 더 높게, 바위만)
]
const noise = (x, z) =>
  Math.sin(x * 0.21 + z * 0.13) * 1.1 + Math.cos(x * 0.11 - z * 0.27) * 1.3 + Math.sin(x * 0.53 + z * 0.41) * 0.45 + Math.cos(x * 0.07 + z * 0.05) * 1.6

function rawHeight(x, z) {
  if (z <= 0 || z >= BUGAK_DEPTH) return 0
  // 산등성이 바탕 (z 30 부근이 가장 높은 띠)
  let h = 12 * Math.max(0, 1 - ((z - 30) / 27) ** 2)
  for (const [cx, cz, rx, rz, ph, p] of PASS_PEAKS) h = Math.max(h, cone(x, z, cx, cz, rx, rz, ph, p) + 4)
  h += noise(x, z) * smooth(2, 10, h)
  // 궁궐 쪽 석축(0.8m 안쪽부터 2.6m) → 비탈, 경성 쪽은 낮게 내려와 광장과 만남
  h = Math.min(h, 2.6 + z * 2.4) * smooth(0, 0.8, z)
  h *= 1 - smooth(BUGAK_DEPTH - 9, BUGAK_DEPTH, z)
  // 양 끝 (서쪽 바다 곶 끝, 동쪽 구역 밖)
  // 서쪽은 기찻길 터널을 감쌀 만큼만 (바다 위로는 안 나가요), 동쪽은 구역 밖에서 낮아져요
  h *= smooth(-60, -50, x) * (1 - smooth(33, 44, x)) // 동쪽은 구역 끝(x 40)에서 멈춰요 — 그 너머는 해월 드림파크
  // 고갯길: 길 바닥은 0, 양쪽은 석축(3.5m)에서 다시 비탈
  const dPass = Math.max(PASS.x0 - x, x - PASS.x1)
  if (dPass < 0) return 0
  h = Math.min(h, 3.5 + dPass * 1.9)
  // [11/30] 숙정문 둘레는 산이 석축을 덮지 않게 낮춰요 (문 앞뒤 6m · 양끝까지 석축 벽이 다 보여요)
  {
    const mid = (PASS.x0 + PASS.x1) / 2
    const gx = Math.max(0, Math.abs(x - mid) - (GATE.w / 2 + 0.5))
    const gz = Math.max(0, Math.abs(z - GATE_Z) - (GATE.d / 2 + 6))
    const gd = Math.hypot(gx, gz)
    if (gd < 12) h = Math.min(h, (Math.abs(x - mid) < GATE.w / 2 + 0.5 ? 0.8 : 1.2) + gd * 1.5)
  }
  // 기찻길 터널: 입구 돌벽(z0+5.2~6) 뒤에서 땅이 끝나요 → 아치 구멍 앞을 산비탈이 메우지 않고 굴이 그대로 보여요
  // (땅이 내려오는 비탈은 입구 흙언덕·돌벽 안쪽에 숨겨요)
  if (x > TUNNEL.x0 - 1 && x < TUNNEL.x1 + 1) {
    if (z > TUNNEL.z0 + 3.2) return 0
    if (z > TUNNEL.z0 - 2) h = Math.min(h, 7.2)
  }
  return Math.max(0, h)
}

// ── 등산로 + 정상 전망대 ──
// 고갯길 동쪽 석축 틈(z 7.6~10.4)으로 들어가 산허리를 남북으로 지그재그 오르는 돌계단 길 → 꼭대기 전망대(팔각정)
// 계단 한 칸: 0.25m 앞으로 갈 때 최대 0.14m 오름 (캐릭터가 걸어 오를 수 있는 높이). 길 자리 땅은 계단 아래로 파내요
export const OBS = { x: 28.5, z: 30, r: 5.5 } // 정상 전망대 (실제 가장 높은 곳)
// 11/30: 마지막 오르막은 두 번째 층계참에서 곧장 전망대로 (전망대 둘레를 지나던 구간이 난간에 막히던 문제)
// 꺾이는 곳마다 짧은 층계참(옆으로 2.5m)을 둬서 위·아래 계단이 겹치지 않아요 (겹치면 위 계단 디딤판이 아래 길을 막아요)
export const TRAIL_PTS = [[10.8, 12], [13.4, 12], [17.5, 46], [20, 46], [22, 14], [24.5, 14], [OBS.x, OBS.z]] // 마지막은 남서쪽에서 곧장 전망대로
const TRAIL_STEP = 0.25
const TRAIL_RISE = 0.14
export const TRAIL = (() => {
  const pts = []
  for (let i = 1; i < TRAIL_PTS.length; i += 1) {
    const [ax, az] = TRAIL_PTS[i - 1]
    const [bx, bz] = TRAIL_PTS[i]
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.ceil(len / TRAIL_STEP)
    const yaw = Math.atan2(bx - ax, bz - az)
    for (let k = i === 1 ? 0 : 1; k <= n; k += 1) pts.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, yaw })
  }
  const raw = pts.map((p) => rawHeight(p.x, p.z))
  const W = 12 // 앞뒤 3m 평균 (울퉁불퉁하지 않게)
  let prev = 0.08
  pts.forEach((p, i) => {
    let sum = 0
    let cnt = 0
    for (let j = Math.max(0, i - W); j <= Math.min(raw.length - 1, i + W); j += 1) {
      sum += raw[j]
      cnt += 1
    }
    const target = i === 0 ? 0.08 : sum / cnt
    prev = Math.max(prev - TRAIL_RISE, Math.min(prev + TRAIL_RISE, target))
    p.y = Math.max(0.08, prev)
    p.ground = raw[i]
  })
  // [11/30] 전망대 마루 높이 = 계단이 전망대 가장자리에 닿는 높이. 그 안쪽은 평평하게 → 마지막 계단에서 그대로 마루로 걸어 들어가요
  // (전에는 계단이 가운데에서야 마루 높이가 돼서, 가장자리에서 마루가 2~3m 위에 벽처럼 있었어요)
  const i0 = pts.findIndex((p) => Math.hypot(p.x - OBS.x, p.z - OBS.z) < OBS.r + 0.4)
  const top = i0 >= 0 ? pts[i0].y : pts.at(-1).y
  if (i0 >= 0) for (let i = i0; i < pts.length; i += 1) pts[i].y = top
  return { pts, top }
})()
/** 정상 전망대 바닥 높이 (아이템 기준) — 안내판 이동 자리 계산에 써요 */
export const BUGAK_TOP = { x: OBS.x, z: OBS.z, y: TRAIL.top }
// [3. 개발 > 프론트엔드] 정상 정자 (11/29 사진 참고): 육각 한옥 정자 · 붉은 기둥 · 나무 난간 · 기와 지붕
// 마루는 전망대 바닥보다 0.42m 높고, 등산로 쪽 계단 3칸으로 올라가요. 안에 들어가면 1인칭,
// 난간 앞 5곳에서 E → 서서 풍경 보기 (palaceGuide.js가 자리를 등록해요)
const PAV_R = 3.0 // 기둥 반지름
const PAV_FLOOR = 0.42
const PAV_ENTRY = (() => {
  const last = TRAIL_PTS.at(-2)
  return Math.atan2(last[1] - OBS.z, last[0] - OBS.x) // 등산로가 들어오는 방향 (x→z 평면 각)
})()
// 기둥 6개 각도: 들어오는 쪽이 기둥 사이(가운데)가 되게
// 계단 3칸: 기단 면(육각형 변 가운데)에 딱 붙여 난간이 빈 칸으로 바로 올라가요 (k 2 = 가장 높은 칸)
const PAV_STEP_D = (k) => (PAV_R + 0.45) * Math.cos(Math.PI / 6) + 0.18 + (2 - k) * 0.36
const PAV_ANGLES = Array.from({ length: 6 }, (_, i) => PAV_ENTRY + Math.PI / 6 + (i / 6) * Math.PI * 2)
export const BUGAK_PAVILION = {
  x: OBS.x, z: OBS.z, floorY: TRAIL.top + PAV_FLOOR, r: PAV_R,
  // 서서 보는 자리: 들어오는 쪽을 뺀 5칸, 난간 바로 안쪽에서 바깥을 바라봐요 [x, z, yaw]
  views: Array.from({ length: 6 }, (_, i) => PAV_ENTRY + (i / 6) * Math.PI * 2)
    .filter((a) => Math.abs(Math.atan2(Math.sin(a - PAV_ENTRY), Math.cos(a - PAV_ENTRY))) > 0.6)
    .map((a) => [OBS.x + Math.cos(a) * (PAV_R - 0.75), OBS.z + Math.sin(a) * (PAV_R - 0.75), Math.atan2(Math.cos(a), Math.sin(a))]),
}
// 가장 가까운 등산로 칸 (거친 탐색 → 주변 정밀)
function nearestTrail(x, z) {
  const P = TRAIL.pts
  let bi = 0
  let bd = Infinity
  for (let i = 0; i < P.length; i += 6) {
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2
    if (d < bd) {
      bd = d
      bi = i
    }
  }
  for (let i = Math.max(0, bi - 6); i <= Math.min(P.length - 1, bi + 6); i += 1) {
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2
    if (d < bd) {
      bd = d
      bi = i
    }
  }
  return { d: Math.sqrt(bd), y: P[bi].y, i: bi }
}
// 반지름 r 안에 있는 등산로 칸 중 가장 낮은 계단 높이 (없으면 null)
// [11/30] skip ± 칸(같은 오르막의 앞뒤 계단)은 빼요 — 들머리처럼 짧게 가파른 곳에서 아래 계단 높이로 땅을 파
//  계단 모퉁이 밑에 구덩이(땅 0m)가 생기고, 떠 있는 계단 옆면이 벽처럼 막았어요. 나란히 달리는 다른 구간만 봐요
function lowestTrailNear(x, z, r, nearIdx = -1, skip = 0) {
  let low = null
  const r2 = r * r
  for (let i = 0; i < TRAIL.pts.length; i += 1) {
    if (nearIdx >= 0 && Math.abs(i - nearIdx) <= skip) continue
    const p = TRAIL.pts[i]
    const dx = p.x - x
    if (dx > r || dx < -r) continue
    const dz = p.z - z
    if (dz > r || dz < -r || dx * dx + dz * dz > r2) continue
    if (low === null || p.y < low) low = p.y
  }
  return low
}
// 보이는 땅·충돌 땅: 원래 산 + 정상 평평하게 + 등산로 자리 파내기
export function passHeight(x, z) {
  let h = rawHeight(x, z)
  if (h <= 0) return h
  const dO = Math.hypot(x - OBS.x, z - OBS.z)
  // [11/30] 전망대가 산꼭대기가 되게: 둘레 땅은 전망대에서 멀어질수록 낮아져요 (움푹 팬 곳에 있으면 풍경이 안 보여요)
  if (dO < 40) h = Math.min(h, TRAIL.top - 0.06 - Math.max(0, dO - OBS.r - 0.5) * 0.42)
  if (x > 5 && x < 36 && z > 2 && z < 52) {
    const near = nearestTrail(x, z)
    // [11/30] 계단 옆 땅을 계단 높이로 맞춰요 (낮으면 채우고 높으면 깎아요) → 도랑 벽·허공에 뜬 계단이 없어요
    // 땅 격자(1.5m)가 계단보다 솟아 벽처럼 막지 않게, 계단 양옆 2.4m까지는 계단 높이 그대로 (그 밖에서 서서히 원래 땅)
    if (near.d < 6.5) {
      const w = 1 - smooth(2.4, 6.5, near.d)
      h += (near.y - 0.12 - h) * w
    }
    // 계단 2.6m 안에서는 땅이 어느 계단보다도 높지 않게 (가까이 나란히 달리는 다른 구간이 더 높아도 벽이 생기지 않게)
    const low = lowestTrailNear(x, z, 2.6, near.i, 24) // 앞뒤 6m(24칸)는 위의 '계단 높이 맞추기'가 맡아요
    if (low !== null) h = Math.min(h, low - 0.12)
  }
  return Math.max(0, h)
}
// 서쪽 봉우리 안쪽 정도 (0 바깥 ~ 1 꼭대기)
const westRock = (x, z) => Math.max(0, 1 - Math.hypot((x + 22) / 22, (z - 29) / 23))
function passRock(x, z, h) {
  let rock = 0
  for (const [cx, cz, rx, rz, , , r] of PASS_PEAKS) {
    const k = 1 - Math.hypot((x - cx) / rx, (z - cz) / rz)
    if (k > 0) rock = Math.max(rock, r * smooth(0.15, 0.7, k))
  }
  const n = Math.sin(x * 0.37 + z * 0.29) * Math.cos(x * 0.19 - z * 0.33) + Math.sin(x * 0.9 + z * 0.7) * 0.25
  return rock * smooth(0.25, 0.65, n + rock * 0.3) * smooth(10, 22, h)
}
// 산등성이(성곽 줄): x마다 가장 높은 z
const crestCache = new Map()
function crestAt(x) {
  if (crestCache.has(x)) return crestCache.get(x)
  let best = 30
  let bh = -1
  for (let z = 14; z <= 46; z += 1) {
    const h = passHeight(x, z)
    if (h > bh) {
      bh = h
      best = z
    }
  }
  const out = { z: best, h: bh }
  crestCache.set(x, out)
  return out
}

const PASS_STEP = 1.5
function makePassMesh() {
  const X0 = -61
  const X1 = 45
  const nx = Math.round((X1 - X0) / PASS_STEP)
  const nz = Math.round(BUGAK_DEPTH / PASS_STEP)
  const positions = []
  const colors = []
  const indices = []
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const x = X0 + i * PASS_STEP
      const z = Math.min(BUGAK_DEPTH, j * PASS_STEP)
      const h = passHeight(x, z)
      positions.push(x, h + (h > 0 ? 0.02 : -0.08), z)
      // 경사(옆 높이 차) → 가파른 곳일수록 바위가 드러나요
      const slope = Math.hypot(passHeight(x + 1, z) - passHeight(x - 1, z), passHeight(x, z + 1) - passHeight(x, z - 1)) / 2
      const tint = Math.sin(x * 0.29 + z * 0.41) * 0.5 + 0.5
      const c = FOREST[Math.floor(tint * 3.99)].clone()
      c.lerp(new THREE.Color('#2f5631'), smooth(14, 40, h) * 0.35) // 높은 곳 짙은 솔숲
      c.lerp(FOOT, (1 - smooth(1, 6, h)) * 0.6)
      // 가을 (사진): 중턱 숲은 주황·빨강·노랑 단풍 빛, 높은 곳은 겨울 눈이 살짝
      const fall = Math.sin(x * 0.17 + z * 0.23) * 0.5 + 0.5
      c.lerp(AUTUMN[Math.floor(fall * 3.99)], smooth(4, 14, h) * (1 - smooth(26, 34, h)) * 0.55)
      const snowN = Math.sin(x * 0.8 + z * 0.6) * 0.3 + Math.cos(x * 0.31 - z * 0.47) * 0.3
      c.lerp(SNOW, Math.min(1, smooth(27, 38, h + snowN * 6) * 0.85))
      const rock = Math.max(passRock(x, z, h), smooth(1.7, 2.6, slope) * smooth(10, 20, h) * 0.45)
      c.lerp(rock > 0.5 ? GRANITE : new THREE.Color('#b9b2a0'), Math.min(1, rock))
      c.lerp(GRANITE, smooth(0.15, 0.4, westRock(x, z)) * smooth(5, 12, h))
      if (h > 0 && h < 3.6 && Math.max(PASS.x0 - x, x - PASS.x1) < 2.2) c.set('#b8b1a2') // 고갯길 석축 윗선
      colors.push(c.r, c.g, c.b)
      if (i && j) {
        const a = j * (nx + 1) + i
        indices.push(a - nx - 2, a - 1, a - nx - 1, a - nx - 1, a - 1, a)
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), indices: new Uint32Array(indices) }
}
const passMesh = makePassMesh()

// 숙정문·석축 상자 (보이는 모양 = 충돌): [x, y, z, 가로, 높이, 세로]
const EAST_WALL_RESUME = 22 // 동쪽 석축이 다시 시작하는 z (등산로 들머리 · 첫 오르막 옆은 비움)
const PASS_WALLS = (() => {
  const list = []
  const L = BUGAK_DEPTH - 6
  list.push([PASS.x0 - 0.45, 1.75, 3 + L / 2, 0.9, 3.5, L]) // 고갯길 서쪽 석축
  // 동쪽 석축은 등산로 들머리(z 10.6~22)를 비워요
  // [11/30] 예전엔 z 13.4까지만 비워서 첫 오르막 계단 왼쪽(0.2m 옆)을 석축이 따라 올라가 모퉁이에서 몸이 걸렸어요 → 계단이 석축에서 2m 넘게 멀어지는 z 22까지 잘라요
  list.push([PASS.x1 + 0.45, 1.75, (3 + 10.6) / 2, 0.9, 3.5, 10.6 - 3])
  list.push([PASS.x1 + 0.45, 1.75, (EAST_WALL_RESUME + 3 + L) / 2, 0.9, 3.5, 3 + L - EAST_WALL_RESUME])
  for (const [a, b] of [[-46, PASS.x0 - 0.9], [PASS.x1 + 0.9, 44]]) list.push([(a + b) / 2, 1.3, 0.45, b - a, 2.6, 0.9]) // 궁궐 쪽 석축
  // 숙정문 석축 (HjSukjeongmun.jsx): 무지개문 3개만 비우고 기둥 돌 + 문 위 돌, 그 위 문루 바닥까지
  const mid = (PASS.x0 + PASS.x1) / 2
  // 막힌 옆문(blind)은 통째로 돌이에요 → 드나드는 가운데 문만 비워요
  const edges = [-GATE.w / 2, ...GATE.arches.filter((a) => !a.blind).flatMap((a) => [a.x - a.hw, a.x + a.hw]), GATE.w / 2]
  for (const gz of [GATE_Z]) { // 11/30: 문이 두 개 겹쳐 보여 후문은 없앴어요 (숙정문만)
    for (let i = 0; i < edges.length; i += 2) list.push([mid + (edges[i] + edges[i + 1]) / 2, GATE.h / 2, gz, edges[i + 1] - edges[i], GATE.h, GATE.d])
    for (const a of GATE.arches.filter((g) => !g.blind)) {
      const y0 = a.spring + a.hw * 0.8
      list.push([mid + a.x, (y0 + GATE.h) / 2, gz, a.hw * 2, GATE.h - y0, GATE.d])
    }
    list.push([mid, (GATE.h + GATE_TOP) / 2, gz, GATE.w - 0.4, GATE_TOP - GATE.h, GATE.d - 0.4])
  }
  return list
})()

// 전망대 팔각 난간 조각 [가운데 x, z, 길이, 방향] — 등산로가 들어오는 방향의 한 칸은 비워요
const OBS_RAILS = (() => {
  const list = []
  const last = TRAIL_PTS.at(-2)
  const entry = Math.atan2(last[1] - OBS.z, last[0] - OBS.x)
  for (let i = 0; i < 8; i += 1) {
    const a0 = (i / 8) * Math.PI * 2
    const a1 = ((i + 1) / 8) * Math.PI * 2
    const am = (a0 + a1) / 2
    if (Math.abs(Math.atan2(Math.sin(am - entry), Math.cos(am - entry))) < Math.PI / 8) continue
    const x0 = OBS.x + Math.cos(a0) * OBS.r
    const z0 = OBS.z + Math.sin(a0) * OBS.r
    const x1 = OBS.x + Math.cos(a1) * OBS.r
    const z1 = OBS.z + Math.sin(a1) * OBS.r
    list.push([(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0), -Math.atan2(z1 - z0, x1 - x0)])
  }
  return list
})()

// [11/30] 등산로 난간 충돌 벽: 난간 사이로 빠져 비탈 아래로 떨어지지 않게 (보이는 난간과 같은 기둥 자리·높이)
//  기둥(1.5m마다 · 꺾이는 곳마다) 사이를 계단 양옆에 얇은 벽으로 이어요. 계단 가운데 길(폭 약 1.85m)은 그대로
const RAIL_WALLS = (() => {
  const P = TRAIL.pts
  const usable = (q) => Math.hypot(q.x - OBS.x, q.z - OBS.z) >= OBS.r + 0.4
  const right = P.map((q, i) => {
    const a = P[Math.max(0, i - 1)]
    const b = P[Math.min(P.length - 1, i + 1)]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const l = Math.hypot(dx, dz) || 1
    return [dz / l, -dx / l]
  })
  const posts = []
  P.forEach((q, i) => {
    if (!usable(q)) return
    const turn = i > 0 && i < P.length - 1 && Math.abs(P[i + 1].yaw - q.yaw) > 0.02
    const prev = posts[posts.length - 1]
    const edge = i === 0 || !usable(P[i - 1]) || i === P.length - 1 || !usable(P[i + 1])
    if (edge || turn || prev === undefined || i - prev >= 6) posts.push(i)
  })
  const out = []
  for (const side of [-1, 1]) {
    const at = (i) => [P[i].x + right[i][0] * side * 1.0, P[i].y, P[i].z + right[i][1] * side * 1.0]
    posts.forEach((i, n) => {
      const j = posts[n + 1]
      if (j === undefined || j - i > 8) return
      const a = at(i)
      const b = at(j)
      const len = Math.hypot(b[0] - a[0], b[2] - a[2])
      const y0 = Math.min(a[1], b[1]) - 0.3
      const y1 = Math.max(a[1], b[1]) + 1.15
      out.push({ p: [(a[0] + b[0]) / 2, (y0 + y1) / 2, (a[2] + b[2]) / 2], half: [0.08, (y1 - y0) / 2, len / 2 + 0.06], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) })
    })
  }
  return out
})()

export function HjBugaksanCollider({ item }) {
  const trimesh = useMemo(() => [passMesh.positions, passMesh.indices], [])
  return (
    <RigidBody type="fixed" colliders={false} position={[item.position[0], item.elevation ?? 0, item.position[1]]} name="HJ/bugaksan">
      <TrimeshCollider args={trimesh} />
      {PASS_WALLS.map(([x, y, z, w, h, d], i) => (
        <CuboidCollider key={i} args={[w / 2, h / 2, d / 2]} position={[x, y, z]} />
      ))}
      {/* 등산로 돌계단 (윗면 = 계단 높이) */}
      {TRAIL.pts.map((p, i) => {
        const bottom = Math.min(p.ground, p.y) - 0.35
        return <CuboidCollider key={`t${i}`} args={[0.9, (p.y - bottom) / 2, TRAIL_STEP / 2 + 0.02]} position={[p.x, (p.y + bottom) / 2, p.z]} rotation={[0, p.yaw, 0]} />
      })}
      {/* 등산로 난간 (넘어가 떨어지지 않게) */}
      {RAIL_WALLS.map((w, i) => (
        <CuboidCollider key={`rw${i}`} args={w.half} position={w.p} rotation={[0, w.yaw, 0]} />
      ))}
      {/* 전망대 나무 마루 바닥 (땅이 마루보다 낮은 가장자리에서도 서 있게) */}
      <CylinderCollider args={[0.1, OBS.r + 0.2]} position={[OBS.x, TRAIL.top - 0.08, OBS.z]} />
      {/* 정자: 마루 · 계단 3칸 · 기둥 · 난간 (들어오는 칸만 비움) */}
      <CylinderCollider args={[PAV_FLOOR / 2 + 0.05, PAV_R + 0.35]} position={[OBS.x, TRAIL.top + PAV_FLOOR / 2 - 0.05, OBS.z]} />
      {[0, 1, 2].map((k) => {
        const d = PAV_STEP_D(k)
        return <CuboidCollider key={`ps${k}`} args={[1.1, ((k + 1) * 0.14) / 2, 0.19]} position={[OBS.x + Math.cos(PAV_ENTRY) * d, TRAIL.top + ((k + 1) * 0.14) / 2, OBS.z + Math.sin(PAV_ENTRY) * d]} rotation={[0, -PAV_ENTRY + Math.PI / 2, 0]} />
      })}
      {PAV_ANGLES.map((a, i) => (
        <CylinderCollider key={`pp${i}`} args={[1.4, 0.16]} position={[OBS.x + Math.cos(a) * PAV_R, TRAIL.top + PAV_FLOOR + 1.4, OBS.z + Math.sin(a) * PAV_R]} />
      ))}
      {PAV_RAILS.map(([x, z, len, yaw], i) => (
        <CuboidCollider key={`pr${i}`} args={[len / 2, 0.5, 0.06]} position={[x, TRAIL.top + PAV_FLOOR + 0.5, z]} rotation={[0, yaw, 0]} />
      ))}
      {/* 전망대 난간 (등산로가 들어오는 칸만 비움) */}
      {OBS_RAILS.map(([x, z, len, yaw], i) => (
        <CuboidCollider key={`r${i}`} args={[len / 2, 0.6, 0.08]} position={[x, TRAIL.top + 0.6, z]} rotation={[0, yaw, 0]} />
      ))}
    </RigidBody>
  )
}

// 숲 나무 (성능): 잎은 20면체, 줄기는 뚜껑 없는 6각 기둥 — 낮은 다각형 모양은 같고 삼각형은 1/4
const LOW_LEAF = new THREE.IcosahedronGeometry(1, 0)
const LOW_TRUNK = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)
const LOW_CONE = new THREE.ConeGeometry(1, 1, 6, 1, true)
const BARK = mat('#5b4334', { roughness: 0.95 })
const NEEDLE = mat('#ffffff', { roughness: 0.95, flat: true })
const STONE_P = mat('#ffffff', { roughness: 0.9 })
const LANTERN_GLOW = mat('#fff1cf', { emissive: '#ffd590', emissiveIntensity: 0.7 })

const DECK_WOOD = mat('#9a7650', { roughness: 0.9 })
const SCOPE = new THREE.MeshStandardMaterial({ color: '#2f5f8f', roughness: 0.4, metalness: 0.4 })
// ── [11/30] 등산로 밤 조명 ──
// 밤에 오르기 어둡다는 의견 → 4m마다 양쪽을 번갈아 나무 등주(갓 + 따뜻한 등) · 그 아래 계단에 번지는 불빛 ·
// 4칸마다 디딤판 앞 모서리 발밑등. 낮에는 은은하게, 밤(live.stars)이 되면 환하게 켜져요. 모두 인스턴스로 가볍게.
const LAMP_GLASS = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffc46b', emissiveIntensity: 0.3, roughness: 0.4 })
const FOOT_GLOW = new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: '#ffb84d', emissiveIntensity: 0.2, roughness: 0.6 })
const POOL_MAT = new THREE.MeshBasicMaterial({ color: '#ffcf7a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 })
const POOL_GEO = (() => {
  // 가운데 밝고 바깥으로 흐려지는 둥근 불빛 (꼭짓점 색으로 흐리게)
  const g = new THREE.CircleGeometry(1, 28)
  const pos = g.attributes.position
  const col = []
  for (let i = 0; i < pos.count; i += 1) {
    const k = 1 - Math.min(1, Math.hypot(pos.getX(i), pos.getY(i)))
    col.push(k, k, k)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.rotateX(-Math.PI / 2)
  return g
})()
POOL_MAT.vertexColors = true
function TrailLights() {
  const items = useMemo(() => {
    const posts = []
    const glass = []
    const pools = []
    const feet = []
    const P = TRAIL.pts
    const onDeck = (q) => Math.hypot(q.x - OBS.x, q.z - OBS.z) < OBS.r + 0.6
    let side = 1
    P.forEach((q, i) => {
      if (onDeck(q)) return
      const rx = Math.cos(q.yaw)
      const rz = -Math.sin(q.yaw)
      // 발밑등: 4칸마다, 디딤판 앞 모서리 양끝 가까이
      if (i % 4 === 2) {
        for (const sd of [-1, 1]) feet.push({ p: [q.x + rx * sd * 0.7, q.y + 0.03, q.z + rz * sd * 0.7], s: [0.16, 0.035, 0.07], r: [0, q.yaw, 0] })
      }
      if (i % 16 !== 8) return
      side = -side
      const x = q.x + rx * side * 1.3
      const z = q.z + rz * side * 1.3
      const foot = Math.min(q.ground ?? q.y, q.y) - 0.3
      const top = q.y + 1.75
      posts.push({ p: [x, (foot + top) / 2, z], s: [0.1, top - foot, 0.1], c: '#2f2620' }) // 기둥
      posts.push({ p: [x - rx * side * 0.17, top - 0.05, z - rz * side * 0.17], s: [0.05, 0.05, 0.05], r: [0, q.yaw, 0], c: '#2f2620' })
      posts.push({ p: [x - rx * side * 0.17, top + 0.02, z - rz * side * 0.17], s: [0.38, 0.05, 0.08], r: [0, q.yaw + Math.PI / 2, 0], c: '#2f2620' }) // 팔 (계단 쪽으로)
      const lx = x - rx * side * 0.32
      const lz = z - rz * side * 0.32
      posts.push({ p: [lx, top - 0.06, lz], s: [0.3, 0.05, 0.3], r: [0, q.yaw, 0], c: '#3a2e26' }) // 갓
      posts.push({ p: [lx, top - 0.02, lz], s: [0.18, 0.05, 0.18], r: [0, q.yaw, 0], c: '#3a2e26' })
      glass.push({ p: [lx, top - 0.22, lz], s: [0.2, 0.26, 0.2], r: [0, q.yaw, 0] }) // 등
      posts.push({ p: [lx, top - 0.37, lz], s: [0.24, 0.04, 0.24], r: [0, q.yaw, 0], c: '#3a2e26' }) // 등 받침
      pools.push({ p: [q.x + rx * side * 0.45, q.y + 0.05, q.z + rz * side * 0.45], s: [2.0, 1, 2.0] }) // 계단에 번지는 불빛
    })
    return { posts, glass, pools, feet }
  }, [])
  useFrame(() => {
    const n = THREE.MathUtils.clamp(live.stars * 1.6, 0, 1)
    LAMP_GLASS.emissiveIntensity = 0.3 + n * 2.6
    FOOT_GLOW.emissiveIntensity = 0.2 + n * 2.0
    POOL_MAT.opacity = n * 0.55
    POOL_MAT.visible = n > 0.02
  })
  return (
    <group>
      <Instances geometry={GEO.box} material={STONE_P} items={items.posts} />
      <Instances geometry={GEO.box} material={LAMP_GLASS} items={items.glass} />
      <Instances geometry={GEO.box} material={FOOT_GLOW} items={items.feet} />
      <Instances geometry={POOL_GEO} material={POOL_MAT} items={items.pools} />
    </group>
  )
}

function TrailSign({ position, rotation = 0, text }) {
  return (
    <group position={position} rotation-y={rotation}>
      <mesh geometry={GEO.box} position={[0, -0.75, 0]} scale={[0.1, 1.5, 0.1]} material={BARK} />
      <mesh position={[0, 0.05, 0.06]}>
        <planeGeometry args={[2.2, 0.55]} />
        <meshBasicMaterial map={getSignTexture(text, '#5a3e2b', '#f6e7c4', 4)} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}
// 정자 난간 조각 (기둥 사이 6칸 중 들어오는 칸 빼고 5칸) [x, z, 길이, yaw]
const PAV_RAILS = (() => {
  const out = []
  for (let i = 0; i < 6; i += 1) {
    const a0 = PAV_ANGLES[i]
    const a1 = PAV_ANGLES[(i + 1) % 6]
    const am = a0 + Math.PI / 6
    if (Math.abs(Math.atan2(Math.sin(am - PAV_ENTRY), Math.cos(am - PAV_ENTRY))) < 0.3) continue
    const x0 = OBS.x + Math.cos(a0) * PAV_R
    const z0 = OBS.z + Math.sin(a0) * PAV_R
    const x1 = OBS.x + Math.cos(a1) * PAV_R
    const z1 = OBS.z + Math.sin(a1) * PAV_R
    out.push([(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0), -Math.atan2(z1 - z0, x1 - x0)])
  }
  return out
})()
const PAV_RED = mat('#8f2f24', { roughness: 0.7 })
const PAV_TILE = mat('#4a4f56', { roughness: 0.8, flat: true })
const PAV_DAN = mat('#2f6b58', { roughness: 0.7 }) // 단청 (초록 도리)
const PAV_WOOD = mat('#8a6440', { roughness: 0.85 })
const PAV_DARK = mat('#3a3f45')
const HEX = new THREE.CylinderGeometry(1, 1, 1, 6)
const HEX_CONE = new THREE.ConeGeometry(1, 1, 6, 1, true)
const HEX_TUBE = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true) // 속이 빈 육각 도리 (천장이 보이게)
// 천장 반자: 초록 바탕 + 붉은·파란 육각 띠 + 가운데 연꽃 (안에서 올려다보면 보여요)
const PAV_CEIL = (() => {
  if (typeof document === 'undefined') return mat('#3f7a64')
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#3f7a64'
  ctx.fillRect(0, 0, 256, 256)
  const ring = (r, col, w) => {
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.beginPath()
    for (let i = 0; i <= 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      ctx[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * r, 128 + Math.sin(a) * r)
    }
    ctx.stroke()
  }
  ring(118, '#b8322a', 10)
  ring(100, '#2f5f9f', 6)
  ring(70, '#f2d48a', 4)
  ring(46, '#b8322a', 8)
  ctx.fillStyle = '#e8b0b8'
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    ctx.beginPath()
    ctx.ellipse(128 + Math.cos(a) * 18, 128 + Math.sin(a) * 18, 16, 7, a, 0, Math.PI * 2)
    ctx.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.8, side: THREE.DoubleSide })
})()
function Pavilion() {
  const y = TRAIL.top + PAV_FLOOR
  // 육각형 모서리를 기둥 자리에 맞춰요 (원기둥 꼭짓점은 +z에서 시작, 각도는 x→z 평면 기준)
  const rot = Math.PI / 2 - PAV_ANGLES[0]
  const rails = useMemo(() => {
    const list = []
    for (const [x, z, len, yaw] of PAV_RAILS) {
      list.push({ p: [x, y + 0.85, z], s: [len, 0.08, 0.1], r: [0, yaw, 0] })
      list.push({ p: [x, y + 0.2, z], s: [len, 0.06, 0.08], r: [0, yaw, 0] })
      const n = 7
      for (let k = 1; k < n; k += 1) {
        const t = k / n - 0.5
        list.push({ p: [x + Math.cos(-yaw) * len * t, y + 0.52, z + Math.sin(-yaw) * len * t], s: [0.04, 0.62, 0.04] })
      }
    }
    return list
  }, [y])
  const sign = [OBS.x + Math.cos(PAV_ENTRY + 0.55) * (PAV_R + 1.5), TRAIL.top + 1.3, OBS.z + Math.sin(PAV_ENTRY + 0.55) * (PAV_R + 1.5)]
  // [11/30] 정자 안 디테일: 서까래(붉은 살 12개)·안쪽 도리 고리 · 난간 안쪽 나무 의자 · 매달린 등 3개 · 현판
  const inside = useMemo(() => {
    const rafters = []
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2
      const r = (PAV_R + 0.6) / 2
      rafters.push({ p: [OBS.x + Math.cos(a) * r, y + 2.95, OBS.z + Math.sin(a) * r], s: [PAV_R + 0.4, 0.08, 0.1], r: [0, -a, 0] })
    }
    const benches = []
    for (const [x, z, len, yaw] of PAV_RAILS) {
      const nx = OBS.x - x
      const nz = OBS.z - z
      const L = Math.hypot(nx, nz) || 1
      const bx = x + (nx / L) * 0.4
      const bz = z + (nz / L) * 0.4
      benches.push({ p: [bx, y + 0.44, bz], s: [len * 0.78, 0.07, 0.4], r: [0, yaw, 0] })
      for (const t of [-0.32, 0.32]) benches.push({ p: [bx + Math.cos(-yaw) * len * t, y + 0.21, bz + Math.sin(-yaw) * len * t], s: [0.08, 0.42, 0.34], r: [0, yaw, 0] })
    }
    const lanterns = [0, 2, 4].map((k) => {
      const a = PAV_ANGLES[k] + Math.PI / 6
      return [OBS.x + Math.cos(a) * 1.6, OBS.z + Math.sin(a) * 1.6]
    })
    return { rafters, benches, lanterns }
  }, [y])
  const plaque = [OBS.x + Math.cos(PAV_ENTRY) * (PAV_R + 0.2), y + 2.62, OBS.z + Math.sin(PAV_ENTRY) * (PAV_R + 0.2)]
  return (
    <group>
      {/* 돌 기단 + 나무 마루 */}
      <mesh geometry={HEX} material={ashlarMat(6, PAV_FLOOR)} position={[OBS.x, TRAIL.top + PAV_FLOOR / 2 - 0.14, OBS.z]} rotation-y={rot} scale={[PAV_R + 0.45, PAV_FLOOR + 0.2, PAV_R + 0.45]} />
      <mesh geometry={HEX} material={PAV_WOOD} position={[OBS.x, y + 0.01, OBS.z]} rotation-y={rot} scale={[PAV_R + 0.3, 0.06, PAV_R + 0.3]} />
      {/* 들어가는 돌계단 3칸 */}
      {[0, 1, 2].map((k) => {
        const d = PAV_STEP_D(k)
        return <mesh key={k} geometry={GEO.box} material={ashlarMat(2, 0.3)} position={[OBS.x + Math.cos(PAV_ENTRY) * d, TRAIL.top + ((k + 1) * 0.14) / 2, OBS.z + Math.sin(PAV_ENTRY) * d]} rotation-y={-PAV_ENTRY + Math.PI / 2} scale={[2.2, (k + 1) * 0.14, 0.38]} />
      })}
      {/* 붉은 기둥 6개 + 주춧돌 */}
      {PAV_ANGLES.map((a, i) => (
        <group key={i} position={[OBS.x + Math.cos(a) * PAV_R, y, OBS.z + Math.sin(a) * PAV_R]}>
          <mesh geometry={GEO.cyl8} material={PAV_RED} position={[0, 1.4, 0]} scale={[0.15, 2.8, 0.15]} />
          <mesh geometry={GEO.box} material={ashlarMat(1, 0.2)} position={[0, 0.05, 0]} scale={[0.42, 0.14, 0.42]} />
        </group>
      ))}
      <Instances geometry={GEO.box} material={PAV_RED} items={rails} />
      {/* 도리(단청) + 처마 판 + 기와 지붕 두 겹 + 처마 끝 들림 + 절병통 */}
      <mesh geometry={HEX_TUBE} material={PAV_DAN} position={[OBS.x, y + 2.9, OBS.z]} rotation-y={rot} scale={[PAV_R + 0.15, 0.32, PAV_R + 0.15]} />
      <mesh geometry={HEX} material={PAV_RED} position={[OBS.x, y + 3.12, OBS.z]} rotation-y={rot} scale={[PAV_R + 0.9, 0.12, PAV_R + 0.9]} />
      <mesh geometry={HEX_CONE} material={PAV_TILE} position={[OBS.x, y + 3.35, OBS.z]} rotation-y={rot} scale={[PAV_R + 1.55, 0.5, PAV_R + 1.55]} />
      <mesh geometry={HEX_CONE} material={PAV_TILE} position={[OBS.x, y + 3.95, OBS.z]} rotation-y={rot} scale={[PAV_R + 1.35, 1.7, PAV_R + 1.35]} />
      {PAV_ANGLES.map((a, i) => (
        <mesh key={i} geometry={GEO.cone} material={PAV_TILE} position={[OBS.x + Math.cos(a) * (PAV_R + 1.35), y + 3.25, OBS.z + Math.sin(a) * (PAV_R + 1.35)]} rotation={[Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]} scale={[0.14, 0.7, 0.14]} />
      ))}
      <mesh geometry={GEO.cyl8} material={PAV_TILE} position={[OBS.x, y + 4.85, OBS.z]} scale={[0.22, 0.3, 0.22]} />
      <mesh geometry={GEO.sphere} material={PAV_DARK} position={[OBS.x, y + 5.1, OBS.z]} scale={[0.2, 0.26, 0.2]} />
      <mesh geometry={GEO.cone} material={PAV_DARK} position={[OBS.x, y + 5.45, OBS.z]} scale={[0.07, 0.4, 0.07]} />
      <TrailSign position={sign} rotation={-PAV_ENTRY + Math.PI / 2} text="북악정 · 올라가서 E → 서서 풍경 보기" />
      {/* 천장: 초록 반자 + 붉은 서까래 + 가운데 연꽃 장식 */}
      <mesh geometry={HEX} material={PAV_CEIL} position={[OBS.x, y + 3.02, OBS.z]} rotation-y={rot} scale={[PAV_R + 0.12, 0.05, PAV_R + 0.12]} />
      <Instances geometry={GEO.box} material={PAV_RED} items={inside.rafters} />
      <mesh geometry={GEO.cyl8} material={PAV_RED} position={[OBS.x, y + 2.93, OBS.z]} scale={[0.55, 0.1, 0.55]} />
      <mesh geometry={GEO.sphere} material={mat('#e8c060')} position={[OBS.x, y + 2.86, OBS.z]} scale={[0.3, 0.12, 0.3]} />
      {/* 난간 안쪽 나무 의자 */}
      <Instances geometry={GEO.box} material={PAV_WOOD} items={inside.benches} />
      {/* 매달린 청사초롱 3개 (밤엔 은은하게) */}
      {inside.lanterns.map(([lx, lz], i) => (
        <group key={i} position={[lx, y + 2.35, lz]}>
          <mesh geometry={GEO.cyl8} material={PAV_DARK} position={[0, 0.6, 0]} scale={[0.015, 0.7, 0.015]} />
          <mesh geometry={GEO.cyl8} material={LANTERN_GLOW} scale={[0.2, 0.42, 0.2]} />
          <mesh geometry={GEO.cyl8} material={mat('#2f4f9f')} position={[0, 0.17, 0]} scale={[0.21, 0.1, 0.21]} />
          <mesh geometry={GEO.cyl8} material={mat('#c0392b')} position={[0, -0.17, 0]} scale={[0.21, 0.1, 0.21]} />
        </group>
      ))}
      {/* 현판 (들어오는 쪽 도리 위) */}
      <mesh position={plaque} rotation-y={Math.PI / 2 - PAV_ENTRY}>
        <planeGeometry args={[1.5, 0.48]} />
        <meshBasicMaterial map={getSignTexture('北岳亭 · 북악정', '#3a2a20', '#f2d48a', 3)} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}
function ObservationDeck() {
  const y = TRAIL.top
  const rails = useMemo(() => {
    const list = []
    for (const [x, z, len, yaw] of OBS_RAILS) {
      list.push({ p: [x, y + 1.0, z], s: [len, 0.08, 0.08], r: [0, yaw, 0] })
      list.push({ p: [x, y + 0.55, z], s: [len, 0.06, 0.06], r: [0, yaw, 0] })
    }
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2
      list.push({ p: [OBS.x + Math.cos(a) * OBS.r, y + 0.55, OBS.z + Math.sin(a) * OBS.r], s: [0.12, 1.1, 0.12] })
    }
    return list
  }, [y])
  return (
    <>
      <mesh geometry={GEO.cyl8} material={DECK_WOOD} position={[OBS.x, y - 0.05, OBS.z]} scale={[OBS.r + 0.2, 0.14, OBS.r + 0.2]} />
      <Instances geometry={GEO.box} material={DECK_WOOD} items={rails} />
      {/* 동전 망원경 두 대: 남쪽(경복궁)·북쪽(경성거리) */}
      {[[0, -1], [0.4, 1]].map(([dx, dz], i) => (
        <group key={i} position={[OBS.x + dx * OBS.r * 0.7, y, OBS.z + dz * OBS.r * 0.72]} rotation-y={dz < 0 ? Math.PI : 0}>
          <mesh geometry={GEO.cyl8} material={SCOPE} position={[0, 0.55, 0]} scale={[0.07, 1.1, 0.07]} />
          <mesh geometry={GEO.box} material={SCOPE} position={[0, 1.2, 0.1]} rotation-x={-0.2} scale={[0.32, 0.26, 0.5]} />
          <mesh geometry={GEO.cyl8} material={mat('#1d1f22')} position={[0, 1.24, 0.37]} rotation-x={Math.PI / 2 - 0.2} scale={[0.09, 0.06, 0.09]} />
        </group>
      ))}
      <TrailSign position={[OBS.x - OBS.r * 0.55, y + 1.3, OBS.z - OBS.r * 0.55]} rotation={Math.PI * 0.75} text="북악산 정상 전망대 · 해발 342m" />
    </>
  )
}

export function HjBugaksan() {
  const model = useMemo(() => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(passMesh.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(passMesh.colors, 3))
    geometry.setIndex(new THREE.BufferAttribute(passMesh.indices, 1))
    geometry.computeVertexNormals()

    let seed = 1394
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const trunks = []
    const pines = []
    const leafy = []
    const slabs = []
    const stones = []
    const crenels = []
    const lanterns = []
    const snowCaps = []
    const fallen = [] // 단풍잎
    const ginkgo = [] // 은행잎
    // 숲: 소나무(층층 원뿔) 6 : 활엽수(둥근 잎) 4, 바위·고갯길·성곽 줄은 비움
    for (let k = 0; k < 5200 && pines.length + leafy.length < 1500; k += 1) {
      const x = -57 + r() * 96
      const z = 2 + r() * (BUGAK_DEPTH - 4)
      const h = passHeight(x, z)
      if (h < 2.8) continue
      if (passRock(x, z, h) > 0.4) continue
      if (x > 6 && x < 35 && z > 2 && z < 52 && nearestTrail(x, z).d < 2.6) continue // 등산로
      if (Math.hypot(x - OBS.x, z - OBS.z) < OBS.r + 2) continue // 정상 전망대
      if (Math.abs(x - (PASS.x0 + PASS.x1) / 2) < GATE.w / 2 + 1.5 && Math.abs(z - GATE_Z) < GATE.d / 2 + 2) continue // 숙정문 석축 자리
      if (westRock(x, z) > 0.2) continue // 서쪽 봉우리는 바위만
      const crest = crestAt(Math.round(x))
      if (Math.abs(z - crest.z) < 2.2) continue
      const s = 0.7 + r() * 0.9 + (1 - smooth(4, 30, h)) * 0.5
      if (r() < 0.6) {
        trunks.push({ p: [x, h + s * 0.9, z], s: [0.12 * s, 1.8 * s, 0.12 * s] })
        const col = r() > 0.5 ? '#2f5a36' : '#3b6a3e'
        pines.push({ p: [x, h + s * 2.0, z], s: [1.15 * s, 1.5 * s, 1.15 * s], c: col })
        pines.push({ p: [x, h + s * 2.9, z], s: [0.8 * s, 1.2 * s, 0.8 * s], c: col })
        if (h > 26 + r() * 6) snowCaps.push({ p: [x, h + s * 3.25, z], s: [0.55 * s, 0.55 * s, 0.55 * s], c: '#f4f7f8' }) // 겨울: 눈 쌓인 솔잎
      } else {
        trunks.push({ p: [x, h + s * 0.6, z], s: [0.14 * s, 1.2 * s, 0.14 * s] })
        // 가을 단풍: 빨강·주황·노랑 (가끔 초록) — 높은 곳은 잎 진 갈색
        const fallCol = h > 30 ? '#8a6a4a' : r() < 0.18 ? FOREST[Math.floor(r() * 4)].getStyle() : FALL_LEAVES[Math.floor(r() * FALL_LEAVES.length)]
        leafy.push({ p: [x, h + s * 1.7, z], s: [1.3 * s, 1.05 * s, 1.3 * s], c: fallCol })
      }
    }
    // 너럭바위: 바위 많은 비탈에 비스듬히 누운 흰 화강암 판 (사진의 흰 바위 자국)
    for (let k = 0; k < 2600 && slabs.length < 120; k += 1) {
      const x = -52 + r() * 88
      const z = 4 + r() * (BUGAK_DEPTH - 8)
      const h = passHeight(x, z)
      if (h < 8 || passRock(x, z, h) < 0.45) continue
      if (westRock(x, z) > 0.1) continue
      if (Math.max(PASS.x0 - x, x - PASS.x1) < 7) continue // 고갯길 위로 튀어나오지 않게
      if (x > 6 && x < 35 && nearestTrail(x, z).d < 3) continue
      if (Math.hypot(x - OBS.x, z - OBS.z) < OBS.r + 3) continue
      const gx = (passHeight(x + 1, z) - passHeight(x - 1, z)) / 2
      const gz = (passHeight(x, z + 1) - passHeight(x, z - 1)) / 2
      const s = 1.2 + r() * 1.8
      slabs.push({ p: [x, h + 0.1, z], s: [s * 1.6, s * 0.35, s * 1.2], r: [Math.atan(gz) * 0.9, r() * 0.6, -Math.atan(gx) * 0.9], c: r() > 0.4 ? '#ddd7c8' : '#c8c1b1' })
    }
    // [11/30] 서쪽 봉우리 높은 화강암 바위 (북악산 바위처럼 우뚝)
    const tall = []
    for (let k = 0; k < 3000 && tall.length < 70; k += 1) {
      const x = -44 + r() * 44
      const z = 8 + r() * 42
      const w = westRock(x, z)
      if (w < 0.15) continue
      const h = passHeight(x, z)
      if (h < 4) continue
      if (x > TUNNEL.x0 - 3 && x < TUNNEL.x1 + 3 && z > TUNNEL.z0 - 6) continue // 기찻길 터널 입구
      const s = 1.2 + r() * 1.6 + w * 1.5
      tall.push({ p: [x, h + s * 0.9, z], s: [s * (0.8 + r() * 0.5), s * (1.6 + r() * 1.8 + w * 1.5), s * (0.8 + r() * 0.5)], r: [(r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3], c: r() > 0.5 ? '#d8d2c4' : '#c6bfae' })
    }
    // 한양도성 성곽: 산등성이를 따라 (고갯길 양쪽은 숙정문까지 내려와 이어져요)
    const wallPts = []
    for (let x = -50; x <= 38; x += 2) {
      if (x > PASS.x0 - 8 && x < PASS.x1 + 8) continue // 숙정문 석축(가로 22m)이 이어 줘요
      if (x < PASS.x0 - 8) continue // [11/30] 서쪽 봉우리는 바위만 (성곽 없음)
      const c = crestAt(x)
      // 숙정문 가까이에서는 문 높이·자리로 내려와 붙어요
      const near = 1 - smooth(5, 16, Math.min(Math.abs(x - (PASS.x0 - 8)), Math.abs(x - (PASS.x1 + 8))))
      const z = THREE.MathUtils.lerp(c.z, GATE_Z, near)
      const h = Math.max(passHeight(x, z), THREE.MathUtils.lerp(c.h, GATE.h, near))
      // 등산로가 성곽을 넘는 자리(암문)·정상 전망대 자리는 성벽을 비워요
      const gapHere = (x > 4 && x < 37 && nearestTrail(x, z).d < 4.5) || Math.hypot(x - OBS.x, z - OBS.z) < OBS.r + 7 // 정상 둘레 가파른 곳은 성벽이 기둥처럼 솟아 보여서 비워요
      wallPts.push([x, h, z, gapHere])
    }
    for (let i = 1; i < wallPts.length; i += 1) {
      const [x0, h0, z0, g0] = wallPts[i - 1]
      const [x1, h1, z1, g1] = wallPts[i]
      if (x1 - x0 > 3) continue // 고갯길 건너뛰기
      if (Math.abs(z1 - z0) > 3) continue // 산등성이 줄이 크게 튀는 곳 (남북으로 긴 벽이 생겨 길을 막아요)
      if (g0 || g1) continue // 암문 (등산로)·전망대
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.2
      const yaw = -Math.atan2(z1 - z0, x1 - x0)
      const base = Math.min(h0, h1, passHeight(x0, z0), passHeight(x1, z1)) - 0.6 // 땅까지 내려와요 (숙정문 둘레를 낮춰도 떠 보이지 않게)
      const top = Math.max(h0, h1) + 2.0
      stones.push({ p: [(x0 + x1) / 2, (base + top) / 2, (z0 + z1) / 2], s: [len, top - base, 1.3], r: [0, yaw, 0], c: i % 3 ? '#cbc3b2' : '#bdb5a3' })
      // 여장(톱니 모양 성가퀴): 성벽 위 작은 담 + 총구 틈
      crenels.push({ p: [(x0 + x1) / 2, top + 0.35, (z0 + z1) / 2], s: [len * 0.62, 0.7, 0.9], r: [0, yaw, 0], c: '#d6cfbf' })
      crenels.push({ p: [(x0 + x1) / 2, top + 0.76, (z0 + z1) / 2], s: [len * 0.66, 0.12, 1.0], r: [0, yaw, 0], c: '#8f877a' })
    }
    // 고갯길 석등 (양쪽 석축 앞, 6m마다)
    for (let z = 5; z < BUGAK_DEPTH - 4; z += 7) {
      for (const x of [PASS.x0 + 0.7, PASS.x1 - 0.7]) {
        // [11/30] 등산로 들머리(동쪽 석축이 비는 z 10.6~13.4) 앞 석등은 빼요 — 계단 입구를 가로막았어요
        if (x > PASS.x1 - 1 && z > 9.6 && z < 14.4) continue
        lanterns.push({ p: [x, 0.35, z], s: [0.45, 0.7, 0.45], c: '#a9a294' })
        lanterns.push({ p: [x, 0.95, z], s: [0.55, 0.5, 0.55], c: '#c9c2b2' })
        lanterns.push({ p: [x, 1.32, z], s: [0.8, 0.18, 0.8], c: '#8f877a' })
      }
    }
    // 등산로: 돌계단 + 양쪽 낮은 연석 + 2m마다 나무 말뚝
    const steps = []
    const curbs = []
    const posts = []
    TRAIL.pts.forEach((p, i) => {
      const bottom = Math.min(p.ground, p.y) - 0.35
      if (Math.hypot(p.x - OBS.x, p.z - OBS.z) < OBS.r + 0.1) return // 정상 마루 아래는 계단을 그리지 않아요 (마루와 겹쳐 얼룩지지 않게)
      steps.push({ p: [p.x, (p.y + bottom) / 2, p.z], s: [1.8, p.y - bottom, TRAIL_STEP + 0.03], r: [0, p.yaw, 0], c: i % 2 ? '#6e6258' : '#625750' }) // 회갈색 나무 디딤판 (사진)
      const rx = Math.cos(p.yaw)
      const rz = -Math.sin(p.yaw)
      // 전망대 마루 위(정상)에서는 난간·말뚝을 세우지 않아요 (정자 마루를 뚫고 나오지 않게)
      if (Math.hypot(p.x - OBS.x, p.z - OBS.z) < OBS.r + 0.4) return
      for (const side of [-1, 1]) {
        // 낙엽 (계단 옆 비탈)
        if (i % 2 === 0) {
          // 무더기 가운데 (계단 바깥 비탈) → 3~6장을 흩뿌려요
          const cx = p.x + rx * side * (1.2 + r() * 0.9)
          const cz = p.z + rz * side * (1.2 + r() * 0.9)
          const n = 3 + Math.floor(r() * 4)
          for (let k = 0; k < n; k += 1) {
            const a = r() * Math.PI * 2
            const d = r() * 0.35
            const lx = cx + Math.cos(a) * d
            const lz = cz + Math.sin(a) * d
            const y = Math.max(p.y - 0.2, passHeight(lx, lz)) + 0.02 + k * 0.004 // 겹친 잎이 깜빡이지 않게 살짝씩 위로
            const sc = 0.1 + r() * 0.07
            const tilt = [(r() - 0.5) * 0.5, r() * Math.PI * 2, (r() - 0.5) * 0.5]
            const kind = r()
            if (kind < 0.55) fallen.push({ p: [lx, y, lz], s: [sc, sc, sc], r: tilt, c: MAPLE_COLS[Math.floor(r() * MAPLE_COLS.length)] })
            else if (kind < 0.88) ginkgo.push({ p: [lx, y, lz], s: [sc * 0.9, sc * 0.9, sc * 0.9], r: tilt, c: GINKGO_COLS[Math.floor(r() * GINKGO_COLS.length)] })
            else fallen.push({ p: [lx, y, lz], s: [sc * 0.85, sc * 0.85, sc * 0.85], r: tilt, c: DRY_COLS[Math.floor(r() * DRY_COLS.length)] }) // 마른 잎
          }
        }
      }
    })
    // [11/30] 등산로 나무 난간 (자세히): 예전엔 디딤판마다 수평 막대를 놓아 난간이 계단처럼 톱니 모양이었어요.
    //  → 기둥(1.5m마다 · 꺾이는 곳마다) 사이를 비탈을 따라 기울어진 막대로 이어요.
    //    기둥 + 기둥머리 · 둥근 손잡이(위) · 가운데 가로대 · 아래 가로대 · 가는 난간살(0.5m마다)
    const RAIL_W = 1.0 // 계단 가운데에서 난간까지
    const TOP = 0.98
    const MID = 0.55
    const LOW = 0.16
    const WOOD = '#5c4636'
    const DARK = '#3b2f27'
    const usable = (q) => Math.hypot(q.x - OBS.x, q.z - OBS.z) >= OBS.r + 0.4 // 정상 마루 위는 빼요
    const pts = TRAIL.pts
    // 점마다 오른쪽 방향: 앞뒤 점을 이어 구해요 (꺾이는 곳은 두 방향 사이 → 난간이 자연스럽게 꺾여요)
    const right = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)]
      const b = pts[Math.min(pts.length - 1, i + 1)]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const l = Math.hypot(dx, dz) || 1
      return [dz / l, -dx / l]
    })
    // 기둥 자리: 6칸(1.5m)마다 + 방향이 바뀌는 곳 + 끝
    const postIdx = []
    pts.forEach((q, i) => {
      if (!usable(q)) return
      const turn = i > 0 && i < pts.length - 1 && Math.abs(pts[i + 1].yaw - q.yaw) > 0.02
      const prev = postIdx[postIdx.length - 1]
      const edge = i === 0 || !usable(pts[i - 1]) || i === pts.length - 1 || !usable(pts[i + 1])
      if (edge || turn || prev === undefined || i - prev >= 6) postIdx.push(i)
    })
    // 두 점 사이 막대 (상자 길이 방향 = z): 가운데 · 길이 · 기울기(YXZ: 먼저 위아래, 다음 좌우)
    const bar = (a, b, w, h, c) => {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const dz = b[2] - a[2]
      const flat = Math.hypot(dx, dz)
      return { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], s: [w, h, Math.hypot(flat, dy) + 0.02], r: [-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, 'YXZ'], c }
    }
    for (const side of [-1, 1]) {
      const at = (i, up) => {
        const q = pts[i]
        return [q.x + right[i][0] * side * RAIL_W, q.y + up, q.z + right[i][1] * side * RAIL_W]
      }
      postIdx.forEach((i, n) => {
        const q = pts[i]
        const [x, , z] = at(i, 0)
        const foot = Math.min(q.ground ?? q.y, q.y) - 0.3
        const top = q.y + TOP + 0.08
        posts.push({ p: [x, (foot + top) / 2, z], s: [0.12, top - foot, 0.12], c: DARK }) // 기둥
        posts.push({ p: [x, top + 0.03, z], s: [0.17, 0.06, 0.17], c: '#2a221d' }) // 기둥머리
        posts.push({ p: [x, top + 0.08, z], s: [0.09, 0.05, 0.09], c: '#2a221d' })
        const j = postIdx[n + 1]
        if (j === undefined || j - i > 8) return // 다음 기둥이 없거나 (정상 마루로 끊김) 너무 멀면 잇지 않아요
        curbs.push(bar(at(i, TOP + 0.04), at(j, TOP + 0.04), 0.11, 0.06, WOOD)) // 손잡이 윗판
        curbs.push(bar(at(i, TOP - 0.02), at(j, TOP - 0.02), 0.07, 0.07, DARK)) // 손잡이 받침
        curbs.push(bar(at(i, MID), at(j, MID), 0.06, 0.06, DARK)) // 가운데 가로대
        curbs.push(bar(at(i, LOW), at(j, LOW), 0.06, 0.05, DARK)) // 아래 가로대
        // 난간살: 두 칸(0.5m)마다, 아래 가로대 ~ 손잡이
        for (let k = i + 2; k < j; k += 2) {
          const [bx, , bz] = at(k, 0)
          const y0 = pts[k].y + LOW
          const y1 = pts[k].y + TOP - 0.05
          posts.push({ p: [bx, (y0 + y1) / 2, bz], s: [0.035, y1 - y0, 0.035], c: WOOD })
        }
      })
    }
    return { geometry, trunks, pines, leafy, slabs, stones, crenels, lanterns, steps, curbs, posts, snowCaps, fallen, ginkgo, tall }
  }, [])
  useEffect(() => () => model.geometry.dispose(), [model])
  const glows = useMemo(() => model.lanterns.filter((_, i) => i % 3 === 1), [model])
  const passRects = useMemo(() => [[PASS.x0, PASS.x1, 0.9, BUGAK_DEPTH]], [])
  const mid = (PASS.x0 + PASS.x1) / 2
  return (
    <group>
      <mesh geometry={model.geometry}>
        <meshStandardMaterial vertexColors roughness={1} flatShading />
      </mesh>
      <Instances geometry={LOW_TRUNK} material={BARK} items={model.trunks} />
      <Instances geometry={LOW_CONE} material={NEEDLE} items={model.pines} />
      <Instances geometry={LOW_LEAF} material={LEAVES} items={model.snowCaps} />
      <Instances geometry={MAPLE_LEAF} material={LEAF_MAT} items={model.fallen} />
      <Instances geometry={GINKGO_LEAF} material={LEAF_MAT} items={model.ginkgo} />
      <Instances geometry={LOW_LEAF} material={LEAVES} items={model.leafy} />
      <Instances geometry={GEO.rock} material={ROCK} items={model.slabs} />
      <Instances geometry={GEO.rock} material={ROCK} items={model.tall} />
      <Instances geometry={GEO.box} material={STONE_P} items={model.stones} />
      <Instances geometry={GEO.box} material={STONE_P} items={model.crenels} />
      <Instances geometry={GEO.box} material={STONE_P} items={model.lanterns} />
      {/* 석등 불빛 */}
      {glows.map((l, i) => (
        <mesh key={i} geometry={GEO.box} material={LANTERN_GLOW} position={[l.p[0], l.p[1], l.p[2]]} scale={[0.3, 0.3, 0.58]} />
      ))}
      <TrailLights />
      {/* 고갯길 돌길 */}
      <StoneFloor kind="paver" rects={passRects} y={0.07} />
      {/* 석축 (고갯길 양쪽 · 궁궐 쪽 산자락) */}
      {PASS_WALLS.slice(0, 5).map(([x, y, z, w, h, d], i) => (
        <mesh key={i} geometry={GEO.box} material={ashlarMat(Math.max(w, d), h)} position={[x, y, z]} scale={[w, h, d]} />
      ))}
      {/* 숙정문: 흰 화강암 석축 + 무지개문 3개 + 2층 문루 (사진 기반) */}
      <Sukjeongmun position={[mid, 0, GATE_Z]} />
      {/* 등산로: 돌계단 · 연석 · 나무 말뚝 · 들머리 안내판 */}
      <Instances geometry={GEO.box} material={STONE_P} items={model.steps} />
      <Instances geometry={GEO.box} material={STONE_P} items={model.curbs} />
      <Instances geometry={GEO.box} material={STONE_P} items={model.posts} />
      <TrailSign position={[PASS.x1 - 0.4, 1.35, 8.9]} rotation={-Math.PI / 2} text="⛰ 북악산 등산로 → 정상 전망대" />
      {/* 정상 전망대: 팔각 나무 마루 + 난간 + 망원경 + 안내판, 가운데 팔각정 */}
      <ObservationDeck />
      <Pavilion />
    </group>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { create } from 'zustand'
import { GEO, Instances, mat } from '../../game/Map/styles/kit.jsx'
import { getSignTexture } from '../../game/Map/styles/textures.js'
import { BUGAK_TOP } from '../../game/Map/styles/hj/HjBugaksan.jsx'
import { lastPlayerPosition, zoneToWorld } from './hjAreas.js'
import { registerWarpSpot } from './palaceSeating.js'
import { blastGov, govDown, useGov } from './worldEvents.js'
import { useWallet } from './wallet.js'
import { useUiStore } from './uiStore.js'

// [3. 개발 > 프론트엔드] 광복 프로젝트 — 조선총독부 철거 (혜진 영화·드라마 구역)
// 역사: 1926년 경복궁 앞을 가로막고 지어진 조선총독부 청사는 광복 50주년인 1995년 8월 15일 철거가 시작되어
//       1996년에 완전히 없어졌고, 그 자리에서 경복궁 복원이 이어졌어요. 이 프로젝트는 그 철거를 게임으로 함께 해 보는 거예요.
// 하는 법: 경성거리 곳곳의 "독립의 증거" 3개를 E로 모아요 → 총독부 앞 발파 스위치에서 E →
//          모든 사람 화면에서 총독부가 무너지고(10분 동안) 태극기 아래 광복 장면이 보여요. 끝낸 사람은 코인 10개.

// 독립의 증거 3곳 (월드 [x, 몸통 높이, z])
export const EVIDENCE = [
  { id: 'declaration', name: '독립선언서', where: '시계탑 광장 동쪽 벤치', pos: zoneToWorld(9, 82, 1.4), color: '#f4ecd2' },
  { id: 'taegeukgi', name: '태극기', where: '경성역 앞', pos: zoneToWorld(-26.5, 89, 1.4), color: '#ffffff' },
  { id: 'letter', name: '광복군 편지', where: '북악산 정상 전망대', pos: zoneToWorld(BUGAK_TOP.x + 2.2, 17.4 + BUGAK_TOP.z + 1.8, BUGAK_TOP.y + 1.15), color: '#e9d7a6' },
].filter((e) => e.pos)
const SWITCH = zoneToWorld(-7.5, 139, 1.4) // 총독부 앞마당 발파 스위치
const GOV_CENTER = zoneToWorld(0, 153, 0)

// 모은 증거 (이 화면에 저장)
const KEY = 'hj.gov.evidence.v1'
const loadFound = () => {
  try {
    return new Set(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}
export const useEvidence = create((set, get) => ({
  found: loadFound(),
  take(id) {
    const found = new Set(get().found).add(id)
    set({ found })
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify([...found]))
    } catch {
      // 저장 못 해도 이번 접속 동안은 기억해요
    }
  },
  reset() {
    set({ found: new Set() })
    try {
      globalThis.localStorage?.removeItem(KEY)
    } catch {
      // 무시
    }
  },
}))
const toast = (text, tone) => useUiStore.getState().toast?.(text, tone)

// E 자리 등록 (안내 문구는 매 프레임 상황에 맞게 바꿔요)
const spots = []
for (const e of EVIDENCE) {
  const spot = {
    id: `gov_ev_${e.id}`,
    position: e.pos,
    radius: 1.6,
    prompt: `🇰🇷 ${e.name} 줍기`,
    action: () => {
      if (useEvidence.getState().found.has(e.id)) return
      useEvidence.getState().take(e.id)
      const n = useEvidence.getState().found.size
      toast(`🇰🇷 독립의 증거 "${e.name}"을(를) 찾았어요 (${n}/${EVIDENCE.length})${n === EVIDENCE.length ? ' · 총독부 앞 발파 스위치로!' : ''}`, 'success')
    },
  }
  spots.push({ spot, e })
  registerWarpSpot(spot)
}
const switchSpot = {
  id: 'gov_blast_switch',
  position: SWITCH,
  radius: 1.8,
  prompt: '광복 프로젝트 · 발파 스위치',
  action: () => {
    if (govDown()) return toast('이미 철거됐어요 · 10분 뒤 다시 서요', 'info')
    const n = useEvidence.getState().found.size
    if (n < EVIDENCE.length) {
      const left = EVIDENCE.filter((e) => !useEvidence.getState().found.has(e.id)).map((e) => `${e.name}(${e.where})`).join(', ')
      return toast(`독립의 증거 ${n}/${EVIDENCE.length} · 남은 것: ${left}`, 'info')
    }
    blastGov()
    useWallet.getState().earn(10, '광복 프로젝트 완수')
    useEvidence.getState().reset() // 다음에 또 할 수 있게
  },
}
if (SWITCH) registerWarpSpot(switchSpot)

// 태극기 그림 (가로 3 : 세로 2)
let flagTex = null
function taegeukgi() {
  if (flagTex || typeof document === 'undefined') return flagTex
  const c = document.createElement('canvas')
  c.width = 300
  c.height = 200
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 300, 200)
  const cx = 150
  const cy = 100
  const r = 50
  g.save()
  g.translate(cx, cy)
  g.rotate(Math.atan2(2, 3)) // 태극은 깃발 대각선 방향으로 기울어요
  g.fillStyle = '#0047a0'
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#cd2e3a'
  g.beginPath(); g.arc(0, 0, r, Math.PI, 0); g.fill()
  g.beginPath(); g.arc(-r / 2, 0, r / 2, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#0047a0'
  g.beginPath(); g.arc(r / 2, 0, r / 2, 0, Math.PI * 2); g.fill()
  g.restore()
  // 네 귀퉁이 괘 (건·곤·감·리를 단순한 막대로)
  g.fillStyle = '#000000'
  const bars = (x, y, ang, pattern) => {
    g.save()
    g.translate(x, y)
    g.rotate(ang)
    pattern.forEach((broken, i) => {
      const yy = -12 + i * 10
      if (broken) {
        g.fillRect(-16, yy, 14, 6)
        g.fillRect(2, yy, 14, 6)
      } else g.fillRect(-16, yy, 32, 6)
    })
    g.restore()
  }
  const a = Math.atan2(2, 3)
  bars(58, 40, a + Math.PI / 2, [0, 0, 0]) // 건
  bars(242, 160, a + Math.PI / 2, [1, 1, 1]) // 곤
  bars(242, 40, -a + Math.PI / 2, [1, 0, 1]) // 감
  bars(58, 160, -a + Math.PI / 2, [0, 1, 0]) // 리
  flagTex = new THREE.CanvasTexture(c)
  flagTex.colorSpace = THREE.SRGBColorSpace
  return flagTex
}

// 기념 광장 안내 비석 글 (여러 줄)
let plaqueTex = null
function getPlaqueTexture() {
  if (plaqueTex || typeof document === 'undefined') return plaqueTex
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 268
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#3d3b39'
  g.fillRect(0, 0, 512, 268)
  g.strokeStyle = '#c8b27a'
  g.lineWidth = 6
  g.strokeRect(10, 10, 492, 248)
  g.fillStyle = '#f2ead8'
  g.textAlign = 'center'
  g.font = 'bold 40px sans-serif'
  g.fillText('광복 기념 광장', 256, 72)
  g.font = 'bold 30px sans-serif'
  g.fillText('1995~96 철거,', 256, 134)
  g.fillText('경복궁을 되찾았어요', 256, 176)
  g.font = '22px sans-serif'
  g.fillStyle = '#d9cfb6'
  g.fillText('1995년 8월 15일 광복 50주년에 철거 시작', 256, 226)
  plaqueTex = new THREE.CanvasTexture(c)
  plaqueTex.colorSpace = THREE.SRGBColorSpace
  return plaqueTex
}

const GLOW = mat('#fff1c4', { emissive: '#ffd77a', emissiveIntensity: 1.1, transparent: true, opacity: 0.7 })
const FIRE = mat('#ffb347', { emissive: '#ff7a1f', emissiveIntensity: 2.0, transparent: true, opacity: 0.85 })
const DUST = mat('#b9b2a3', { transparent: true, opacity: 0.55, roughness: 1 })

// ── 3D: 독립의 증거(떠서 빛남) · 발파 스위치 · 발파 연출 · 철거 뒤 광복 장면 ──
export function GovProjectScene() {
  const items = useRef([])
  const fx = useRef(null)
  const fire = useRef([])
  const dust = useRef([])
  const after = useRef(null)
  const found = useEvidence((s) => s.found)
  const flag = taegeukgi()
  const plaque = getPlaqueTexture()
  const spireSign = getSignTexture('남은 첨탑 조각 · 1996년 철거', '#3d3b39', '#f2ead8', 6.4)
  const flagRef = useRef(null)
  const switchSign = getSignTexture('🇰🇷 광복 프로젝트 · 독립의 증거 3개를 모아 발파!', '#5a1f1f', '#ffe9a8', 7)
  const debris = useMemo(() => Array.from({ length: 24 }, (_, i) => ({ a: (i / 24) * Math.PI * 2, r: 4 + (i % 5), up: 6 + (i % 7) })), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    // 증거: 위아래로 떠 있고 돌아요 (이미 주운 건 안 보여요)
    items.current.forEach((g, i) => {
      if (!g) return
      g.position.y = Math.sin(t * 2 + i) * 0.12
      g.rotation.y = t * 1.2
    })
    // 발파 스위치 안내 문구에 진행 상황
    switchSpot.prompt = govDown() ? '광복 프로젝트 완료 · 10분 뒤 다시 서요' : `광복 프로젝트 · 발파 스위치 (독립의 증거 ${useEvidence.getState().found.size}/${EVIDENCE.length})`
    // 발파 연출 (처음 6초): 불꽃 → 먼지 구름 → 파편
    const { blastAt } = useGov.getState()
    const dt = blastAt ? (performance.now() - blastAt) / 1000 : 99
    const show = dt < 7
    if (fx.current) fx.current.visible = show
    if (show) {
      fire.current.forEach((m, i) => {
        if (!m) return
        const k = Math.max(0, dt - i * 0.18)
        m.visible = k > 0 && k < 1.6
        m.scale.setScalar(2 + k * 9)
        m.material.opacity = Math.max(0, 0.9 - k * 0.55)
      })
      dust.current.forEach((m, i) => {
        if (!m) return
        const d = debris[i]
        const k = Math.max(0, dt - 0.3)
        m.position.set(Math.cos(d.a) * (d.r + k * 2.4), 2 + k * d.up * 0.6 - k * k * 0.6, Math.sin(d.a) * (d.r + k * 2.4))
        m.scale.setScalar(1.2 + k * 1.6)
      })
    }
    if (after.current) after.current.visible = govDown() && dt > 4
    if (flagRef.current) flagRef.current.rotation.y = Math.sin(t * 1.3) * 0.18 // 바람에 흔들리는 태극기
  })
  if (!GOV_CENTER || !SWITCH) return null
  return (
    <>
      {spots.map(({ e }, i) => (
        <group key={e.id} position={[e.pos[0], e.pos[1] - 0.3, e.pos[2]]} visible={!found.has(e.id)}>
          <group ref={(g) => (items.current[i] = g)}>
            {e.id === 'taegeukgi' ? (
              <mesh rotation-y={Math.PI / 2}>
                <planeGeometry args={[0.75, 0.5]} />
                <meshBasicMaterial map={flag} side={THREE.DoubleSide} />
              </mesh>
            ) : (
              <mesh geometry={GEO.cyl8} rotation-z={Math.PI / 2} scale={[0.09, 0.6, 0.09]}>
                <meshStandardMaterial color={e.color} roughness={0.8} />
              </mesh>
            )}
            <mesh geometry={GEO.sphere} material={GLOW} scale={[0.55, 0.55, 0.55]} />
          </group>
        </group>
      ))}
      {/* 발파 스위치: 나무 상자 + 붉은 손잡이 + 안내판 */}
      <group position={[SWITCH[0], 0, SWITCH[2]]}>
        <mesh geometry={GEO.box} position={[0, 0.45, 0]} scale={[0.9, 0.9, 0.6]} material={mat('#6b4a2e')} />
        <mesh geometry={GEO.box} position={[0, 1.15, 0]} scale={[0.08, 0.6, 0.08]} material={mat('#2b2a29')} />
        <mesh geometry={GEO.box} position={[0, 1.45, 0]} scale={[0.5, 0.1, 0.1]} material={mat('#c9302c')} />
        <mesh position={[0, 2.2, 0]}>
          <planeGeometry args={[3.2, 0.5]} />
          <meshBasicMaterial map={switchSign} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {/* 발파 연출 */}
      <group ref={fx} position={[GOV_CENTER[0], 0, GOV_CENTER[2]]} visible={false}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} ref={(m) => (fire.current[i] = m)} geometry={GEO.sphere} position={[(i - 2) * 4, 2 + (i % 2) * 3, (i % 3) - 1]}>
            <meshStandardMaterial color="#ffb347" emissive="#ff7a1f" emissiveIntensity={2} transparent opacity={0.85} />
          </mesh>
        ))}
        {debris.map((_, i) => (
          <mesh key={i} ref={(m) => (dust.current[i] = m)} geometry={GEO.ico} material={i % 3 ? DUST : FIRE} />
        ))}
      </group>
      {/* [11/30] 철거 뒤: 기념 광장 — 잔디 · 화강암 테두리 길 · 큰 태극기 · 안내 비석 · 남은 첨탑 조각 전시 · 벤치
          (실제로 철거한 첨탑과 부재는 천안 독립기념관 공원에 일부러 낮게 눕혀 전시해 두었어요) */}
      <group ref={after} position={[GOV_CENTER[0], 0, GOV_CENTER[2]]} visible={false}>
        <mesh position={[0, 0.07, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[24, 16]} />
          <meshStandardMaterial color="#7fae5a" roughness={1} />
        </mesh>
        <Instances
          geometry={GEO.box}
          material={mat('#ffffff')}
          items={[
            // 화강암 테두리 길 (잔디 둘레)
            { p: [0, 0.05, -9], s: [28, 0.1, 2], c: '#cfc8b8' },
            { p: [0, 0.05, 9], s: [28, 0.1, 2], c: '#cfc8b8' },
            { p: [-13, 0.05, 0], s: [2, 0.1, 16], c: '#cfc8b8' },
            { p: [13, 0.05, 0], s: [2, 0.1, 16], c: '#cfc8b8' },
            // 가운데 길 (앞 → 태극기)
            { p: [0, 0.09, -4], s: [3, 0.06, 8], c: '#d9d2c2' },
            // 태극기 기단 (3단)
            { p: [0, 0.2, 0], s: [4.2, 0.3, 4.2], c: '#bdb6a6' },
            { p: [0, 0.45, 0], s: [3, 0.25, 3], c: '#c9c2b2' },
            { p: [0, 0.65, 0], s: [1.8, 0.2, 1.8], c: '#d4cebf' },
            // 안내 비석 (앞쪽 길가)
            { p: [-2.9, 0.25, -7], s: [2.6, 0.5, 0.8], c: '#5c5a57' },
            { p: [-2.9, 1.2, -7], s: [2.4, 1.4, 0.3], c: '#3d3b39' },
            // 첨탑 조각 전시대 (낮은 화강암 판)
            { p: [7, 0.18, 2], s: [7, 0.36, 5], c: '#bdb6a6' },
            // 부서진 기둥 토막 (눕혀 놓음)
            { p: [5.2, 0.62, 3.4], s: [2.6, 0.55, 0.55], c: '#d8d0bf' },
            { p: [8.6, 0.6, 3.6], s: [1.8, 0.5, 0.5], c: '#cfc6b3' },
            { p: [9.2, 0.55, 0.4], s: [1.2, 0.4, 1.0], c: '#c7bfac' },
            // 벤치 (뒤쪽 양옆)
            { p: [-7, 0.45, 5.5], s: [2.4, 0.1, 0.6], c: '#8a6440' },
            { p: [-7, 0.22, 5.5], s: [2.2, 0.44, 0.4], c: '#9b958a' },
            { p: [-10, 0.45, 2.5], s: [0.6, 0.1, 2.4], c: '#8a6440' },
            { p: [-10, 0.22, 2.5], s: [0.4, 0.44, 2.2], c: '#9b958a' },
          ]}
        />
        {/* 남은 첨탑 꼭대기: 팔각 몸통 + 둥근 지붕(녹슨 구리) — 비스듬히 눕혀 전시 */}
        <group position={[6.6, 0.36, 1.6]} rotation={[0, 0.5, Math.PI / 2 - 0.25]}>
          <mesh geometry={GEO.cyl8} position={[0, 0.9, 0]} scale={[1.1, 1.8, 1.1]} material={mat('#d8d0bf', { roughness: 0.9 })} />
          <mesh geometry={GEO.cyl8} position={[0, 1.85, 0]} scale={[1.25, 0.12, 1.25]} material={mat('#c9c1ae')} />
          <mesh geometry={GEO.sphere} position={[0, 1.9, 0]} scale={[0.95, 0.8, 0.95]} material={mat('#5f8f7a', { roughness: 0.6, metalness: 0.3 })} />
          <mesh geometry={GEO.cyl8} position={[0, 2.85, 0]} scale={[0.12, 0.5, 0.12]} material={mat('#5f8f7a', { metalness: 0.3 })} />
        </group>
        {/* 큰 태극기 */}
        <mesh geometry={GEO.cyl8} position={[0, 6.4, 0]} scale={[0.1, 11.5, 0.1]} material={mat('#e8e8e8', { metalness: 0.4 })} />
        <mesh geometry={GEO.sphere} position={[0, 12.2, 0]} scale={[0.22, 0.22, 0.22]} material={mat('#d9b44a', { metalness: 0.6 })} />
        <group ref={flagRef} position={[0, 10.9, 0]}>
          <mesh position={[1.35, 0, 0]}>
            <planeGeometry args={[2.7, 1.8]} />
            <meshBasicMaterial map={flag} side={THREE.DoubleSide} />
          </mesh>
        </group>
        {/* 안내 비석 글 (발파 스위치 쪽 = -z 에서 읽어요) */}
        <mesh position={[-2.9, 1.25, -7.17]} rotation-y={Math.PI}>
          <planeGeometry args={[2.3, 1.2]} />
          <meshBasicMaterial map={plaque} />
        </mesh>
        <mesh position={[7, 1.1, -0.6]} rotation-y={Math.PI}>
          <planeGeometry args={[3.2, 0.5]} />
          <meshBasicMaterial map={spireSign} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <GovCinematic />
    </>
  )
}

// 총독부 건물을 발파 때 가라앉히고, 철거된 동안은 숨겨요 (HjGovernmentGeneral이 씀)
export function useGovBuilding(ref) {
  useFrame(() => {
    const g = ref.current
    if (!g) return
    if (!govDown()) {
      g.visible = true
      g.position.y = 0
      g.rotation.z = 0
      return
    }
    const { blastAt } = useGov.getState()
    const t = blastAt ? (performance.now() - blastAt) / 1000 : 99
    if (t < 4.5) {
      g.visible = true
      g.position.y = -t * t * 1.1
      g.rotation.z = Math.sin(t * 3) * 0.01 + t * 0.012
    } else g.visible = false
  })
}

// ── [11/30] 발파 시네마틱: 무너지는 총독부 → 하늘로 올라 북악산을 넘어 → 다시 보이는 경복궁 근정전·광화문 ──
// 가까이 있던 사람(총독부·경복궁 둘레 220m 안)만 보여요. 카메라만 잠깐 빌리고, 끝나면 원래 카메라로 돌아가요.
export const CINE_SECONDS = 17
const CINE_RANGE = 220
const EYE = new THREE.Vector3()
const LOOK = new THREE.Vector3()
function cinePlan() {
  const v = (lx, lz, y) => {
    const w = zoneToWorld(lx, lz, y)
    return w ? new THREE.Vector3(w[0], w[1], w[2]) : null
  }
  const BZ = 17.4 // 북악산 아이템 구역 z
  const peak = BUGAK_TOP.y + 24 // 북악산 정상보다 24m 위로 넘어가요
  const eye = [v(-16, 124, 9), v(-10, 128, 14), v(0, 110, 34), v(BUGAK_TOP.x, BZ + BUGAK_TOP.z + 8, peak), v(0, -40, 34), v(4, -50, 20)]
  const look = [v(0, 153, 6), v(0, 153, 4), v(0, 60, 10), v(0, -40, 6), v(0, -74, 5), v(0, -86, 4)]
  if (eye.some((p) => !p) || look.some((p) => !p)) return null
  return { eye: new THREE.CatmullRomCurve3(eye), look: new THREE.CatmullRomCurve3(look) }
}
function GovCinematic() {
  const camera = useThree((s) => s.camera)
  const plan = useMemo(cinePlan, [])
  const watching = useRef(0) // 이번 발파 연출을 볼지 (1 = 봄, -1 = 멀리 있어 안 봄)
  const seenAt = useRef(0)
  // drei CameraControls가 -1 순서에서 카메라를 옮긴 뒤 그 위에 덮어써요 (양수 순서는 렌더를 가져가서 쓰지 않아요)
  useFrame(() => {
    const { blastAt } = useGov.getState()
    if (!plan || !blastAt) return
    if (seenAt.current !== blastAt) {
      seenAt.current = blastAt
      const p = lastPlayerPosition()
      const palace = zoneToWorld(0, -74, 0)
      const near = p && [GOV_CENTER, palace].some((c) => c && Math.hypot(p.x - c[0], p.z - c[2]) < CINE_RANGE)
      watching.current = near ? 1 : -1
    }
    if (watching.current !== 1) return
    const dt = (performance.now() - blastAt) / 1000
    if (dt > CINE_SECONDS) return
    // 0~4.5초: 무너지는 모습 (천천히 다가가요) · 4.5초~: 위로 올라 북악산을 넘어 경복궁으로
    const u = dt < 4.5 ? (dt / 4.5) * 0.2 : 0.2 + 0.8 * THREE.MathUtils.smootherstep(dt, 4.5, CINE_SECONDS - 1)
    plan.eye.getPointAt(Math.min(1, u), EYE)
    plan.look.getPointAt(Math.min(1, u), LOOK)
    camera.position.copy(EYE)
    camera.lookAt(LOOK)
    camera.updateMatrixWorld()
  }, -0.5)
  return null
}

// 화면 가운데 자막 (발파 직후 17초, 시네마틱 장면에 맞춰 바뀌어요)
const CINE_LINES = [
  [0, '🇰🇷 발파! 조선총독부가 무너져요'],
  [4.5, '1926년, 경복궁 앞을 가로막고 지어진 조선총독부 청사'],
  [8.5, '광복 50주년 1995년 8월 15일 철거가 시작되어, 1996년 완전히 사라졌어요'],
  [12.5, '가려져 있던 근정전과 광화문이 다시 보여요 — 경복궁을 되찾았어요!'],
]
export function GovBanner() {
  const blastAt = useGov((s) => s.blastAt)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!blastAt) return undefined
    const id = setInterval(() => {
      setTick((t) => t + 1)
      if (performance.now() - blastAt > CINE_SECONDS * 1000 + 200) clearInterval(id)
    }, 500)
    return () => clearInterval(id)
  }, [blastAt])
  const dt = blastAt ? (performance.now() - blastAt) / 1000 : 99
  if (dt > CINE_SECONDS) return null
  const line = [...CINE_LINES].reverse().find(([at]) => dt >= at)?.[1] ?? CINE_LINES[0][1]
  return (
    <div className="hj-enter hj-cine" role="status" aria-live="polite">
      <div className="hj-enter__banner ui-interactive">
        <span className="ui-eyebrow">광복 프로젝트</span>
        <h2 key={line}>{line}</h2>
        {dt > 12.5 && <p>10분 동안 이 자리는 광복 기념 광장이 돼요 · 다시 하려면 독립의 증거를 또 모아요</p>}
      </div>
    </div>
  )
}

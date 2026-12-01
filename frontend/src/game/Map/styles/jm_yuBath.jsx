import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { create } from 'zustand'
import { Ball, Box } from './kit.jsx'
import { canvasTexture, getJpSignTexture, KR_FONT } from './jm_landmarks.jsx'
import { findPlayer } from '../../Player/findPlayer.js'
import { useGameStore } from '../../../store/gameStore.js'
import { onJmMessage, sendJm } from '../../multiplayer/realtimeStore.js'
import { useWallet } from '../../../components/movieZone/wallet.js'
import { useUiStore } from '../../../components/movieZone/uiStore.js'

// ── 온천장 「湯灯屋」 누각 콘텐츠 (지민 구역) ──
// (12/01 지민 결정: 2안 판매 창구) 약탕 패 매점을 2층 누각 → 1층 누각 아래칸(홀 쪽 붉은 문 자리)으로 옮김
//   - 붉은 카펫 끝, 문 자리 아래 1.35m는 판매대 벽, 그 위(1.35 ~ 2.95)가 창구. 손님은 홀에 서서 창구 너머로 1 ~ 4
//     (판매대 높이 1.35 > 점프 높이 약 1.27이라 안으로 못 넘어감. 충돌은 jm_anime.json jm_yutoya_pavilion_front_1 / _1u)
//   - 위칸 전망대(계단으로 오르는 방·발코니)는 그대로
//   - 1 ~ 4: 유자·쑥·장미·박하 패 (코인 2개, 혜진 님 지갑 wallet.spend) → 바로 뒤 큰 목욕탕 여섯 탕의 물빛이 그 색으로 천천히 바뀜
//     (jm_yutoya.jsx useWaterMaterial이 이 저장소를 읽음). 3분 지나면 맑은 탕. 다시 사면 3분이 새로 시작
//   - 멀티: 서버(server/src/jm_lifts.js)가 지금 탕·남은 시간을 들고 있다가 모두에게 보냄 (혼자 모드도 같은 시간 규칙)
// (12/01 지민 결정) 2층 누각 매점 자리는 누각을 1층까지만 남기면서 없앰 — 2층 새 콘텐츠는 동쪽 날개 소원 패(jm_yuWish.jsx)

export const HERBS = [
  { name: '맑은 탕', color: '#8ed6cc' },
  { name: '유자탕', color: '#f2cf5b' },
  { name: '쑥탕', color: '#86c26e' },
  { name: '장미탕', color: '#f19ab4' },
  { name: '박하탕', color: '#9fe7f2' },
]
export const HERB_PRICE = 2
export const HERB_MS = 180000
// i: 지금 탕, until: 맑은 탕으로 돌아가는 시각(Date.now 기준 ms, 0 = 맑은 탕), inInn: 내 캐릭터가 여관 안
export const useYuHerb = create(() => ({ i: 0, until: 0, inInn: false }))
const HERB_ID = 'jm_yutoya_herb'
const toast = (text, tone) => useUiStore.getState().toast?.(text, tone)
const setHerb = (i, left) => useYuHerb.setState({ i, until: i ? Date.now() + left : 0 })

let listening = false
function listen() {
  if (listening) return
  listening = true
  onJmMessage((msg) => {
    if ((msg.t !== 'jm.bath.herb' && msg.t !== 'jm.bath.herbState') || msg.id !== HERB_ID || !Number.isInteger(msg.i) || !HERBS[msg.i]) return
    const left = Number.isFinite(msg.left) ? Math.min(HERB_MS, Math.max(0, msg.left)) : HERB_MS
    setHerb(msg.i, left)
    if (msg.t === 'jm.bath.herb' && msg.i > 0 && useYuHerb.getState().inInn) toast(`🛁 다른 손님이 ${HERBS[msg.i].name} 패를 샀어요 · 1층 큰 탕이 바뀌어요`, 'info')
  })
}

const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const canAct = () => {
  const g = useGameStore.getState()
  return !g.openPanel && !g.nearbyPlaceId && !g.inputLocked
}
let audio = null // (11/27 최적화) 누를 때마다 새로 만들지 않고 하나를 같이 씀
function chime(freq) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    const a = audio
    if (a.state === 'suspended') a.resume()
    const t = a.currentTime
    for (const [f, d] of [[freq, 0], [freq * 1.5, 0.12]]) {
      const o = a.createOscillator()
      o.frequency.value = f
      const g = a.createGain()
      g.gain.setValueAtTime(0.0001, t + d)
      g.gain.exponentialRampToValueAtTime(0.15, t + d + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.8)
      o.connect(g).connect(a.destination)
      o.start(t + d)
      o.stop(t + d + 0.9)
    }
  } catch {
    // 소리 없이
  }
}
// 나무 패: 위 색 띠 + 번호 + 세로 글씨 (예: 1 / 유 / 자)
function tagTex(i) {
  const h = HERBS[i]
  return canvasTexture(`jmbath:tag2:${i}`, 96, 256, (c, w, hh) => {
    c.fillStyle = '#c9a26a'
    c.fillRect(0, 0, w, hh)
    c.fillStyle = h.color
    c.fillRect(0, 0, w, 52)
    c.fillStyle = '#3a2214'
    c.textAlign = 'center'
    c.font = `bold 36px ${KR_FONT}`
    c.fillText(String(i), w / 2, 40)
    c.font = `bold 30px ${KR_FONT}`
    const label = h.name.replace('탕', '')
    ;[...label].forEach((ch, k) => c.fillText(ch, w / 2, 110 + k * 42))
  })
}
const mmss = (ms) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const BOX_STYLE = { transform: 'translate(-50%, -100%)', background: 'rgba(32,20,14,0.9)', color: '#fff6e2', padding: '8px 12px', borderRadius: 12, fontFamily: KR_FONT, fontSize: 13, whiteSpace: 'nowrap', textAlign: 'center', border: '1px solid rgba(232,195,90,0.6)' }

const Panel = ({ herb, left, coins, free }) => (
  <div style={BOX_STYLE}>
    <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 4 }}>약탕 패 창구 · 패 하나에 코인 {HERB_PRICE}개 · 뒤 큰 탕 3분</div>
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
      {HERBS.slice(1).map((h, k) => (
        <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 6px', borderRadius: 6, background: herb === k + 1 ? 'rgba(232,195,90,0.25)' : 'transparent' }}>
          <span style={{ background: '#e8c35a', color: '#2b1a12', borderRadius: 4, padding: '0 5px', fontWeight: 700 }}>{k + 1}</span>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: h.color, display: 'inline-block' }} />
          {h.name}
        </span>
      ))}
    </div>
    <div style={{ fontSize: 11, opacity: 0.8, marginTop: 4 }}>
      지금 큰 탕: {HERBS[herb].name}
      {herb > 0 && ` (${mmss(left)} 남음)`} · 내 코인 {free ? '관리자 무료' : `${coins}개`}
    </div>
  </div>
)

// 플레이어 위치를 이 그룹(여관 가운데 기준 로컬) 좌표로
function usePlayerLocal(group, fn) {
  const { scene } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame((st) => {
    const p = findPlayer(scene)
    if (!p || !group.current) return fn(null, st)
    p.getWorldPosition(v)
    group.current.worldToLocal(v)
    fn(v, st)
  })
}

// ── 1층 누각 아래칸: 약탕 패 판매 창구 ──
function HerbStall({ S }) {
  const { y, sill, top } = S
  const cx = (S.x0 + S.x1) / 2
  const w = S.x1 - S.x0
  const f = S.z1 // 홀 쪽 앞면
  const inner = S.z0 + 0.3 // 뒷벽 안쪽 면
  const group = useRef(null)
  const ghost = useRef(null)
  const nearRef = useRef(false)
  const [near, setNear] = useState(false)
  const herb = useYuHerb((s) => s.i)
  const until = useYuHerb((s) => s.until)
  const coins = useWallet((s) => s.coins)
  const [now, setNow] = useState(() => Date.now())
  const tags = useMemo(() => HERBS.map((_, i) => tagTex(i)), [])
  const sel = useRef([])
  const ghostMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9e2ff', emissive: '#8fa6ff', emissiveIntensity: 0.35, transparent: true, opacity: 0.45, depthWrite: false }), [])
  const lampMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f6e2c0', emissive: '#ffcf8a', emissiveIntensity: 0.9 }), [])

  useEffect(() => {
    listen()
    const down = (e) => {
      if (!/^Digit[1-4]$/.test(e.code) || e.repeat || isTyping(e.target) || !nearRef.current || !canAct()) return
      const k = Number(e.code.slice(5))
      const h = HERBS[k]
      if (!useWallet.getState().spend(HERB_PRICE, `${h.name} 패`)) return
      setHerb(k, HERB_MS)
      sendJm({ t: 'jm.bath.herb', id: HERB_ID, i: k })
      chime(520 + k * 90)
      toast(`🛁 큰 목욕탕이 ${h.name}이 됐어요 · 3분 동안`, 'success')
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  // 남은 시간 표시는 창구 앞에 있을 때만 1초마다
  useEffect(() => {
    if (!near) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [near])

  usePlayerLocal(group, (v, { clock }) => {
    const t = clock.elapsedTime
    const st = useYuHerb.getState()
    // 시간이 끝나면 이 화면에서도 맑은 탕으로 (멀티면 서버도 같은 때 알림)
    if (st.until && Date.now() > st.until) setHerb(0, 0)
    sel.current.forEach((m, i) => {
      if (m) m.position.z = i === st.i ? 0.08 + Math.sin(t * 3) * 0.02 : 0
    })
    if (ghost.current) ghost.current.position.y = Math.sin(t * 0.9) * 0.05
    if (!v) return
    const inInn = Math.abs(v.x) < 24 && Math.abs(v.z) < 19 && v.y > -1 && v.y < 14
    if (inInn !== st.inInn) useYuHerb.setState({ inInn })
    const n = v.x > S.x0 - 0.6 && v.x < S.x1 + 0.6 && v.z > f && v.z < f + 2.6 && v.y > y - 0.6 && v.y < y + 2.2
    if (n !== nearRef.current) {
      nearRef.current = n
      setNear(n)
      if (n) setNow(Date.now())
    }
  })

  const gap = 0.45
  const span = 4 * gap
  const tagX = (k) => -span / 2 + gap / 2 + k * gap // 홀(남쪽)에서 보면 +x가 오른쪽 → 1번이 왼쪽
  const rackX = cx - 0.35 // 패 걸이는 왼쪽, 점원은 오른쪽 앞 (가운데서 보면 점원이 4번 패를 안 가림)
  const winH = top - sill
  return (
    <group ref={group}>
      {/* 판매대 벽(아래) + 창구 위 벽 + 판매대 판 (충돌: 판매대 벽 0 ~ 1.35, 위 벽 2.95 ~ 4.2) */}
      <Box p={[cx, y + sill / 2, f - 0.15]} s={[w, sill, 0.3]} c="#7d3d2a" />
      <Box p={[cx, y + sill / 2, f + 0.01]} s={[w - 0.7, sill - 0.4, 0.04]} c="#6a1410" />
      <Box p={[cx, y + sill + 0.03, f - 0.03]} s={[w + 0.1, 0.06, 0.56]} c="#a9543a" />
      <Box p={[cx, y + (top + 3.6) / 2, f - 0.15]} s={[w, 3.6 - top, 0.3]} c="#7d3d2a" />
      {/* 창구 금 테 */}
      {[-1, 1].map((s) => <Box key={s} p={[cx + s * (w / 2 - 0.05), y + sill + winH / 2, f + 0.01]} s={[0.1, winH, 0.08]} c="#e8c35a" />)}
      <Box p={[cx, y + top, f + 0.01]} s={[w, 0.1, 0.08]} c="#e8c35a" />
      {/* 판매대 위 견본 패 (1 ~ 4 색) */}
      {HERBS.slice(1).map((h, k) => (
        <Box key={k} p={[cx - 0.2 + tagX(k) * 1.3, y + sill + 0.085, f + 0.08]} s={[0.24, 0.05, 0.24]} c={h.color} />
      ))}
      {/* 창구 위 현판 「薬湯処」 (홀 쪽을 봄) + 창구 안쪽 짧은 노렌 「湯札」 */}
      <mesh position={[cx, y + (top + 3.6) / 2, f + 0.02]}>
        <planeGeometry args={[1.8, 0.5]} />
        <meshStandardMaterial map={getJpSignTexture('薬湯処', '#2b1a12', '#e8c35a', 1.8 / 0.5)} />
      </mesh>
      <mesh position={[cx, y + top - 0.22, f - 0.34]}>
        <planeGeometry args={[w - 0.4, 0.34]} />
        <meshStandardMaterial map={getJpSignTexture('湯札', '#1e3a6e', '#f5f0e6', (w - 0.4) / 0.34)} side={THREE.DoubleSide} />
      </mesh>
      {/* 뒷벽 안쪽 판자: 뒷벽 면(z0 + 0.3)에 전망대 계단 끝면이 딱 겹쳐 깜빡여서 4cm 앞에 덧댐 */}
      <Box p={[cx, y + 1.9, inner + 0.04]} s={[w - 0.02, 3.8, 0.04]} c="#5e2a1f" />
      {/* 안: 점원이 앉는 번대 마루 + 점원 손님 신 (오른쪽) */}
      <Box p={[cx, y + 0.4, (inner + f - 0.3) / 2]} s={[w - 0.02, 0.8, f - 0.3 - inner]} c="#6a4a30" />
      <group position={[cx + 0.95, y + 0.8, f - 0.9]}>
        <group ref={ghost} userData={{ noMerge: true }}>
          <Box p={[0, 0.05, 0]} s={[0.8, 0.1, 0.7]} c="#7d3b44" />
          <Ball p={[0, 0.6, 0]} s={[0.5, 0.6, 0.45]} m={ghostMat} />
          <Ball p={[0, 1.38, 0]} rad={0.3} m={ghostMat} />
        </group>
      </group>
      {/* 뒷벽 패 걸이 (지금 걸린 패가 앞으로 나옴) */}
      <group position={[rackX, y + 0.8, inner + 0.14]}>
        {[-1, 1].map((s) => <Box key={s} p={[s * (span / 2 + 0.3), 1.35, 0]} s={[0.1, 1.5, 0.1]} c="#5a3d2a" />)}
        <Box p={[0, 2.12, 0]} s={[span + 0.9, 0.1, 0.24]} c="#7d3d2a" />
        <Box p={[0, 1.96, 0]} s={[span + 0.6, 0.05, 0.05]} c="#3a2214" />
        {HERBS.slice(1).map((h, k) => (
          <group key={k} position={[tagX(k), 1.4, 0.04]} ref={(el) => (sel.current[k + 1] = el)} userData={{ noMerge: true }}>
            <Box p={[0, 0.48, 0]} s={[0.012, 0.18, 0.012]} c="#2a1a12" />
            <mesh>
              <planeGeometry args={[0.36, 0.95]} />
              <meshStandardMaterial map={tags[k + 1]} side={THREE.DoubleSide} emissive={herb === k + 1 ? h.color : '#000000'} emissiveIntensity={herb === k + 1 ? 0.4 : 0} />
            </mesh>
          </group>
        ))}
      </group>
      {/* 안을 밝히는 종이 초롱 (왼쪽 위) */}
      <Ball p={[S.x0 + 0.4, y + 3.1, f - 1.2]} s={[0.2, 0.28, 0.2]} m={lampMat} />
      {near && (
        <Html position={[cx, y + 3.2, f + 0.6]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <Panel herb={herb} left={Math.max(0, until - Math.max(now, Date.now()))} coins={coins} free={useWallet.getState().free()} />
        </Html>
      )}
    </group>
  )
}

export function JmYuBath({ item }) {
  const B = item.bath
  return (
    <group>
      {B.stall && <HerbStall S={B.stall} />}
    </group>
  )
}

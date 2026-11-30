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

// ── (11/30 지민 결정: 누각 판매점 1안) 2층 누각 「薬湯処」 약탕 패 매점 ──
// 예전(11/27)엔 1층 누각 앞 패 판에서 E로 공짜로 돌려 바꿨음 → 1층 패 판은 없애고, 2층 누각(북쪽 회랑 쪽 금 문틀 안)에서 코인으로 삼
// - 매점 안에 들어가 1 ~ 4: 유자·쑥·장미·박하 패 (코인 2개, 혜진 님 지갑 wallet.spend)
// - 산 순간 1층 큰 목욕탕 여섯 탕의 물빛이 그 색으로 천천히 바뀜 (jm_yutoya.jsx useWaterMaterial이 이 저장소를 읽음)
// - 3분 지나면 맑은 탕으로 돌아감. 다시 사면 3분이 새로 시작
// - 멀티: 서버(server/src/jm_lifts.js)가 지금 탕·남은 시간을 들고 있다가 모두에게 보냄, 늦게 온 사람도 같은 탕·남은 시간,
//   시간이 끝나면 서버가 모두를 맑은 탕으로. 여관 안에 있는 다른 사람에게는 "다른 손님이 ○○ 패를 샀어요" 알림
//   (혼자 모드도 같은 시간 규칙을 이 화면에서 지킴)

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

const Panel = ({ herb, left, coins, free }) => (
  <div style={{ transform: 'translate(-50%, -100%)', background: 'rgba(32,20,14,0.9)', color: '#fff6e2', padding: '8px 12px', borderRadius: 12, fontFamily: KR_FONT, fontSize: 13, whiteSpace: 'nowrap', textAlign: 'center', border: '1px solid rgba(232,195,90,0.6)' }}>
    <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 4 }}>약탕 패 매점 · 패 하나에 코인 {HERB_PRICE}개 · 1층 큰 탕 3분</div>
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
      지금 1층: {HERBS[herb].name}
      {herb > 0 && ` (${mmss(left)} 남음)`} · 내 코인 {free ? '관리자 무료' : `${coins}개`}
    </div>
  </div>
)

export function JmYuBath({ item }) {
  const B = item.bath
  const y = B.y
  const S = B.shop // { x0, x1, z0(문 = 북쪽 회랑 쪽), z1(안쪽 벽) } 여관 가운데 기준 로컬
  const cx = (S.x0 + S.x1) / 2
  const sw = S.x1 - S.x0
  // (11/30) 누각 칸 안은 1층 누각 지붕(초록 박공)이 2층 바닥 위 1.4m까지 솟아 있음 → 옛 목욕탕 번대처럼 지붕 위 높은 마루(1.45m)에
  //   점원을 앉히고, 손님은 북쪽 회랑에 서서 문턱의 높은 판매대 너머로 삼 (안으로는 못 들어감 — 충돌은 생성 스크립트)
  const deckH = S.deckH ?? 1.45
  // 1층 누각 지붕 처마가 누각 뒷면보다 0.2m 회랑 쪽으로 나와 있어서, 앞판(밑판)은 그보다 바깥 + 누각 전체 폭(skirtW)으로 가림
  const frontZ = S.z0 - 0.3
  const skirtW = S.skirtW ?? 7.6
  const ledgeZ = frontZ - 0.25 // 회랑 쪽으로 내민 판매대 선반
  const group = useRef(null)
  const ghost = useRef(null)
  const { scene } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  const nearRef = useRef(false)
  const [near, setNear] = useState(false)
  const herb = useYuHerb((s) => s.i)
  const until = useYuHerb((s) => s.until)
  const coins = useWallet((s) => s.coins)
  const [now, setNow] = useState(() => Date.now())
  const tags = useMemo(() => HERBS.map((_, i) => tagTex(i)), [])
  const sel = useRef([])
  const ghostMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9e2ff', emissive: '#8fa6ff', emissiveIntensity: 0.35, transparent: true, opacity: 0.45, depthWrite: false }), [])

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
      toast(`🛁 1층 큰 목욕탕이 ${h.name}이 됐어요 · 3분 동안`, 'success')
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  // 남은 시간 표시는 매점 앞에 있을 때만 1초마다
  useEffect(() => {
    if (!near) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [near])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const st = useYuHerb.getState()
    // 시간이 끝나면 이 화면에서도 맑은 탕으로 (멀티면 서버도 같은 때 알림)
    if (st.until && Date.now() > st.until) setHerb(0, 0)
    sel.current.forEach((m, i) => {
      if (m) m.position.z = i === st.i ? -0.08 - Math.sin(t * 3) * 0.02 : 0
    })
    if (ghost.current) ghost.current.position.y = Math.sin(t * 0.9) * 0.05
    const p = findPlayer(scene)
    if (!p || !group.current) return
    p.getWorldPosition(v)
    group.current.worldToLocal(v)
    const inInn = Math.abs(v.x) < 24 && Math.abs(v.z) < 19 && v.y > -1 && v.y < 14
    if (inInn !== st.inInn) useYuHerb.setState({ inInn })
    const n = v.x > S.x0 - 0.6 && v.x < S.x1 + 0.6 && v.z > S.z0 - 2.6 && v.z < S.z0 && v.y > y - 0.6 && v.y < y + 2.2
    if (n !== nearRef.current) {
      nearRef.current = n
      setNear(n)
      if (n) setNow(Date.now())
    }
  })

  const rackZ = S.z1 - 0.32
  const rackY = y + 0.6 // 패 가운데 = rackY + 1.95 (높은 마루 위 눈높이)
  const span = 4 * 0.55
  // 회랑(북쪽)에서 남쪽을 보면 +x가 왼쪽 → 1번이 왼쪽에 오게 x를 뒤집어 놓음
  const tagX = (k) => span / 2 - 0.275 - k * 0.55
  return (
    <group ref={group}>
      {/* 높은 마루: 지붕을 덮는 판 + 회랑 쪽 앞판(판매대 몸통) + 내민 선반 */}
      <Box p={[cx, y + deckH, (S.z0 + S.z1) / 2]} s={[sw, 0.1, S.z1 - S.z0 - 0.1]} c="#6a4a30" />
      <Box p={[cx, y + deckH / 2, frontZ]} s={[skirtW, deckH, 0.1]} c="#7a5236" />
      <Box p={[cx, y + deckH + 0.02, frontZ]} s={[skirtW + 0.04, 0.06, 0.14]} c="#5a3a24" />
      {[-1, 0, 1].map((k) => <Box key={k} p={[cx + k * (sw / 2 - 0.12), y + deckH / 2, frontZ - 0.06]} s={[0.12, deckH, 0.04]} c="#5a3a24" />)}
      {[-1, 1].map((k) => <Box key={`s${k}`} p={[cx + k * (skirtW / 2 - 0.06), y + deckH / 2, frontZ - 0.06]} s={[0.12, deckH, 0.04]} c="#5a3a24" />)}
      <Box p={[cx, y + 1.12, ledgeZ]} s={[sw - 0.1, 0.07, 0.42]} c="#a9543a" />
      {HERBS.slice(1).map((h, k) => (
        <Box key={k} p={[cx + 0.9 - k * 0.6, y + 1.18, ledgeZ]} s={[0.22, 0.05, 0.22]} c={h.color} />
      ))}
      {/* 점원 손님 신 (높은 마루 위에 앉음) */}
      <group position={[cx, y + deckH, S.z0 + 1.2]}>
        <group ref={ghost} userData={{ noMerge: true }}>
          <Box p={[0, 0.05, 0]} s={[0.8, 0.1, 0.7]} c="#7d3b44" />
          <Ball p={[0, 0.6, 0]} s={[0.5, 0.6, 0.45]} m={ghostMat} />
          <Ball p={[0, 1.38, 0]} rad={0.3} m={ghostMat} />
        </group>
      </group>
      {/* 안쪽 벽 패 걸이: 나무 틀 + 패 넷 (지금 걸린 패가 앞으로 나옴) */}
      <group position={[cx, rackY, rackZ]}>
        {[-1, 1].map((s) => <Box key={s} p={[s * (span / 2 + 0.4), 1.9, 0]} s={[0.1, 1.5, 0.1]} c="#5a3d2a" />)}
        <Box p={[0, 2.68, 0]} s={[span + 1.1, 0.1, 0.3]} c="#7d3d2a" />
        <Box p={[0, 2.52, 0]} s={[span + 0.8, 0.05, 0.05]} c="#3a2214" />
        {HERBS.slice(1).map((h, k) => (
          <group key={k} position={[tagX(k), 1.95, -0.04]} ref={(el) => (sel.current[k + 1] = el)}>
            <Box p={[0, 0.48, 0]} s={[0.012, 0.18, 0.012]} c="#2a1a12" />
            <mesh rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.36, 0.95]} />
              <meshStandardMaterial map={tags[k + 1]} side={THREE.DoubleSide} emissive={herb === k + 1 ? h.color : '#000000'} emissiveIntensity={herb === k + 1 ? 0.4 : 0} />
            </mesh>
          </group>
        ))}
      </group>
      {/* 문 위 현판 「薬湯処」 + 문 노렌 「湯札」 (북쪽 회랑에서 보이게 바깥을 봄) */}
      <mesh position={[cx, y + 4.05, S.z0 - 0.1]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[2.0, 0.6]} />
        <meshStandardMaterial map={getJpSignTexture('薬湯処', '#2b1a12', '#e8c35a', 2.0 / 0.6)} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[cx, y + 3.28, S.z0 - 0.06]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[sw - 0.3, 0.6]} />
        <meshStandardMaterial map={getJpSignTexture('湯札', '#1e3a6e', '#f5f0e6', (sw - 0.3) / 0.6)} side={THREE.DoubleSide} />
      </mesh>
      {[-1, 1].map((s) => <Box key={s} p={[cx + s * (sw - 0.3) / 6, y + 3.28, S.z0 - 0.07]} s={[0.04, 0.6, 0.02]} c="#3a2214" />)}
      {/* 종이 초롱 */}
      <Ball p={[S.x1 - 0.35, y + deckH + 1.5, S.z0 + 0.5]} s={[0.22, 0.3, 0.22]} c="#f6e2c0" />
      {near && (
        <Html position={[cx, y + 2.3, S.z0 - 0.6]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <Panel herb={herb} left={Math.max(0, until - Math.max(now, Date.now()))} coins={coins} free={useWallet.getState().free()} />
        </Html>
      )}
    </group>
  )
}

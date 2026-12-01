import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { create } from 'zustand'
import { Ball, Box, Cyl } from './kit.jsx'
import { canvasTexture, getJpSignTexture, KR_FONT } from './jm_landmarks.jsx'
import { findPlayer } from '../../Player/findPlayer.js'
import { useGameStore } from '../../../store/gameStore.js'
import { onJmMessage, sendJm, useRealtimeStore } from '../../multiplayer/realtimeStore.js'
import { useUiStore } from '../../../components/movieZone/uiStore.js'

// ── (12/01 지민 결정: 2층 구조 1안) 온천장 2층 동쪽 날개 「願い札所」 소원 패 걸기 ──
// - (12/01 2차 지민 결정: 2안 ㄱ자 두 벽) 동쪽 바깥벽 앞(11칸) + 북쪽 벽 앞(8칸) 나무 패 걸이(絵馬掛け) × 3줄 = 57칸,
//   패 하나 1.3 × 1.1m. 두 판 사이 마루에 접수대 + 점원 손님 신 + 현판
// - 접수대 앞에서 E → 한 줄(16자) 쓰기 → Enter로 걸기 → 패 걸이 다음 칸에 내 글이 적힌 나무 패가 흔들리며 걸림 (8초에 한 번)
// - 멀티: 서버(server/src/jm_lifts.js 'jm.wish.add')가 57칸을 돌아가며 자리를 정해 모두에게 보냄, 늦게 온 사람도 벽 전체를 받음
//   혼자 모드(mock)는 이 화면에서만 자리를 정함. 서버가 다시 켜지면 빈 벽 (DB 저장 없음)
// - 충돌(패 걸이·접수대)은 생성 스크립트(gen-jm-kyoto.mjs)가 item.wish와 같은 값으로 깜

const WISH_ID = 'jm_yutoya_wish'
const ROWS = 3
const SLOTS = 57 // = ROWS × (판마다 cols 합) — 서버 jm_lifts.js WISH_SLOTS와 같아야 함
const TAG_W = 1.3
const TAG_H = 1.1
const rowOff = (r) => 3.55 - r * 1.25 // 패 가운데 높이 3.55 / 2.3 / 1.05
const MAX_LEN = 16
const GAP_MS = 8000
// 처음 벽이 비어 보이지 않게 판 곳곳에 미리 걸어 둔 패 (새 패는 0번 칸부터 차례로 걸려서 그 자리에 오면 덮음)
const SAMPLES = ['온천 또 오고 싶어요', '모두 건강하게', '시험 합격!', '여행 무사히', '좋은 인연 만나기', '맛있는 거 많이', '가족 모두 행복', '발표 대성공', '꿈이 이뤄지길', '다음엔 친구랑', '푹 쉬고 가요', '첫 월급 받기']
const initSlots = () => {
  const s = Array(SLOTS).fill(null)
  SAMPLES.forEach((t, i) => (s[Math.min(SLOTS - 1, 3 + Math.round((i * (SLOTS - 4)) / SAMPLES.length))] = t))
  return s
}
// slots: 칸마다 글(null = 빈 칸), next: 혼자 모드에서 다음에 걸 칸, hung: 마지막으로 걸린 칸 + 시각(흔들기)
export const useYuWish = create(() => ({ slots: initSlots(), next: 0, hung: { slot: -1, at: 0 } }))
const toast = (text, tone) => useUiStore.getState().toast?.(text, tone)
const clean = (t) => t.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, MAX_LEN)

// 서버에 보낸 내 패: 서버가 1.5초 안에 돌려주지 않으면(아직 소원 패를 모르는 옛 서버 등) 이 화면에만 걸어 둠
let pending = null
function hang(slot, text) {
  if (pending && pending.text === text) {
    clearTimeout(pending.timer)
    pending = null
  }
  const slots = useYuWish.getState().slots.slice()
  slots[slot] = text
  useYuWish.setState({ slots, next: (slot + 1) % SLOTS, hung: { slot, at: performance.now() } })
}

let listening = false
function listen() {
  if (listening) return
  listening = true
  onJmMessage((msg) => {
    if (msg.id !== WISH_ID) return
    if (msg.t === 'jm.wish.add' && Number.isInteger(msg.slot) && msg.slot >= 0 && msg.slot < SLOTS && typeof msg.text === 'string') {
      hang(msg.slot, clean(msg.text))
    } else if (msg.t === 'jm.wish.state' && Array.isArray(msg.list)) {
      const slots = initSlots()
      let last = -1
      for (const w of msg.list) {
        if (!Number.isInteger(w?.slot) || w.slot < 0 || w.slot >= SLOTS || typeof w.text !== 'string') continue
        slots[w.slot] = clean(w.text)
        last = Math.max(last, w.slot)
      }
      useYuWish.setState({ slots, next: (last + 1) % SLOTS })
    }
  })
}

const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const canAct = () => {
  const g = useGameStore.getState()
  return !g.openPanel && !g.nearbyPlaceId && !g.inputLocked
}

// 나무 패(絵馬): 오각형 나무판 + 위 붉은 끈 구멍 + 글 두 줄 (8자씩)
function wishTex(text) {
  return canvasTexture(`jmwish4:${text}`, 288, 240, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.beginPath()
    c.moveTo(w / 2, 6)
    c.lineTo(w - 8, 58)
    c.lineTo(w - 8, h - 8)
    c.lineTo(8, h - 8)
    c.lineTo(8, 58)
    c.closePath()
    c.fillStyle = '#d9b27a'
    c.fill()
    c.lineWidth = 9
    c.strokeStyle = '#8a5a34'
    c.stroke()
    c.fillStyle = '#b8322a'
    c.beginPath()
    c.arc(w / 2, 38, 9, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#2b1a12'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    // 한 줄 6자까지 (판 폭 안에 들어가게). 띄어쓰기 자리에서 나누고, 6자 넘는 낱말만 잘라 나눔
    const lines = []
    let cur = ''
    for (const word of text.split(/\s+/).filter(Boolean)) {
      let wd = [...word]
      const next = cur ? `${cur} ${word}` : word
      if ([...next].length <= 6) {
        cur = next
        continue
      }
      if (cur) lines.push(cur)
      while (wd.length > 6) {
        lines.push(wd.slice(0, 6).join(''))
        wd = wd.slice(6)
      }
      cur = wd.join('')
    }
    if (cur) lines.push(cur)
    if (lines.length > 3) lines.splice(3)
    const fs = lines.length > 2 ? 34 : 40
    c.font = `bold ${fs}px ${KR_FONT}`
    const gap = fs + 8
    lines.forEach((ln, k) => c.fillText(ln, w / 2, 152 + (k - (lines.length - 1) / 2) * gap))
  })
}

function WishTag({ text, slot, pos }) {
  const ref = useRef(null)
  const tex = useMemo(() => wishTex(text), [text])
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const { hung } = useYuWish.getState()
    const t = (performance.now() - hung.at) / 1000
    m.rotation.x = hung.slot === slot && t < 3 ? Math.sin(t * 9) * 0.35 * (1 - t / 3) : 0
  })
  return (
    <group position={pos}>
      <Box p={[0, TAG_H / 2 + 0.06, 0]} s={[0.018, 0.12, 0.018]} c="#b8322a" />
      {/* 판 그룹 안에서 +z(보는 사람 쪽)를 봄 */}
      <group ref={ref}>
        <mesh>
          <planeGeometry args={[TAG_W, TAG_H]} />
          <meshStandardMaterial map={tex} transparent alphaTest={0.5} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

const BOX_STYLE = { transform: 'translate(-50%, -100%)', background: 'rgba(32,20,14,0.9)', color: '#fff6e2', padding: '8px 12px', borderRadius: 12, fontFamily: KR_FONT, fontSize: 13, whiteSpace: 'nowrap', textAlign: 'center', border: '1px solid rgba(232,195,90,0.6)' }

function WriteBox({ onDone }) {
  const [text, setText] = useState('')
  const input = useRef(null)
  useEffect(() => {
    useGameStore.setState({ inputLocked: true })
    const t = setTimeout(() => input.current?.focus(), 30)
    return () => {
      clearTimeout(t)
      if (!useGameStore.getState().openPanel) useGameStore.setState({ inputLocked: false })
    }
  }, [])
  const submit = () => onDone(clean(text))
  return (
    <div style={{ ...BOX_STYLE, pointerEvents: 'auto', whiteSpace: 'normal', width: 250 }} onPointerDown={(e) => e.stopPropagation()}>
      <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 6 }}>願い札 · 소원을 한 줄로 적어 주세요 ({MAX_LEN}자까지)</div>
      <input
        ref={input}
        value={text}
        maxLength={MAX_LEN}
        placeholder="여행 무사히 마치기"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') submit()
          if (e.key === 'Escape') onDone('')
        }}
        onKeyUp={(e) => e.stopPropagation()}
        style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 8, border: '1px solid #b8913c', background: '#fff8ea', color: '#2b1a12', fontFamily: KR_FONT, fontSize: 14 }}
      />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 8 }}>
        <button type="button" onClick={submit} style={{ padding: '4px 14px', borderRadius: 999, border: '1px solid #e8c35a', background: '#7d3d2a', color: '#fff6e2', fontFamily: KR_FONT, cursor: 'pointer' }}>걸기 (Enter)</button>
        <button type="button" onClick={() => onDone('')} style={{ padding: '4px 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.4)', background: 'transparent', color: '#fff6e2', fontFamily: KR_FONT, cursor: 'pointer' }}>취소 (Esc)</button>
      </div>
    </div>
  )
}

// 패 걸이 판 하나: 판 가운데에 놓고 +z가 보는 사람 쪽(n)이 되게 돌림. 칸은 a → b 방향(판 안 +x)으로
function Board({ B, y, first, slots }) {
  const [ax, az] = B.a
  const [bx, bz] = B.b
  const len = Math.hypot(bx - ax, bz - az)
  const P = len / B.cols
  const yaw = Math.atan2(B.n[0], B.n[1])
  const gaps = Array.from({ length: B.cols + 1 }, (_, k) => k).filter((k) => k % 2 === 0 || k === B.cols)
  return (
    <group position={[(ax + bx) / 2, y, (az + bz) / 2]} rotation={[0, yaw, 0]}>
      {/* 기둥은 패 사이 틈에만 */}
      {gaps.map((k) => <Box key={k} p={[-len / 2 + k * P, 2.17, 0]} s={[0.14, 4.34, 0.14]} c="#5a3d2a" />)}
      {Array.from({ length: ROWS }, (_, r) => <Box key={r} p={[0, rowOff(r) + 0.66, 0.02]} s={[len, 0.07, 0.07]} c="#7d5236" />)}
      <Box p={[0, 0.2, 0.02]} s={[len, 0.4, 0.08]} c="#6a4a30" />
      {/* 뒤판: 뒤 장지문·연회장 벽과 섞이지 않게 짙은 나무판 */}
      <Box p={[0, 2.32, -0.1]} s={[len, 3.85, 0.04]} c="#3a2418" />
      <Box p={[0, 4.32, 0]} s={[len + 0.3, 0.1, 0.3]} c="#7d3d2a" />
      {Array.from({ length: ROWS * B.cols }, (_, j) => {
        const i = first + j
        const text = slots[i]
        if (!text) return null
        const c = j % B.cols
        const r = Math.floor(j / B.cols)
        return <WishTag key={`${i}:${text}`} text={text} slot={i} pos={[-len / 2 + P * (c + 0.5), rowOff(r), 0.12]} />
      })}
    </group>
  )
}

export function JmYuWish({ item }) {
  const W = item.wish // { y, boards: [{ a: [x, z], b: [x, z], n: [nx, nz], cols }], desk: { x, z } } 여관 가운데 기준 로컬
  const y = W.y
  const boards = W.boards ?? [] // (데이터가 아직 옛 모양이어도 화면 전체가 멈추지 않게)
  const firsts = boards.reduce((acc, B, k) => [...acc, k ? acc[k - 1] + ROWS * boards[k - 1].cols : 0], [])
  const dx = W.desk.x
  const dz = W.desk.z
  const group = useRef(null)
  const ghost = useRef(null)
  const { scene } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  const nearRef = useRef(false)
  const openRef = useRef(false)
  const lastRef = useRef(-Infinity)
  const [near, setNear] = useState(false)
  const [open, setOpen] = useState(false)
  const slots = useYuWish((s) => s.slots)
  const ghostMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9e2ff', emissive: '#8fa6ff', emissiveIntensity: 0.35, transparent: true, opacity: 0.45, depthWrite: false }), [])
  const lampMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f6e2c0', emissive: '#ffcf8a', emissiveIntensity: 0.9 }), [])

  useEffect(() => {
    listen()
    const down = (e) => {
      if (e.code !== 'KeyE' || e.repeat || isTyping(e.target) || !nearRef.current || openRef.current || !canAct()) return
      const wait = GAP_MS - (performance.now() - lastRef.current)
      if (wait > 0) return void toast(`✍️ 붓을 다시 적시는 중이에요 · ${Math.ceil(wait / 1000)}초 뒤에 쓸 수 있어요`, 'info')
      openRef.current = true
      setOpen(true)
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const done = (text) => {
    openRef.current = false
    setOpen(false)
    if (!text) return
    lastRef.current = performance.now()
    if (useRealtimeStore.getState().status === 'online') {
      sendJm({ t: 'jm.wish.add', id: WISH_ID, text })
      clearTimeout(pending?.timer)
      pending = { text, timer: setTimeout(() => pending?.text === text && hang(useYuWish.getState().next, text), 1500) }
    } else hang(useYuWish.getState().next, text)
    toast(`🎋 「${text}」 소원 패를 걸었어요`, 'success')
  }

  useFrame(({ clock }) => {
    if (ghost.current) ghost.current.position.y = Math.sin(clock.elapsedTime * 0.9) * 0.05
    const p = findPlayer(scene)
    if (!p || !group.current) return
    p.getWorldPosition(v)
    group.current.worldToLocal(v)
    const n = v.x > dx - 2.6 && v.x < dx - 0.3 && v.z > dz - 1.7 && v.z < dz + 1.7 && v.y > y - 0.6 && v.y < y + 2.2
    if (n !== nearRef.current) {
      nearRef.current = n
      setNear(n)
      if (!n && openRef.current) done('')
    }
  })

  return (
    <group ref={group}>
      {boards.map((B, k) => <Board key={k} B={B} y={y} first={firsts[k]} slots={slots} />)}
      {/* 접수대: 붉은 나무 상 + 빈 패 더미 + 붓 통 + 종이 초롱 */}
      <group position={[dx, y, dz]}>
        <Box p={[0, 0.47, 0]} s={[0.8, 0.94, 2.2]} c="#7a3a26" />
        <Box p={[0, 0.96, 0]} s={[0.92, 0.05, 2.32]} c="#5a3a24" />
        {[-0.5, -0.3, -0.1].map((z, k) => <Box key={z} p={[-0.1, 1.0 + k * 0.025, z]} s={[0.3, 0.025, 0.24]} c="#d9b27a" />)}
        <Cyl p={[0, 1.07, 0.45]} rad={0.07} h={0.18} c="#2b1a12" />
        {[-0.02, 0.03].map((o) => <Box key={o} p={[o, 1.22, 0.45 + o]} s={[0.015, 0.22, 0.015]} c="#d8c9a8" />)}
        <Ball p={[0.1, 1.85, -0.85]} s={[0.2, 0.28, 0.2]} m={lampMat} />
        <Box p={[0.1, 2.2, -0.85]} s={[0.02, 0.42, 0.02]} c="#2b1a12" />
        <Box p={[0.1, 1.4, -0.85]} s={[0.05, 0.9, 0.05]} c="#5a3d2a" />
        {/* 현판 「願い札所」: 상 뒤 두 기둥에 걸고 서쪽(손님 쪽)을 봄 */}
        {[-1.25, 1.25].map((z) => <Box key={z} p={[0.5, 1.6, z]} s={[0.1, 3.2, 0.1]} c="#5a3d2a" />)}
        <mesh position={[0.44, 2.85, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[2.4, 0.62]} />
          <meshStandardMaterial map={getJpSignTexture('願い札所', '#2b1a12', '#e8c35a', 2.4 / 0.62)} side={THREE.DoubleSide} />
        </mesh>
        {/* 점원 손님 신 (상 뒤 동쪽) */}
        <group position={[0.95, 0, 0]}>
          <group ref={ghost} userData={{ noMerge: true }}>
            <Box p={[0, 0.05, 0]} s={[0.7, 0.1, 0.7]} c="#7d3b44" />
            <Ball p={[0, 0.6, 0]} s={[0.5, 0.6, 0.45]} m={ghostMat} />
            <Ball p={[0, 1.38, 0]} rad={0.3} m={ghostMat} />
          </group>
        </group>
      </group>
      {near && (
        <Html position={[dx - 0.6, y + 2.1, dz]} zIndexRange={[20, 0]} style={{ pointerEvents: open ? 'auto' : 'none' }}>
          {open ? (
            <WriteBox onDone={done} />
          ) : (
            <div style={BOX_STYLE}>
              <div style={{ fontSize: 12, opacity: 0.85 }}>願い札所 · 소원 패 걸기 (무료)</div>
              <div style={{ marginTop: 4 }}>
                <span style={{ background: '#e8c35a', color: '#2b1a12', borderRadius: 4, padding: '0 6px', fontWeight: 700 }}>E</span> 소원 한 줄 쓰고 패 걸이에 걸기
              </div>
            </div>
          )}
        </Html>
      )}
    </group>
  )
}

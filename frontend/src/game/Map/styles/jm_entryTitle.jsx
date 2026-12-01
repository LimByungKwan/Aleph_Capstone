import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { JmIntroCutscene } from './jm_introCutscene.jsx'
import { findPlayer } from '../../Player/findPlayer.js'

// 애니 구역 입장 안내 (11/26 지민 결정: 「터널을 나서는 순간 세로쓰기 제목」) — 담당: 지민
// 터널 안을 걷는 동안 화면 가장자리가 점점 어두워지고, 풀밭 쪽 출구를 나서는 순간 확 밝아지며
// 화면 왼쪽(조작 안내 아래)에 세로 글씨 「ようこそ / 환영합니다」가 한 글자씩 써지고, 그 왼쪽 옆 칸에 검댕이 도장이 "쿵" 찍힌 뒤 「애니메이션 구역」
// (11/26 지민 요청: 한글, 왼쪽 자리 / 11/30 지민 결정: 원작 상징 '이름' 오마주 문구 + 검댕이 도장, 쪽빛 인주. 대사를 그대로 옮기지 않음)
// 바람 소리 + 도장 찍히는 쿵 소리 (Web Audio 합성, 파일 없음).
// 버튼 없음, 걷는 걸 막지 않음. 6초 뒤 사라지고, 다시 지나가도 60초 안에는 또 뜨지 않음.
// 소품 자리 = 터널 뒤(풀밭 쪽) 출구 한가운데. 로컬 +z = 터널 쪽(남), 0보다 작아지면 터널을 나선 것
// item.tunnel = 터널 길이(m), item.halfWidth = 터널 반폭
const SHOW_MS = 6000
const COOLDOWN_MS = 60000
// 세로쓰기는 오른쪽 줄부터 읽음: 첫 줄 = 오른쪽, 둘째 줄 = 왼쪽 (' ' = 반 칸 띄움)
// (12/01 지민 결정) 오마주 문구 대신 그냥 환영 인사로: 「ようこそ / 환영합니다」 — 구역 간판처럼 일본어 + 한국어
const TITLE_LINES = [
  ['よ', 'う', 'こ', 'そ'],
  ['환', '영', '합', '니', '다'],
]

export function JmEntryTitle({ item }) {
  const len = item?.tunnel ?? 18
  const hw = item?.halfWidth ?? 4
  const anchor = useRef(null)
  const player = useRef(null)
  const lookupAt = useRef(0)
  const wasInside = useRef(false)
  const lastShown = useRef(-Infinity)
  const tmp = useRef(new THREE.Vector3())
  const [inside, setInside] = useState(false)
  const [shownAt, setShownAt] = useState(0)
  const scene = useThree((s) => s.scene)
  const root = useRef(null)

  // 화면 위 겹침은 3D 안이 아니라 문서에 직접 붙임 (drei Html은 이 소품 칸에서 붙지 않았음)
  useEffect(() => {
    const el = document.createElement('div')
    el.className = 'jm-et-host'
    document.body.appendChild(el)
    root.current = createRoot(el)
    return () => {
      const r = root.current
      root.current = null
      setTimeout(() => {
        r?.unmount()
        el.remove()
      })
    }
  }, [])
  // 개발 중 확인용: 브라우저 콘솔에서 window.__jmEntryTitle() 로 바로 띄움 (배포 빌드엔 없음)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    window.__jmEntryTitle = () => setShownAt(performance.now())
    return () => {
      delete window.__jmEntryTitle
    }
  }, [])
  useEffect(() => {
    root.current?.render(<Overlay inside={inside} shownAt={shownAt} />)
  }, [inside, shownAt])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (!player.current?.parent && t - lookupAt.current > 1) {
      lookupAt.current = t
      player.current = findPlayer(scene)
    }
    if (!player.current?.parent || !anchor.current) return
    player.current.getWorldPosition(tmp.current)
    anchor.current.worldToLocal(tmp.current)
    const { x, z } = tmp.current
    const inTunnel = Math.abs(x) < hw && z > 0 && z < len
    if (inTunnel !== wasInside.current) {
      // 터널 안 → 출구 밖(z < 0)으로 나설 때만 제목
      if (!inTunnel && z <= 0 && Math.abs(x) < hw + 2) {
        const now = performance.now()
        if (now - lastShown.current > COOLDOWN_MS) {
          lastShown.current = now
          setShownAt(now)
          playEntrySound()
        }
      }
      wasInside.current = inTunnel
      setInside(inTunnel)
    }
  })

  useEffect(() => {
    if (!shownAt) return
    const id = setTimeout(() => setShownAt(0), SHOW_MS)
    return () => clearTimeout(id)
  }, [shownAt])

  return (
    <>
      <group ref={anchor} />
      <JmIntroCutscene anchor={anchor} len={len} hw={hw} />
    </>
  )
}

function Overlay({ inside, shownAt }) {
  return (
    <>
      <style>{CSS}</style>
      <div className="jm-et">
        <div className={`jm-et__dark${inside ? ' is-on' : ''}`} />
        {shownAt ? (
          <div key={shownAt}>
            <div className="jm-et__flash" />
            <div className="jm-et__title" role="status" aria-live="polite" aria-label="네 이름을 기억해 둬. 애니메이션 구역">
              <div className="jm-et__main">
                <Line chars={TITLE_LINES[0]} start={0} />
              </div>
              <div className="jm-et__main">
                <Line chars={TITLE_LINES[1]} start={TITLE_LINES[0].length} />
              </div>
              {/* 도장·구역 이름은 둘째 줄 밑이 아니라 왼쪽 옆 칸에 (11/30: 밑에 쌓으면 세로가 길어져 왼쪽 아래 계정 칸과 겹침) */}
              <div className="jm-et__col">
                <div className="jm-et__seal">
                  <SootSeal />
                  <i className="jm-et__ink" style={{ '--x': '-14px', '--y': '-10px', left: -4, top: 2 }} />
                  <i className="jm-et__ink" style={{ '--x': '16px', '--y': '-8px', right: -4, top: 6 }} />
                  <i className="jm-et__ink" style={{ '--x': '-12px', '--y': '13px', left: -3, bottom: 4 }} />
                  <i className="jm-et__ink" style={{ '--x': '14px', '--y': '14px', right: -3, bottom: 0 }} />
                </div>
                <div className="jm-et__sub">애니메이션 구역</div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </>
  )
}

// 한 줄의 글자들 (글자마다 조금씩 늦게 써짐, ' '는 반 칸 빈자리)
function Line({ chars, start }) {
  return chars.map((ch, i) =>
    ch === ' ' ? (
      <span key={i} className="jm-et__gap" />
    ) : (
      <span key={i} style={{ animationDelay: `${0.35 + (start + i) * 0.2}s` }}>
        {ch}
      </span>
    ),
  )
}

// 검댕이 도장 그림 (직접 그림): 네모 테두리 안에 털 뭉치 + 큰 두 눈, 두 팔로 작은 등불을 듦 (참고 도장은 별사탕 → 우리 마을 등불로 바꿈)
const SEAL_INK = '#1f4fa8' // 쪽빛(울트라마린) 인주
const SOOT_SPIKES = (() => {
  let d = ''
  const f = (n) => n.toFixed(1)
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2
    const r1 = 11
    const r2 = i % 2 ? 16 : 18.5
    d += `M${f(30 + Math.cos(a) * r1)} ${f(24 + Math.sin(a) * r1)}L${f(30 + Math.cos(a) * r2)} ${f(24 + Math.sin(a) * r2)}`
  }
  return d
})()
function SootSeal() {
  const c = SEAL_INK
  return (
    <svg viewBox="0 0 60 60" width="100%" height="100%" aria-hidden="true">
      <rect x="2" y="2" width="56" height="56" rx="3" fill="none" stroke={c} strokeWidth="3" />
      <path d={SOOT_SPIKES} stroke={c} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="30" cy="24" r="12" fill={c} />
      <circle cx="25.5" cy="22.5" r="4.6" fill="#fff8e6" />
      <circle cx="34.5" cy="22.5" r="4.6" fill="#fff8e6" />
      <circle cx="26.3" cy="23.2" r="2.1" fill={c} />
      <circle cx="33.7" cy="23.2" r="2.1" fill={c} />
      {/* 두 팔 → 등불 */}
      <path d="M21 32 Q22 42 26.5 44 M39 32 Q38 42 33.5 44" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M27.5 40.5 h5" stroke={c} strokeWidth="2" strokeLinecap="round" />
      <rect x="25.5" y="41.5" width="9" height="10.5" rx="3.5" fill="#fff8e6" stroke={c} strokeWidth="1.8" />
      <path d="M26.5 46.7 h7" stroke={c} strokeWidth="1.2" />
      <path d="M28 52.5 h4" stroke={c} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

// 바람 소리 + 도장 쿵 소리 (오디오 파일·외부 요청 없음)
// 바람: 흰 소음을 대역 통과 필터로 걸러 3초 동안 밀려왔다 빠지게. 쿵: 3.1초(도장 애니메이션이 닿는 때)에 낮은 사인파가 뚝 떨어지며 + 짧은 탁 소리
const THUMP_AT = 3.1
function playEntrySound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const dur = 3.2
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.8
    bp.frequency.setValueAtTime(320, ctx.currentTime)
    bp.frequency.linearRampToValueAtTime(900, ctx.currentTime + 1.2)
    bp.frequency.linearRampToValueAtTime(420, ctx.currentTime + dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(0.26, ctx.currentTime + 0.9)
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + dur)
    src.connect(bp).connect(gain).connect(ctx.destination)
    src.start()
    src.stop(ctx.currentTime + dur)
    // 쿵: 140Hz → 45Hz로 0.18초 만에 떨어지는 사인파
    const t0 = ctx.currentTime + THUMP_AT
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(140, t0)
    osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.18)
    const og = ctx.createGain()
    og.gain.setValueAtTime(0.0001, t0)
    og.gain.exponentialRampToValueAtTime(0.5, t0 + 0.01)
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3)
    osc.connect(og).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + 0.32)
    // 종이에 닿는 탁 소리 (같은 소음 버퍼를 낮은 통과로 아주 짧게)
    const tap = ctx.createBufferSource()
    tap.buffer = buf
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    const tg = ctx.createGain()
    tg.gain.setValueAtTime(0.0001, t0)
    tg.gain.exponentialRampToValueAtTime(0.35, t0 + 0.005)
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09)
    tap.connect(lp).connect(tg).connect(ctx.destination)
    tap.start(t0)
    tap.stop(t0 + 0.1)
    setTimeout(() => ctx.close(), (THUMP_AT + 0.8) * 1000)
  } catch {
    // 소리를 못 내는 환경이면 조용히 넘어감
  }
}

const CSS = `
.jm-et { position: fixed; inset: 0; z-index: 30; overflow: hidden; pointer-events: none; }
.jm-et__dark { position: absolute; inset: 0; opacity: 0; transition: opacity 1.4s ease;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 38%, rgba(5,4,3,0.82) 100%); }
.jm-et__dark.is-on { opacity: 1; }
.jm-et__flash { position: absolute; inset: 0; background: #fff8e6; opacity: 0; animation: jm-et-flash 1.6s ease-out; }
/* --f = 큰 글씨 크기. 12/01 지민: 낮은 창(높이 600)에서 왼쪽 아래 채팅 최근 글 목록(아래 100px부터 최대 5줄 ≈ 250px)과 겹침
   → 제목 아래 끝이 (창 높이 − 250px) 위에 머물도록 창 높이에 맞춰 글씨를 줄임. 제목 높이 ≈ 5 × --f, 위 시작 202px(조작 안내 아래 끝 196px) */
.jm-et__title { --f: clamp(20px, min(4.2vw, 5.4vh, calc((100vh - 470px) / 5)), 48px);
  position: absolute; left: 4%; top: max(202px, 26%); display: flex; flex-direction: row-reverse; align-items: flex-start; gap: 6px;
  z-index: 1; animation: jm-et-out 0.9s ease-in 5s forwards; }
/* 12/01 지민: 글씨 뒤 크림색 종이 판(11/30)은 뺌. 흰 번짐도 옅게 해서 글씨 자체가 또렷하게 */
.jm-et__main { writing-mode: vertical-rl; font-family: 'Noto Serif KR', 'Nanum Myeongjo', 'Batang', 'AppleMyungjo', 'Yu Mincho', 'Hiragino Mincho ProN', serif; font-weight: 700;
  font-size: var(--f); line-height: 1.05; color: #1f1a14; letter-spacing: 0.08em;
  text-shadow: 0 0 12px rgba(255,248,230,0.4), 0 0 3px rgba(255,248,230,0.55); }
.jm-et__main span { display: inline-block; opacity: 0; clip-path: inset(0 0 100% 0); filter: blur(2px);
  animation: jm-et-brush 0.55s cubic-bezier(.3,.7,.4,1) forwards; }
.jm-et__main .jm-et__gap { display: inline-block; height: 0.45em; animation: none; opacity: 0; }
/* 도장·구역 이름 칸도 --f 비율로 → 이 칸이 큰 글씨 두 줄보다 길어져 제목 전체가 아래로 늘어나지 않게 */
.jm-et__col { display: flex; flex-direction: column; align-items: center; gap: calc(var(--f) * 0.2); padding-top: calc(var(--f) * 0.4); margin-left: 4px; }
.jm-et__sub { writing-mode: vertical-rl; font-family: 'Noto Serif KR', serif; font-size: max(11px, calc(var(--f) * 0.34)); font-weight: 800; letter-spacing: 0.15em; color: #17110b;
  /* 12/01: 출구 앞 구역 지도판 색칸 위에서 작은 글씨가 섞임 → 넓은 흰 번짐 대신 1px 크림 테두리(사방)만 또렷하게 */
  text-shadow: 1px 0 0 rgba(255,248,230,0.85), -1px 0 0 rgba(255,248,230,0.85), 0 1px 0 rgba(255,248,230,0.85), 0 -1px 0 rgba(255,248,230,0.85),
    0 0 5px rgba(255,248,230,0.35); opacity: 0; animation: jm-et-fade 0.8s ease 3.3s forwards; }
.jm-et__seal { position: relative; width: clamp(32px, calc(var(--f) * 1.2), 58px); aspect-ratio: 1; background: rgba(255,248,230,0.72); border-radius: 4px;
  opacity: 0; animation: jm-et-seal 0.32s cubic-bezier(.5,0,.75,0) 2.8s forwards, jm-et-shake 0.25s linear 3.1s; }
.jm-et__ink { position: absolute; width: 5px; height: 5px; border-radius: 50%; background: #1f4fa8; opacity: 0;
  animation: jm-et-ink 0.5s ease-out 3.1s forwards; }
@keyframes jm-et-flash { 0% { opacity: 0.75 } 100% { opacity: 0 } }
@keyframes jm-et-brush { 0% { opacity: 1; clip-path: inset(0 0 100% 0); filter: blur(2px) } 100% { opacity: 1; clip-path: inset(0 0 0 0); filter: blur(0) } }
@keyframes jm-et-fade { to { opacity: 1 } }
@keyframes jm-et-seal { 0% { opacity: 0; transform: scale(2.6) rotate(-14deg) } 85% { opacity: 1; transform: scale(0.92) rotate(-6deg) } 100% { opacity: 1; transform: scale(1) rotate(-6deg) } }
@keyframes jm-et-shake { 25% { translate: 2px 1px } 50% { translate: -2px -1px } 75% { translate: 1px -1px } }
@keyframes jm-et-ink { 0% { opacity: 0.9; transform: translate(0, 0) } 100% { opacity: 0; transform: translate(var(--x), var(--y)) } }
@keyframes jm-et-out { to { opacity: 0; transform: translateY(-8px) } }
@media (prefers-reduced-motion: reduce) {
  .jm-et__main span, .jm-et__sub, .jm-et__seal, .jm-et__ink { animation-duration: 0.01s; animation-delay: 0s !important; }
  .jm-et__flash { display: none; }
}
`

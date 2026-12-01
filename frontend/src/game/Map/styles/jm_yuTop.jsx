import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { Ball, Box, Cyl, GEO, Instances, mat } from './kit.jsx'
import { canvasTexture, getJpSignTexture, KR_FONT } from './jm_landmarks.jsx'
import { InteractiveSeat } from './jm_bench.jsx'
import { NearOnly } from './jm_yutoya.jsx'
import { findPlayer } from '../../Player/findPlayer.js'
import { useGameStore } from '../../../store/gameStore.js'
import { currentUser, useUiStore } from '../../../components/movieZone/uiStore.js'
import { layout } from '../../data/mapData.js'

// ── (11/27 지민 결정: 3층 나안 → 12/01 3안) 온천장 3층 — 엘리베이터 홀 · 입구 아치 · ㄹ자 복도(붉은 문 4) · 주인의 집무실 ──
// (12/01) 모자이크 방을 없애고 그 자리를 폭 4m ㄹ자 복도로. 옛 방 4칸의 문 4개가 복도 안으로 옮겨 오고, 문을 지날 때마다 칸 색이 바뀜(붉은→초록→금빛→보라)
// 자리 값은 생성 스크립트 YU_TOP (여관 가운데 기준 로컬, y = 3층 바닥). 벽·가구 충돌도 생성 스크립트가 만듦
// 참고: 지민이 보낸 영화 장면(무늬 벽지 복도, 일렬로 열린 붉은 문들, 아치 벽난로·붉은 카펫·벨벳 긴 의자, 큰 책상·놋쇠 스탠드)
//   영화 캐릭터는 넣지 않음. 문 문양은 영화 글자 대신 여관 이름 글자 「湯」
// 기능: 1 다가가면 문이 차례로 열림(끼익) · 2 벽난로 E로 켜고 끄기 · 3 숙박부에 내 이름 쓰기 · 6 복도 초상화 눈이 따라옴
//       8 큰 창 커튼 E로 열기(밤바다) · 10 주인 의자에 앉기(jm_bench.jsx InteractiveSeat) · (12/01) 엘리베이터 층 바늘

const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const canAct = () => {
  const g = useGameStore.getState()
  return !g.openPanel && !g.nearbyPlaceId && !g.inputLocked
}

// ── 소리 (파일 없이) ──
let audio = null
const ctx = () => {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
    return audio
  } catch {
    return null
  }
}
function noise(a, len) {
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const n = a.createBufferSource()
  n.buffer = buf
  return n
}
function playCreak(vol = 0.5) {
  const a = ctx()
  if (!a) return
  const t = a.currentTime
  const o = a.createOscillator()
  o.type = 'sawtooth'
  o.frequency.setValueAtTime(180, t)
  o.frequency.linearRampToValueAtTime(260, t + 0.35)
  o.frequency.linearRampToValueAtTime(150, t + 0.8)
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 900
  f.Q.value = 6
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.12 * vol, t + 0.08)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
  o.connect(f).connect(g).connect(a.destination)
  o.start(t)
  o.stop(t + 1)
}
function playChime(freq = 660, vol = 0.4) {
  const a = ctx()
  if (!a) return
  const t = a.currentTime
  const o = a.createOscillator()
  o.type = 'sine'
  o.frequency.value = freq
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.3 * vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7)
  o.connect(g).connect(a.destination)
  o.start(t)
  o.stop(t + 0.8)
}
function playFire() {
  const a = ctx()
  if (!a) return
  const t = a.currentTime
  const n = noise(a, 0.6)
  const f = a.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = 700
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.05)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
  n.connect(f).connect(g).connect(a.destination)
  n.start(t)
}

// ── 그림(캔버스) ──
function damaskTex(key, bg, fg) {
  return canvasTexture(`jmtop:damask:${key}`, 256, 256, (c, w, h) => {
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    c.strokeStyle = fg
    c.lineWidth = 7
    c.lineCap = 'round'
    for (const [ox, oy] of [[0, 0], [w / 2, h / 2], [w, 0], [0, h], [w, h]]) {
      c.save()
      c.translate(ox, oy)
      for (const s of [-1, 1]) {
        c.beginPath()
        c.moveTo(0, -60)
        c.bezierCurveTo(s * 50, -40, s * 50, 10, s * 14, 22)
        c.bezierCurveTo(s * 40, 40, s * 30, 70, 0, 60)
        c.stroke()
        c.beginPath()
        c.arc(s * 26, -18, 9, 0, Math.PI * 2)
        c.stroke()
      }
      c.restore()
    }
  })
}
function carpetTex() {
  return canvasTexture('jmtop:carpet', 512, 512, (c, w, h) => {
    c.fillStyle = '#5a1418'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#c99a3c'
    c.lineWidth = 10
    c.strokeRect(22, 22, w - 44, h - 44)
    c.lineWidth = 4
    c.strokeRect(48, 48, w - 96, h - 96)
    c.fillStyle = '#21305a'
    for (let i = 0; i < 12; i++) {
      const x = 60 + (i * (w - 120)) / 11
      for (const y of [35, h - 35]) {
        c.beginPath()
        c.moveTo(x, y - 9)
        c.lineTo(x + 9, y)
        c.lineTo(x, y + 9)
        c.lineTo(x - 9, y)
        c.fill()
      }
    }
    c.strokeStyle = '#d8a548'
    c.lineWidth = 6
    for (const [cx, cy, r] of [[w / 2, h / 2, 120], [w / 2, h / 2, 70]]) {
      c.beginPath()
      c.ellipse(cx, cy, r * 1.4, r, 0, 0, Math.PI * 2)
      c.stroke()
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      c.beginPath()
      c.moveTo(w / 2 + Math.cos(a) * 100, h / 2 + Math.sin(a) * 70)
      c.quadraticCurveTo(w / 2 + Math.cos(a + 0.3) * 200, h / 2 + Math.sin(a + 0.3) * 150, w / 2 + Math.cos(a) * 220, h / 2 + Math.sin(a) * 170)
      c.stroke()
    }
  })
}
function checkerTex() {
  return canvasTexture('jmtop:checker', 128, 128, (c, w, h) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      c.fillStyle = (x + y) % 2 ? '#ece6da' : '#1d1a18'
      c.fillRect((x * w) / 4, (y * h) / 4, w / 4, h / 4)
    }
  })
}
function doorTex() {
  return canvasTexture('jmtop:door', 128, 320, (c, w, h) => {
    c.fillStyle = '#b8322a'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#efe0bf'
    c.fillRect(14, 16, w - 28, h * 0.48)
    c.fillRect(14, h * 0.62, w - 28, h * 0.12)
    c.fillRect(14, h * 0.8, w - 28, h * 0.14)
    c.strokeStyle = '#c99a3c'
    c.lineWidth = 5
    c.beginPath()
    c.ellipse(w / 2, h * 0.26, 34, 62, 0, 0, Math.PI * 2)
    c.stroke()
    c.fillStyle = '#c99a3c'
    c.font = `bold 44px ${KR_FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('湯', w / 2, h * 0.27)
    c.fillStyle = '#7a2a1e' // (12/01) 아래 빈 칸에 한국어
    c.font = `bold 22px ${KR_FONT}`
    c.fillText('온천', w / 2, h * 0.68)
  })
}
function seaTex() {
  return canvasTexture('jmtop:nightsea', 512, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#0b1430')
    g.addColorStop(0.6, '#1b2c5a')
    g.addColorStop(0.62, '#0d2140')
    g.addColorStop(1, '#06101f')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#fff6d8'
    c.beginPath()
    c.arc(w * 0.72, h * 0.22, 18, 0, Math.PI * 2)
    c.fill()
    for (let i = 0; i < 60; i++) c.fillRect((i * 97) % w, (i * 53) % (h * 0.55), 1.5, 1.5)
    c.fillStyle = 'rgba(255,240,190,0.5)'
    for (let i = 0; i < 26; i++) c.fillRect(w * 0.72 - 20 + Math.sin(i) * 14, h * 0.64 + i * 3.3, 40 - i, 1.2)
    c.fillStyle = '#ffcf7a'
    for (let i = 0; i < 14; i++) c.fillRect(30 + i * 9, h * 0.6, 5, 3) // 멀리 바다 전차 창 불빛
  })
}
function portraitTex(k) {
  return canvasTexture(`jmtop:portrait${k}`, 160, 200, (c, w, h) => {
    c.fillStyle = k ? '#2c3a2a' : '#3a2a2c'
    c.fillRect(0, 0, w, h)
    c.fillStyle = k ? '#6b4a8a' : '#5a3a2a'
    c.beginPath()
    c.ellipse(w / 2, h * 0.92, 62, 50, 0, Math.PI, 0)
    c.fill()
    c.fillStyle = '#e2c49a'
    c.beginPath()
    c.ellipse(w / 2, h * 0.45, 40, 52, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = k ? '#d9d4c8' : '#3b2a20'
    c.beginPath()
    c.ellipse(w / 2, h * 0.24, 42, 22, 0, Math.PI, 0)
    c.fill()
    c.strokeStyle = '#5a3a2a'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(w / 2 - 16, h * 0.62)
    c.quadraticCurveTo(w / 2, h * (k ? 0.66 : 0.6), w / 2 + 16, h * 0.62)
    c.stroke()
    if (!k) {
      c.fillStyle = '#3b2a20'
      c.fillRect(w / 2 - 20, h * 0.55, 40, 6)
    }
  })
}
function ledgerTex(names) {
  const t = canvasTexture(`jmtop:ledger:${names.join('|')}`, 256, 160, (c, w, h) => {
    c.fillStyle = '#f2ead4'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#c9b88e'
    c.fillRect(w / 2 - 2, 0, 4, h)
    c.fillStyle = '#5a2a1a'
    c.font = `bold 16px ${KR_FONT}`
    c.fillText('宿帳 숙박부', 12, 22)
    c.font = `13px ${KR_FONT}`
    names.slice(-8).forEach((n, i) => c.fillText(`${i + 1}. ${n}`, i < 4 ? 12 : w / 2 + 10, 48 + (i % 4) * 26))
  })
  return t
}
function dialTex() {
  return canvasTexture('jmtop:liftdial', 256, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#c9a24a'
    c.beginPath()
    c.arc(w / 2, h - 8, 120, Math.PI, 0)
    c.fill()
    c.fillStyle = '#f6e7c8'
    c.beginPath()
    c.arc(w / 2, h - 8, 104, Math.PI, 0)
    c.fill()
    c.fillStyle = '#2b1a12'
    c.font = `bold 30px ${KR_FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    ;['一', '二', '三'].forEach((t, i) => {
      const a = Math.PI + ((i + 0.5) / 3) * Math.PI
      c.fillText(t, w / 2 + Math.cos(a) * 78, h - 8 + Math.sin(a) * 78)
    })
    // (12/01) 안쪽에 한국어 층 표시
    c.font = `bold 15px ${KR_FONT}`
    ;['1층', '2층', '3층'].forEach((t, i) => {
      const a = Math.PI + ((i + 0.5) / 3) * Math.PI
      c.fillText(t, w / 2 + Math.cos(a) * 50, h - 8 + Math.sin(a) * 50)
    })
  })
}

const Key = ({ k = 'E', label }) => (
  <div style={{ transform: 'translate(-50%, -100%)', display: 'flex', gap: 6, alignItems: 'center', background: 'rgba(32,20,14,0.86)', color: '#fff6e2', padding: '5px 10px', borderRadius: 999, fontFamily: KR_FONT, fontSize: 13, whiteSpace: 'nowrap' }}>
    <span style={{ background: '#e8c35a', color: '#2b1a12', borderRadius: 4, padding: '0 6px', fontWeight: 700 }}>{k}</span>
    {label}
  </div>
)
const Toast = ({ text }) => (
  <div style={{ transform: 'translate(-50%, -100%)', background: 'rgba(32,20,14,0.9)', color: '#ffe9b0', padding: '7px 12px', borderRadius: 10, fontFamily: KR_FONT, fontSize: 13, whiteSpace: 'nowrap', border: '1px solid rgba(232,195,90,0.7)' }}>{text}</div>
)

// (12/01 지민 결정: 3층 3안) 칸 색 — 벽 상자 / 벽지(바탕·무늬) / 가운데 카펫
const WALL_COLOR = { band: '#4a1f1c', part: '#4a1f1c', hall: '#4a1a14', red: '#6e2220', green: '#2f4a2a', gold: '#6e5420', violet: '#3e2f5a' }
const SKIN = { hall: ['#4a1a14', '#8a5a26', 1.2], red: ['#6e1c1a', '#c98a3c', 1.6], green: ['#26402a', '#b8a050', 1.6], gold: ['#6a4c18', '#e2c27a', 1.6], violet: ['#352a52', '#c9a24a', 1.6], office: ['#5a1418', '#9a6a2a', 1.6] }
const RUG = { hall: '#3a1410', red: '#9e3329', green: '#3f6233', gold: '#a8823a', violet: '#56467a' }
const LS_KEY = 'jm_yutoya_ledger'
const readLedger = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '[]')
  } catch {
    return []
  }
}

// 사각형 네 꼭짓점 → 한 덩어리 BufferGeometry (벽지·바닥을 색마다 한 번에 그리려고)
function quadsGeometry(quads) {
  const pos = []
  const uv = []
  const idx = []
  quads.forEach(({ p, t }, k) => {
    p.forEach((v) => pos.push(...v))
    t.forEach((v) => uv.push(...v))
    idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function JmYuTop({ item }) {
  return (
    <NearOnly radius={80}>{/* (11/27 최적화) 안 움직이는 벽·가구는 재질별로 합쳐 그림 — 움직이거나 재질이 바뀌는 것은 userData.noMerge */}
      <TopFloor T={item.top} id={item.id} lift={guestShaftLocal(item)} />
    </NearOnly>
  )
}

// 손님용 엘리베이터 승강로 자리 (여관 가운데 기준 로컬 x·z, 반폭 S, 칸 폭 w) — 승강로 그림은 jm_yutoya.jsx YuGuestShaft, 칸은 jm_guestLift.jsx
function guestShaftLocal(item) {
  const e = layout.props.find((p) => p.style === 'jmElevator' && p.elevator?.kind === 'guest')
  if (!e || !item.position) return null
  return { x: e.position[0] - item.position[0], z: e.position[1] - item.position[1], S: e.elevator.shaft ?? 1.6, w: e.size?.[0] ?? 2.8, id: e.id, stopsY: e.elevator.stops.map((s) => s.pos[1]) }
}

function TopFloor({ T, id, lift }) {
  const y = T.y
  const h = T.h
  const { scene } = useThree()
  const group = useRef(null)
  const v = useMemo(() => new THREE.Vector3(), [])
  const me = useRef({ x: 0, y: -99, z: 0, on: false })
  const [ox0, oz0, ox1, oz1] = T.office
  const ix = ox1
  const iz = -oz0

  const tex = useMemo(() => ({
    office: damaskTex('office', '#5a1418', '#9a6a2a'),
    carpet: carpetTex(),
    checker: checkerTex(),
    door: doorTex(),
    sea: seaTex(),
    p0: portraitTex(0),
    p1: portraitTex(1),
    dial: dialTex(),
  }), [])
  useMemo(() => {
    for (const k of ['office', 'checker']) tex[k].wrapS = tex[k].wrapT = THREE.RepeatWrapping
  }, [tex])

  // ── 상태 ──
  const [fireOn, setFireOn] = useState(true)
  const [curtain, setCurtain] = useState(false)
  const [names, setNames] = useState(readLedger)
  const [prompt, setPrompt] = useState(null) // { k }
  const [toast, setToast] = useState(null) // { p, text, until }
  const zone = useRef(null)
  const doorAmt = useRef(T.doors.map(() => 0))
  const doorWas = useRef(T.doors.map(() => false))
  const doorRefs = useRef([])
  const flames = useRef(null)
  const fireGlow = useRef(null) // (11/27 최적화) 점조명 대신 바닥 불빛 판 — 점조명은 맵 전체 재질 계산을 늘림
  const curtainRefs = useRef([])
  const curtainAmt = useRef(0)
  const eyes = useRef([])
  const needle = useRef(null)
  const liftCar = useRef({ obj: null, next: 0 })

  const ledger = useMemo(() => ledgerTex(names), [names])

  // ── (12/01 3안) 칸 찾기: 점 (x, z)가 어느 복도 칸·홀·집무실인지 ──
  const regionAt = useMemo(() => {
    const inR = ([a, b, c, d], x, z) => x > a && x < c && z > b && z < d
    return (x, z) => {
      for (const c of T.cor) if (inR(c.r, x, z)) return c.col
      for (const r of T.evHall) if (inR(r, x, z)) return 'hall'
      if (inR(T.office, x, z)) return 'office'
      return null
    }
  }, [T])

  // 걷는 길 위 거리: 문이 "길 순서대로" 열리게 (지금 서 있는 곳보다 앞 9m 안의 문만)
  const routeInfo = useMemo(() => {
    const pts = T.route
    const cum = [0]
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    const project = (x, z) => {
      let best = { d: Infinity, s: 0 }
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1]
        const [bx, bz] = pts[i]
        const L = cum[i] - cum[i - 1]
        const t = L > 0 ? THREE.MathUtils.clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L), 0, 1) : 0
        const d = Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t))
        if (d < best.d) best = { d, s: cum[i - 1] + L * t }
      }
      return best
    }
    return { project, doorS: T.doors.map((d) => project(d.p[0], d.p[1]).s) }
  }, [T])

  // 기능 영역 (로컬)
  const W = T.window
  const spots = useMemo(() => ({
    fire: { p: [T.fire[0] + 1.8, T.fire[1]], r: 2.6, label: () => (fireOn ? '벽난로 불 끄기' : '벽난로 불 켜기'), lift: 3.2 },
    ledger: { p: [T.desk[0], T.desk[1] + 1.6], r: 1.8, label: () => '숙박부에 이름 쓰기', lift: 1.8 },
    // 커튼: 주인 의자(앉기 E)와 겹치지 않게 창 서쪽 끝에서
    curtain: { p: [W.x0 + 1.6, T.office[1] + 2.1], r: 2.2, label: () => (curtain ? '커튼 닫기' : '커튼 열기 · 밤바다'), lift: 3.6 },
  }), [T, W, fireOn, curtain])

  const act = (k) => {
    if (k === 'fire') {
      setFireOn((o) => !o)
      playFire()
    } else if (k === 'curtain') {
      setCurtain((o) => !o)
      playCreak(0.3)
    } else if (k === 'ledger') {
      const name = currentUser(useUiStore.getState().userId)?.name || '손님'
      const d = new Date()
      const entry = `${name} (${d.getMonth() + 1}/${d.getDate()})`
      setNames((prev) => {
        const next = [...prev, entry].slice(-8)
        try {
          localStorage.setItem(LS_KEY, JSON.stringify(next))
        } catch {
          // 저장이 막힌 브라우저면 이 화면에서만
        }
        return next
      })
      playChime(880)
      setToast({ p: [T.desk[0], y + 2.6, T.desk[1]], text: `숙박부에 「${name}」 이름이 적혔어요`, until: performance.now() + 3500 })
    }
  }
  const actRef = useRef(act)
  actRef.current = act
  useEffect(() => {
    const down = (e) => {
      if (e.code !== 'KeyE' || e.repeat || isTyping(e.target) || !zone.current || !canAct()) return
      actRef.current(zone.current)
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  // (12/01 지민: 3층 렉 — 3번 방·엘리베이터 쪽) 재 보니 3층에 서 있어도 아래층 소품(1·2층 연회장·목욕탕 김·정원·다리·료칸 등 약 200묶음)을
  //   매 프레임 같이 그렸음: 3번 방에서 그리는 횟수 395회 중 3층 몫은 65회뿐 → 3층 바닥 위에 서 있는 동안만 "3층 바닥보다 완전히 아래" 묶음을 숨김(214회)
  //   반대로 1층·바깥(3층보다 5.5m 아래)에서는 3층 안이 보일 길이 없으니(바깥벽은 막힌 그림 창) 3층을 통째로 숨김 → 여관 주변 65~84회 절약
  //   충돌(물리)은 그대로, 그림만. 나가거나 이 층이 사라지면 원래대로
  const hide = useRef({ on: false, list: null, hidden: [], host: null })
  const indoorHalf = useMemo(() => [ix + 0.3, iz + 0.3], [ix, iz])
  const setBelowHidden = (on) => {
    const H = hide.current
    if (on) {
      if (!H.list) {
        // 처음 들어올 때 한 번: 건물 가운데 70m 안, 위쪽 끝이 3층 바닥보다 30cm 넘게 아래인 구역 묶음
        const base = new THREE.Vector3()
        group.current.getWorldPosition(base)
        const floorY = base.y + y
        const box = new THREE.Box3()
        const ctr = new THREE.Vector3()
        H.list = []
        scene.traverse((o) => {
          if (!o.name || !/^JM\//.test(o.name) || o === H.host || !o.visible) return
          box.setFromObject(o)
          if (box.isEmpty() || box.max.y > floorY - 0.3) return
          box.getCenter(ctr)
          if (Math.hypot(ctr.x - base.x, ctr.z - base.z) < 70) H.list.push(o)
        })
      }
      H.hidden = H.list.filter((o) => o.visible)
      for (const o of H.hidden) o.visible = false
    } else {
      for (const o of H.hidden) o.visible = true
      H.hidden = []
    }
  }
  useEffect(() => () => {
    for (const o of hide.current.hidden) o.visible = true
    hide.current.hidden = []
    if (hide.current.host) hide.current.host.visible = true
  }, [])
  const camLocal = useMemo(() => new THREE.Vector3(), [])
  const carPos = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ clock, camera: cam }, delta) => {
    const t = clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    const player = findPlayer(scene)
    const m = me.current
    if (player && group.current) {
      player.getWorldPosition(v)
      group.current.worldToLocal(v)
      m.x = v.x
      m.y = v.y
      m.z = v.z
      m.on = v.y > y - 0.6 && v.y < y + 3
    } else m.on = false
    if (group.current) {
      const H = hide.current
      if (!H.host) for (let o = group.current.parent; o; o = o.parent) if (o.name && o.name.endsWith('jm_yutoya_top')) { H.host = o; break }
      const full = cam.userData.showFullMap
      // 몸 기준점은 바닥 + 약 1m → 3층 바닥 위에 서 있을 때만 (계단을 내려가기 시작하면 바로 다시 보이게)
      const inside = !!player && !full && m.y > y + 0.6 && m.y < y + 3 && Math.abs(m.x) < indoorHalf[0] && Math.abs(m.z) < indoorHalf[1]
      if (inside !== H.on) {
        H.on = inside
        setBelowHidden(inside)
      }
      if (H.host) {
        camLocal.copy(cam.position)
        group.current.worldToLocal(camLocal)
        H.host.visible = full || !player || m.y > y - 5.5 || camLocal.y > y - 2
      }
    }
    // (11/27 최적화) 3층 근처(층 높이 ±4m, 건물 안팎 40m)에 없으면 문·불꽃 계산을 건너뜀
    if (!player || Math.abs(m.y - y) > 4 || Math.hypot(m.x, m.z) > 40) {
      if (zone.current) {
        zone.current = null
        setPrompt(null)
      }
      return
    }

    // 1 문 (12/01 3안): 걷는 길에서 지금 자리보다 앞 9m 안에 있는 문이 미리 열림 → 모퉁이를 돌 때마다 다음 문이 앞에서 열려 집무실까지 이어짐
    //   길에서 2.5m 넘게 벗어났으면(집무실 안 등) 3m 안의 문만
    const pr = m.on ? routeInfo.project(m.x, m.z) : null
    T.doors.forEach((d, i) => {
      let near = m.on && Math.hypot(m.x - d.p[0], m.z - d.p[1]) < 3.2
      if (!near && pr && pr.d < 2.5) near = pr.s > routeInfo.doorS[i] - 9 && pr.s < routeInfo.doorS[i] + 2.5
      if (near && !doorWas.current[i]) playCreak(0.5)
      doorWas.current[i] = near
      doorAmt.current[i] = THREE.MathUtils.damp(doorAmt.current[i], near ? 1 : 0, near ? 3.2 : 1.6, dt)
      const g = doorRefs.current[i]
      if (g) {
        const a = doorAmt.current[i] * 1.45
        g.children[0].rotation.y = -a * d.open
        g.children[1].rotation.y = a * d.open
      }
    })

    // 2 벽난로 불꽃
    if (flames.current) {
      flames.current.visible = fireOn
      flames.current.children.forEach((f, i) => {
        f.scale.y = 0.8 + Math.sin(t * 9 + i * 1.7) * 0.18 + Math.sin(t * 23 + i) * 0.06
      })
    }
    if (fireGlow.current) fireGlow.current.material.emissiveIntensity = fireOn ? 1.1 + Math.sin(t * 11) * 0.2 : 0

    // 6 초상화 눈: 캐릭터 쪽으로 눈동자 이동 (그림 면 기준 가로·세로)
    eyes.current.forEach((pupil, i) => {
      if (!pupil) return
      const [px] = T.portraits[Math.floor(i / 2)]
      const dx = m.on ? THREE.MathUtils.clamp((m.x - px) / 6, -1, 1) : 0
      const dy = m.on ? THREE.MathUtils.clamp((m.y + 1.2 - (y + 2.0)) / 4, -1, 1) : 0
      pupil.position.x = pupil.userData.bx + dx * 0.022 // 초상화가 북쪽 벽에서 +z(남쪽)를 봄
      pupil.position.y = pupil.userData.by + dy * 0.014
    })

    // 8 커튼
    curtainAmt.current = THREE.MathUtils.damp(curtainAmt.current, curtain ? 1 : 0, 3, dt)
    curtainRefs.current.forEach((c, i) => {
      if (!c) return
      const s = i ? 1 : -1
      const half = (W.x1 - W.x0) / 4
      c.position.x = (W.x0 + W.x1) / 2 + s * (half + curtainAmt.current * half * 1.3)
      c.scale.x = 1 - curtainAmt.current * 0.45
    })

    // 엘리베이터 층 바늘: 칸(jm_guestLift.jsx의 jm-lift-<id> 몸)의 높이로 一·二·三 사이를 가리킴
    if (needle.current && lift) {
      const L = liftCar.current
      if (!L.obj && t > L.next) {
        L.obj = scene.getObjectByName(`jm-lift-${lift.id}`) ?? null
        L.next = t + 3
      }
      const ys = lift.stopsY
      let k = ys.length - 1
      if (L.obj) {
        L.obj.getWorldPosition(carPos)
        const cy = carPos.y
        k = 0
        for (let i = 0; i < ys.length - 1; i++) if (cy > ys[i]) k = i + THREE.MathUtils.clamp((cy - ys[i]) / (ys[i + 1] - ys[i]), 0, 1)
      }
      const target = (0.5 - k / Math.max(1, ys.length - 1)) * (Math.PI * (2 / 3)) // + = 남쪽(一) 쪽, − = 북쪽(三) 쪽
      needle.current.rotation.x = THREE.MathUtils.damp(needle.current.rotation.x, target, 4, dt)
    }

    // 안내 (가장 가까운 기능 하나)
    let best = null
    let bd = Infinity
    if (m.on) for (const [k, sp] of Object.entries(spots)) {
      const d = Math.hypot(m.x - sp.p[0], m.z - sp.p[1])
      if (d < sp.r && d < bd) {
        bd = d
        best = k
      }
    }
    if (best !== zone.current) {
      zone.current = best
      setPrompt(best ? { k: best } : null)
    }
    if (toast && performance.now() > toast.until) setToast(null)
  })

  const coins = useMemo(() => Array.from({ length: 50 }, (_, i) => {
    const a = i * 2.4
    const r = (i % 7) * 0.08
    return { p: [T.desk[0] + 1.3 + Math.cos(a) * r, y + 0.98 + Math.floor(i / 7) * 0.025, T.desk[1] + Math.sin(a) * r * 0.6], s: [0.09, 0.02, 0.09] }
  }), [T, y])
  const books = useMemo(() => {
    const out = []
    const cols = ['#54352c', '#1f3a5f', '#2f4a2a', '#5a3d2a', '#7c5a1a', '#3b2a4f', '#6a2420']
    for (const [bx, bz] of T.books) for (let r = 0; r < 5; r++) for (let i = 0; i < 20; i++) {
      out.push({ p: [bx - 0.3, y + 0.35 + r * 0.6, bz - 2.8 + i * 0.28], s: [0.3, 0.42 + ((i * 7 + r) % 3) * 0.06, 0.2], c: cols[(i + r * 3) % cols.length] })
    }
    return out
  }, [T, y])

  const floor = (x0, z0, x1, z1, map, rep, yy = 0.02) => {
    const tt = map.clone()
    tt.needsUpdate = true
    if (rep) tt.repeat.set((x1 - x0) / rep, (z1 - z0) / rep)
    return (
      <mesh position={[(x0 + x1) / 2, y + yy, (z0 + z1) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[x1 - x0, z1 - z0]} />
        <meshStandardMaterial map={tt} roughness={0.7} />
      </mesh>
    )
  }

  // ── (12/01 3안) 벽·벽지·징두리판을 미리 계산 ──
  //   벽은 생성 스크립트와 같은 선분(충돌 0.25 두께). 면마다 0.5m씩 짚어 어느 칸을 보는지 정해 그 칸 색 벽지를 붙임
  //   벽지는 색마다 한 덩어리 → 벽 조각이 많아도 그리는 횟수 5~6회. 바깥벽(건물 껍데기) 안쪽 면도 같은 방식
  //   모서리끼리 만나는 끝만 상자·벽지를 조금 늘려 틈을 막음(문 옆 끝은 늘리지 않음). 겹치는 면은 5mm 이상 띄움
  const built = useMemo(() => {
    const shell = [[-ix, -iz, ix, -iz], [ix, -iz, ix, iz], [-ix, iz, ix, iz], [-ix, -iz, -ix, iz]]
    const all = [...T.walls.map((w) => ({ w, shell: false })), ...shell.map((w) => ({ w, shell: true }))]
    const onSeg = ([x0, z0, x1, z1], px, pz) => {
      const L = Math.hypot(x1 - x0, z1 - z0)
      const t = ((px - x0) * (x1 - x0) + (pz - z0) * (z1 - z0)) / (L * L)
      if (t < -0.001 || t > 1.001) return false
      return Math.hypot(x0 + (x1 - x0) * t - px, z0 + (z1 - z0) * t - pz) < 0.02
    }
    // 끝을 늘리는 건 꺾이는 모서리만 — 같은 줄로 이어지는 벽(문 옆 칸 색 바뀜 등)이 있으면 맞대기만 (늘리면 이음매 0.24m가 같은 면으로 겹쳐 깜빡임)
    const isX = ([x0, z0, x1, z1]) => Math.abs(x1 - x0) > Math.abs(z1 - z0)
    const touches = (self, px, pz) => {
      const others = all.filter((o) => o.w !== self && onSeg(o.w, px, pz))
      return others.length > 0 && !others.some((o) => isX(o.w) === isX(self) && (isX(self) ? Math.abs(o.w[1] - self[1]) < 0.02 : Math.abs(o.w[0] - self[0]) < 0.02))
    }
    const boxes = []
    const skins = {}
    const trims = []
    for (const { w, shell: isShell } of all) {
      const [x0, z0, x1, z1, kind] = w
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0)
      const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1)
      const a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1)
      const c = alongX ? z0 : x0
      const P = (a, off) => (alongX ? [a, c + off] : [c + off, a])
      const startCorner = touches(w, ...P(a0, 0))
      const endCorner = touches(w, ...P(a1, 0))
      if (!isShell) {
        const b0 = a0 - (startCorner ? 0.12 : 0)
        const b1 = a1 + (endCorner ? 0.12 : 0)
        const len = b1 - b0
        const mid = (b0 + b1) / 2
        boxes.push({ p: alongX ? [mid, y + h / 2, c] : [c, y + h / 2, mid], s: alongX ? [len, h, 0.25] : [0.25, h, len], c: WALL_COLOR[kind] ?? '#4a1f1c' })
      }
      for (const side of isShell ? [Math.sign(-c) || 1] : [-1, 1]) {
        // 0.5m마다 짚어 같은 칸끼리 이어진 구간(run)으로 나눔
        const runs = []
        const n = Math.max(1, Math.round((a1 - a0) / 0.5))
        for (let k = 0; k < n; k++) {
          const s0 = a0 + ((a1 - a0) * k) / n
          const s1 = a0 + ((a1 - a0) * (k + 1)) / n
          const [px, pz] = P((s0 + s1) / 2, side * 0.45)
          const reg = regionAt(px, pz)
          const last = runs[runs.length - 1]
          if (last && last.reg === reg) last.s1 = s1
          else runs.push({ reg, s0, s1 })
        }
        const off = isShell ? 0.06 : 0.14
        for (const r of runs) {
          if (!r.reg) continue
          const ext0 = r.s0 === a0 && startCorner ? 0.14 : 0
          const ext1 = r.s1 === a1 && endCorner ? 0.14 : 0
          const u0 = r.s0 - ext0
          const u1 = r.s1 + ext1
          const rep = SKIN[r.reg][2]
          const q = (s, yy) => (alongX ? [s, y + yy, c + side * off] : [c + side * off, y + yy, s])
          ;(skins[r.reg] ??= []).push({ p: [q(u0, 0), q(u1, 0), q(u1, h), q(u0, h)], t: [[u0 / rep, 0], [u1 / rep, 0], [u1 / rep, h / rep], [u0 / rep, h / rep]] })
          if (r.reg === 'office') continue
          // 징두리판(짙은 나무 1.1m) + 금 띠 — 벽지보다 앞(벽 가운데에서 0.15~0.21 / 바깥벽은 0.08~0.14)
          const wo = isShell ? 0.11 : 0.18
          for (const [hh, yy, dd, ex, col] of [[1.1, 0.55, 0.06, 0.205, '#2a1a12'], [0.06, 1.12, 0.08, 0.225, '#c9a24a']]) {
            const e0 = r.s0 === a0 && startCorner ? ex : 0
            const e1 = r.s1 === a1 && endCorner ? ex : 0
            const len = r.s1 + e1 - (r.s0 - e0)
            const mid = (r.s1 + e1 + r.s0 - e0) / 2
            const oc = c + side * (wo + (dd === 0.08 ? 0.01 : 0))
            trims.push({ p: alongX ? [mid, y + yy, oc] : [oc, y + yy, mid], s: alongX ? [len, hh, dd] : [dd, hh, len], c: col })
          }
        }
      }
    }
    const skinGeo = Object.fromEntries(Object.entries(skins).map(([k, q]) => [k, quadsGeometry(q)]))
    // 복도·홀 바닥: 흑백 바둑판 한 덩어리 (1.2m 무늬)
    const fl = []
    for (const [a, b, c2, d] of [...T.cor.map((c3) => c3.r), ...T.evHall]) {
      const q = (x, z) => [x, y + 0.02, z]
      fl.push({ p: [q(a, d), q(c2, d), q(c2, b), q(a, b)], t: [[a / 1.2, d / 1.2], [c2 / 1.2, d / 1.2], [c2 / 1.2, b / 1.2], [a / 1.2, b / 1.2]] })
    }
    // 가운데 카펫 (칸 색, 긴 쪽 방향으로 폭 1.8m)
    const rugs = T.cor.map(({ r: [a, b, c2, d], col }) => {
      const wide = c2 - a > d - b
      return { p: [(a + c2) / 2, y + 0.037, (b + d) / 2], s: wide ? [c2 - a - 0.3, 0.02, 1.8] : [1.8, 0.02, d - b - 0.3], c: RUG[col] }
    })
    return { boxes, skinGeo, trims, floorGeo: quadsGeometry(fl), rugs }
  }, [T, y, h, ix, iz, regionAt])
  useEffect(() => () => {
    for (const g of Object.values(built.skinGeo)) g.dispose()
    built.floorGeo.dispose()
  }, [built])
  const skinTex = useMemo(() => Object.fromEntries(Object.keys(SKIN).map((k) => {
    const tt = damaskTex(`top3:${k}`, SKIN[k][0], SKIN[k][1])
    tt.wrapS = tt.wrapT = THREE.RepeatWrapping
    return [k, tt]
  })), [])
  const checkerFloor = useMemo(() => {
    const tt = tex.checker.clone()
    tt.wrapS = tt.wrapT = THREE.RepeatWrapping
    tt.needsUpdate = true
    return tt
  }, [tex])

  // 바닥·벽·벽지는 한 번만 만듦 (상태가 바뀔 때마다 무늬 텍스처를 다시 복제하지 않게)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const statics = useMemo(() => (
    <>
      {/* ── 바닥: 집무실(바둑판 + 큰 카펫) · 복도·홀(바둑판 한 덩어리 + 칸 색 카펫) ── */}
      {floor(ox0 + 0.1, oz0, ox1, oz1 - 0.1, tex.checker, 1.6)}
      {floor(2, -12, 20, 6, tex.carpet, 0, 0.03)}
      <mesh geometry={built.floorGeo}>
        <meshStandardMaterial map={checkerFloor} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      {built.rugs.map((r, i) => <Box key={`rug${i}`} p={r.p} s={r.s} c={r.c} />)}
      {/* ── 천장 (짙은 격자) ── */}
      <mesh position={[0, y + h - 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ix * 2, iz * 2]} />
        <meshStandardMaterial color="#1e120e" roughness={0.9} />
      </mesh>

      {/* ── 벽 (충돌은 생성 스크립트, 여기서는 두께 0.25 상자) + 칸 색 벽지 + 징두리판 ── */}
      {built.boxes.map((b, i) => <Box key={`w${i}`} p={b.p} s={b.s} c={b.c} />)}
      {Object.entries(built.skinGeo).map(([k, g]) => (
        <mesh key={`skin${k}`} geometry={g}>
          <meshStandardMaterial map={k === 'office' ? tex.office : skinTex[k]} roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {built.trims.map((b, i) => <Box key={`t${i}`} p={b.p} s={b.s} c={b.c} />)}
      {T.doors.map((d) => (
        <Box key={`l${d.id}`} p={[d.p[0], y + d.h + (h - d.h) / 2, d.p[1]]} s={d.along === 'x' ? [d.w, h - d.h, 0.26] : [0.26, h - d.h, d.w]} c="#3a1a14" />
      ))}

      {/* ── 입구 아치 (옛 모자이크 방 문 자리): 위 막이 + 금 테 + 「主の間」 현판(엘리베이터 홀 쪽) ── */}
      {(() => {
        const [a0, a1] = T.arch
        const B = T.band
        const cx = (a0 + a1) / 2
        const wd = a1 - a0
        return (
          <group position={[cx, y, B]}>
            <Box p={[0, 3.4 + (h - 3.4) / 2, 0]} s={[wd, h - 3.4, 0.25]} c="#3a1a14" />
            <Box p={[0, 3.35, 0]} s={[wd + 0.3, 0.12, 0.34]} c="#c9a24a" />
            {/* 금 기둥은 벽 끝면을 덮도록 아치 안쪽으로 6.5cm (벽 끝면과 같은 면이면 깜빡임) */}
            {[-1, 1].map((s) => <Box key={s} p={[s * (wd / 2 - 0.065), 1.7, 0]} s={[0.14, 3.4, 0.34]} c="#c9a24a" />)}
            <mesh position={[0, 4.0, 0.15]}>
              <planeGeometry args={[1.8, 0.5]} />
              <meshStandardMaterial map={getJpSignTexture('主の間', '#2b1a12', '#e8c35a', 1.8 / 0.5)} />
            </mesh>
          </group>
        )
      })()}

      {/* ── 승강로의 홀 쪽(남쪽) 면: 붉은 판만 덩그러니 보이지 않게 홀 벽지 + 징두리판 (승강로 벽 바깥 면 = z + S + 0.1) ── */}
      {lift && (() => {
        const a = Math.max(T.evHall[0][0], lift.x - lift.S - 0.1)
        const b = lift.x + lift.S + 0.1
        const z = lift.z + lift.S + 0.12
        const tt = skinTex.hall.clone()
        tt.needsUpdate = true
        tt.repeat.set((b - a) / 1.2, h / 1.2)
        return (
          <>
            <mesh position={[(a + b) / 2, y + h / 2, z]}>
              <planeGeometry args={[b - a, h]} />
              <meshStandardMaterial map={tt} roughness={0.85} />
            </mesh>
            <Box p={[(a + b) / 2, y + 0.55, z + 0.04]} s={[b - a, 1.1, 0.06]} c="#2a1a12" />
            <Box p={[(a + b) / 2, y + 1.12, z + 0.05]} s={[b - a, 0.06, 0.08]} c="#c9a24a" />
          </>
        )
      })()}
    </>
  ), [T, built])

  return (
    <group ref={group}>
      {statics}
      {/* ── 1 붉은 두짝문 다섯 개 (복도 문 4 + 집무실 문), 금 「湯」 ── */}
      {T.doors.map((d, i) => {
        const half = d.w / 2
        const rot = d.along === 'x' ? 0 : Math.PI / 2
        return (
          <group key={d.id} position={[d.p[0], y, d.p[1]]} rotation={[0, rot, 0]}>
            <group ref={(el) => (doorRefs.current[i] = el)} userData={{ noMerge: true }}>
              {[-1, 1].map((s) => (
                <group key={s} position={[s * half, 0, 0]}>
                  <mesh position={[-s * (half / 2), d.h / 2, 0]}>
                    <boxGeometry args={[half - 0.04, d.h - 0.05, 0.08]} />
                    <meshStandardMaterial map={tex.door} roughness={0.5} />
                  </mesh>
                  <Ball p={[-s * (half - 0.25), d.h * 0.48, 0.07]} rad={0.06} c="#c9a24a" />
                </group>
              ))}
            </group>
            {/* (12/01) 금 문틀이 벽 끝면·상인방 아랫면과 같은 면이라 깜빡였음 → 5mm씩 문 안쪽·아래로 내밀어 늘 금색이 앞 */}
            <Box p={[0, d.h + 0.055, 0]} s={[d.w + 0.3, 0.12, 0.32]} c="#c9a24a" />
            {[-1, 1].map((s) => <Box key={s} p={[s * (half + 0.055), d.h / 2, 0]} s={[0.12, d.h, 0.32]} c="#c9a24a" />)}
          </group>
        )
      })}

      {/* ── (12/01) 3층 엘리베이터 문 앞: 놋쇠 기둥 2 + 위 들보 + 층 바늘판 + 등롱 2 + 부름 단추 + 놋쇠 문지방 ──
          승강로·문·「客用」 현판은 jm_yutoya.jsx YuGuestShaft 그대로(문 면 x = 승강로 + S). 여기 것은 모두 그보다 앞(+x) */}
      {lift && (() => {
        const cw = lift.w + 0.2
        const pz = cw / 2 + 0.3
        const brass = mat('#c9a24a', { metalness: 0.6, roughness: 0.32 })
        return (
          <group position={[lift.x + lift.S, y, lift.z]}>
            {[-1, 1].map((s) => (
              <group key={s}>
                <Box p={[0.25, 2.1, s * pz]} s={[0.5, 4.2, 0.3]} m={brass} />
                <Box p={[0.25, 0.1, s * pz]} s={[0.62, 0.2, 0.42]} c="#2a1a12" />
                {/* 등롱: 기둥 앞에 매단 붉은 종이등 */}
                <group position={[0.68, 2.9, s * pz]}>
                  <Box p={[0, 0.36, 0]} s={[0.2, 0.06, 0.2]} c="#2b1a12" />
                  <mesh scale={[0.2, 0.3, 0.2]} geometry={GEO.sphere} userData={{ noMerge: true }}>
                    <meshStandardMaterial color="#f0997b" emissive="#ff8a5a" emissiveIntensity={0.9} roughness={0.8} />
                  </mesh>
                  <Box p={[0, -0.34, 0]} s={[0.16, 0.05, 0.16]} c="#2b1a12" />
                </group>
              </group>
            ))}
            <Box p={[0.25, 4.6, 0]} s={[0.5, 0.3, pz * 2 + 0.3]} m={brass} />
            {/* 층 바늘판: 문 오른쪽 위(현판을 가리지 않게), 바늘은 칸 높이를 따라 움직임 */}
            <group position={[0.36, 4.05, cw / 2 - 0.35]}>
              <mesh rotation={[0, Math.PI / 2, 0]} position={[0, 0.1, 0]} userData={{ noMerge: true }}>
                <planeGeometry args={[0.72, 0.45]} />
                <meshStandardMaterial map={tex.dial} transparent alphaTest={0.5} />
              </mesh>
              <group ref={needle} position={[0.02, -0.08, 0]} userData={{ noMerge: true }}>
                <Box p={[0, 0.15, 0]} s={[0.02, 0.3, 0.025]} c="#2b1a12" />
              </group>
            </group>
            {/* 부름 단추 (남쪽 기둥 앞) */}
            <Box p={[0.52, 1.3, pz]} s={[0.03, 0.34, 0.18]} m={brass} />
            <mesh position={[0.545, 1.3, pz]} rotation={[0, Math.PI / 2, 0]} userData={{ noMerge: true }}>
              <circleGeometry args={[0.05, 16]} />
              <meshStandardMaterial color="#fcde5a" emissive="#ffcf4a" emissiveIntensity={1.2} />
            </mesh>
            {/* 놋쇠 문지방 */}
            <Box p={[0.3, 0.04, 0]} s={[0.5, 0.03, cw]} m={brass} />
          </group>
        )
      })()}

      {/* ── 집무실 ── */}
      {/* 큰 책상 + 금 원 문양 + 책·잉크병·서류 상자·금화 */}
      <group position={[T.desk[0], y, T.desk[1]]}>
        <Box p={[0, 0.45, 0]} s={[4.4, 0.9, 1.6]} c="#3b2216" />
        <Box p={[0, 0.93, 0]} s={[4.6, 0.08, 1.75]} c="#2a170e" />
        <mesh position={[0, 0.48, 0.81]}>
          <circleGeometry args={[0.36, 28]} />
          <meshStandardMaterial map={getJpSignTexture('湯', '#3b2216', '#c9a24a', 1)} />
        </mesh>
        <mesh position={[0, 0.48, 0.805]}>
          <ringGeometry args={[0.36, 0.42, 28]} />
          <meshStandardMaterial color="#c9a24a" metalness={0.5} roughness={0.4} />
        </mesh>
        {[[-1.7, 0.2], [-1.45, 0.25]].map(([x, yy], k) => <Box key={k} p={[x, 0.97 + k * 0.12, -0.3]} s={[0.7, 0.1, 0.5]} c={k ? '#5a2a1a' : '#1f3a5f'} />)}
        <Cyl p={[1.9, 1.08, -0.35]} rad={0.08} h={0.22} c="#3a7a6a" />
        <Cyl p={[2.1, 1.06, -0.2]} rad={0.07} h={0.18} c="#b8913c" />
        <Box p={[0.9, 1.02, 0.25]} s={[0.9, 0.12, 0.6]} c="#1e2a3a" />
        {/* 3 숙박부 (펼친 책) */}
        <mesh position={[-0.4, 0.985, 0.35]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noMerge: true }}>
          <planeGeometry args={[0.9, 0.56]} />
          <meshStandardMaterial map={ledger} roughness={0.9} />
        </mesh>
      </group>
      <Instances geometry={GEO.cyl} material={mat('#d8b04a', { metalness: 0.6, roughness: 0.3 })} items={coins} />
      {/* 10 주인 의자: 앉기 (앞 = +z, 책상 너머 문을 봄) */}
      <group position={[T.chair[0], y, T.chair[1]]}>
        <InteractiveSeat id={`${id}_chair`} seatHeight={0.55} label="주인 의자에 앉기">
          <Box p={[0, 0.5, 0]} s={[1.2, 0.2, 1.1]} c="#7a1e2a" />
          {/* 등받이는 앉았을 때 뒤에서 보는 카메라를 가리지 않게 머리 높이 아래까지만 */}
          <Box p={[0, 1.25, -0.5]} s={[1.2, 1.5, 0.2]} c="#7a1e2a" />
          <Box p={[0, 2.05, -0.5]} s={[1.4, 0.16, 0.26]} c="#c9a24a" />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Box p={[s * 0.62, 0.8, 0]} s={[0.12, 0.5, 1.0]} c="#c9a24a" />
              <Box p={[s * 0.5, 0.2, 0.4]} s={[0.1, 0.4, 0.1]} c="#c9a24a" />
              <Box p={[s * 0.5, 0.2, -0.4]} s={[0.1, 0.4, 0.1]} c="#c9a24a" />
            </group>
          ))}
        </InteractiveSeat>
      </group>
      {/* 놋쇠 스탠드: 긴 팔 + 원뿔 갓 */}
      <group position={[T.lamp[0], y, T.lamp[1]]}>
        <Cyl p={[0, 0.04, 0]} rad={0.3} h={0.08} c="#b8913c" />
        <Cyl p={[0, 1.3, 0]} rad={0.04} h={2.6} c="#b8913c" />
        <Box p={[-0.45, 2.55, 0]} s={[0.9, 0.04, 0.04]} c="#b8913c" />
        <mesh position={[-0.9, 2.35, 0]}>
          <coneGeometry args={[0.38, 0.4, 20, 1, true]} />
          <meshStandardMaterial color="#f6e2a6" emissive="#ffd27a" emissiveIntensity={1.1} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {/* 2 아치 벽난로 (칸막이에 붙어 동쪽을 봄) */}
      <group position={[T.fire[0] + 0.12, y, T.fire[1]]} rotation={[0, Math.PI / 2, 0]}>
        <Box p={[0, 1.4, 0.3]} s={[3.6, 2.8, 0.6]} c="#2a2624" />
        <Box p={[0, 2.86, 0.4]} s={[3.9, 0.14, 0.8]} c="#3e3532" />
        <mesh position={[0, 1.05, 0.61]}>
          <circleGeometry args={[0.95, 32, 0, Math.PI]} />
          <meshStandardMaterial color="#120c0a" />
        </mesh>
        <Box p={[0, 0.5, 0.61]} s={[1.9, 1.0, 0.01]} c="#120c0a" />
        <group ref={flames} position={[0, 0.25, 0.5]} userData={{ noMerge: true }}>
          {[-0.45, -0.15, 0.15, 0.45].map((x, i) => (
            <mesh key={x} position={[x, 0.35, 0]} scale={[1, 1, 1]}>
              <coneGeometry args={[0.2 + (i % 2) * 0.06, 0.9 + (i % 2) * 0.3, 10]} />
              <meshStandardMaterial color="#ffb347" emissive="#ff7a1a" emissiveIntensity={2.2} transparent opacity={0.9} />
            </mesh>
          ))}
        </group>
        {[-0.75, 0.75].map((x) => (
          <group key={x} position={[x, 0, 0.75]}>
            <Cyl p={[0, 0.25, 0]} rad={0.12} h={0.5} c="#2b2522" />
            <mesh position={[0, 0.75, 0]}>
              <coneGeometry args={[0.1, 0.6, 10]} />
              <meshStandardMaterial color="#3a332e" metalness={0.5} roughness={0.4} />
            </mesh>
          </group>
        ))}
        {/* 불빛이 앞 돌바닥에 번진 듯한 판 (점조명 대신) */}
        <mesh ref={fireGlow} position={[0, 0.045, 1.3]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noMerge: true }}>
          <circleGeometry args={[1.5, 24]} />
          <meshStandardMaterial color="#3a2010" emissive="#ff8a3a" emissiveIntensity={1.1} transparent opacity={0.55} depthWrite={false} />
        </mesh>
        {/* 앞 반들한 돌바닥 (불빛이 비침) */}
        <mesh position={[0, 0.035, 1.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.2, 2]} />
          <meshStandardMaterial color="#3a3432" roughness={0.15} metalness={0.2} />
        </mesh>
      </group>
      {/* 붉은 벨벳 긴 의자 (벽난로를 봄) */}
      <group position={[T.chaise[0], y, T.chaise[1]]} rotation={[0, -Math.PI / 2, 0]}>
        <Box p={[0, 0.35, 0]} s={[2.8, 0.4, 1.0]} c="#8a1e2e" />
        <Box p={[0, 0.85, -0.4]} s={[2.8, 0.8, 0.2]} c="#8a1e2e" />
        <Cyl p={[1.35, 0.7, 0.05]} rad={0.28} h={1.0} c="#8a1e2e" r={[Math.PI / 2, 0, 0]} />
        <Cyl p={[1.35, 0.7, 0.56]} rad={0.2} h={0.04} c="#c9a24a" r={[Math.PI / 2, 0, 0]} />
        {[-1.2, 1.2].map((x) => <Box key={x} p={[x, 0.08, 0.3]} s={[0.1, 0.16, 0.1]} c="#c9a24a" />)}
      </group>
      {/* 장식장 */}
      <group position={[T.cabinet[0], y, T.cabinet[1]]} rotation={[0, Math.PI, 0]}>
        <Box p={[0, 1.0, 0]} s={[2.4, 2.0, 0.55]} c="#3b2216" />
        <Box p={[0, 2.05, 0]} s={[2.5, 0.1, 0.6]} c="#c9a24a" />
        <Box p={[0, 1.15, 0.29]} s={[2.0, 1.4, 0.02]} m={mat('#cfe3ea', { transparent: true, opacity: 0.35, roughness: 0.1 })} />
      </group>
      {/* 책장 벽 */}
      {T.books.map(([x, z]) => (
        <group key={z}>
          <Box p={[x - 0.32, y + 1.6, z]} s={[0.6, 3.2, 6.1]} c="#2e1a12" />
          <Box p={[x - 0.32, y + 3.25, z]} s={[0.7, 0.12, 6.3]} c="#c9a24a" />
        </group>
      ))}
      <Instances geometry={GEO.box} material={mat('#ffffff')} items={books} />
      {/* 8 큰 창 + 무거운 커튼 */}
      <group position={[0, y, oz0 + 0.08]}>
        <mesh position={[(W.x0 + W.x1) / 2, 2.5, 0]}>
          <planeGeometry args={[W.x1 - W.x0, 2.9]} />
          <meshStandardMaterial map={tex.sea} emissive="#ffffff" emissiveMap={tex.sea} emissiveIntensity={0.55} />
        </mesh>
        {Array.from({ length: 6 }, (_, k) => <Box key={k} p={[W.x0 + (k * (W.x1 - W.x0)) / 5, 2.5, 0.03]} s={[0.08, 2.9, 0.05]} c="#1e140f" />)}
        <Box p={[(W.x0 + W.x1) / 2, 2.5, 0.03]} s={[W.x1 - W.x0, 0.08, 0.05]} c="#1e140f" />
        <Box p={[(W.x0 + W.x1) / 2, 4.1, 0.15]} s={[W.x1 - W.x0 + 1.6, 0.3, 0.3]} c="#5a1018" />
      </group>
      {[0, 1].map((i) => (
        <mesh key={i} ref={(el) => (curtainRefs.current[i] = el)} position={[0, y + 2.3, oz0 + 0.3]} userData={{ noMerge: true }}>
          <boxGeometry args={[(W.x1 - W.x0) / 2 + 0.3, 3.7, 0.14]} />
          <meshStandardMaterial color="#6a1420" roughness={0.9} />
        </mesh>
      ))}
      {/* 금 액자 그림 (집무실) */}
      {[[ox0 + 0.2, -10, Math.PI / 2], [ox0 + 0.2, 6, Math.PI / 2], [2.8, oz0 + 0.12, 0], [20.4, oz0 + 0.12, 0]].map(([x, z, r], k) => (
        <group key={k} position={[x, y + 2.6, z]} rotation={[0, r, 0]}>
          <Box p={[0, 0, 0]} s={[2.0, 1.5, 0.08]} c="#c9a24a" />
          <mesh position={[0, 0, 0.05]}>
            <planeGeometry args={[1.7, 1.2]} />
            <meshStandardMaterial map={k % 2 ? tex.p1 : tex.sea} />
          </mesh>
        </group>
      ))}

      {/* ── 큰 꽃병 (집무실 + 복도 모퉁이) ── */}
      {T.vases.map(([x, z], k) => (
        <group key={k} position={[x, y, z]}>
          <mesh position={[0, 0.85, 0]} scale={[0.45, 0.85, 0.45]}>
            <sphereGeometry args={[1, 16, 12]} />
            <meshStandardMaterial color={k % 2 ? '#2f6a8a' : '#c96a3a'} roughness={0.35} />
          </mesh>
          <Cyl p={[0, 1.75, 0]} rad={0.18} h={0.3} c="#d8c39a" />
          <Cyl p={[0, 0.06, 0]} rad={0.48} h={0.12} c="#2a170e" />
        </group>
      ))}

      {/* ── 6 금빛 칸 초상화 (눈이 따라옴) ── */}
      {T.portraits.map(([x, z], k) => (
        <group key={k} position={[x, y + 2.2, z + 0.24]}>
          <Box p={[0, 0, 0]} s={[1.3, 1.6, 0.08]} c="#c9a24a" />
          <mesh position={[0, 0, 0.05]}>
            <planeGeometry args={[1.1, 1.4]} />
            <meshStandardMaterial map={k ? tex.p1 : tex.p0} />
          </mesh>
          {[-1, 1].map((s) => {
            const bx = s * 0.12
            const by = 0.1
            return (
              <group key={s}>
                <mesh position={[bx, by, 0.055]}>
                  <circleGeometry args={[0.055, 16]} />
                  <meshBasicMaterial color="#f6f1e6" />
                </mesh>
                <mesh ref={(el) => { if (el) { el.userData.bx = bx; el.userData.by = by; el.userData.noMerge = true; eyes.current[k * 2 + (s > 0 ? 1 : 0)] = el } }} position={[bx, by, 0.06]}>
                  <circleGeometry args={[0.025, 12]} />
                  <meshBasicMaterial color="#1a120e" />
                </mesh>
              </group>
            )
          })}
        </group>
      ))}
      {/* 복도 벽 등: 벽에서 복도 쪽으로 0.3m */}
      {T.lamps.map(([x, z], k) => {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        const [dx, dz] = dirs.find(([a, b]) => regionAt(x + a * 0.6, z + b * 0.6) && regionAt(x + a * 0.6, z + b * 0.6) !== 'office') ?? [0, 1]
        return (
          <group key={`lp${k}`} position={[x + dx * 0.3, y + 2.6, z + dz * 0.3]}>
            <Box p={[-dx * 0.1, -0.15, -dz * 0.1]} s={[0.12, 0.3, 0.12]} c="#c9a24a" />
            <Ball p={[0, 0.05, 0]} rad={0.13} m={mat('#ffe3a8', { emissive: '#ffcf7a', emissiveIntensity: 0.9 })} />
          </group>
        )
      })}

      {/* ── 샹들리에 (집무실) ── */}
      {T.chandeliers.map(([cx, cz], k) => (
        <group key={k} position={[cx, y + h - 0.35, cz]}>
          <Cyl p={[0, -0.15, 0]} rad={0.04} h={0.5} c="#c9a24a" />
          {[[1.0, -0.6, 10], [0.65, -1.0, 8], [0.3, -1.35, 6]].map(([r, yy, n], j) => (
            <group key={j}>
              <Cyl p={[0, yy, 0]} rad={r} h={0.05} c="#c9a24a" />
              {Array.from({ length: n }, (_, q) => {
                const a = (q / n) * Math.PI * 2
                return <Ball key={q} p={[Math.cos(a) * r, yy - 0.2, Math.sin(a) * r]} rad={0.09} m={mat('#fff1d6', { emissive: '#ffcf7a', emissiveIntensity: 0.9 })} />
              })}
            </group>
          ))}
        </group>
      ))}

      {/* ── 안내 ── */}
      {prompt && spots[prompt.k] && (
        <Html position={[spots[prompt.k].p[0], y + spots[prompt.k].lift, spots[prompt.k].p[1]]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <Key label={spots[prompt.k].label()} />
        </Html>
      )}
      {toast && (
        <Html position={toast.p} zIndexRange={[21, 0]} style={{ pointerEvents: 'none' }}>
          <Toast text={toast.text} />
        </Html>
      )}
    </group>
  )
}

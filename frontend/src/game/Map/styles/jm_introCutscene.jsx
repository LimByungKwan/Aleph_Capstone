import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { labelLayer } from '../../labelLayer.js'
import { KEYBOARD_MAP } from '../../Player/Player.jsx'

// 애니 구역 입장 컷신 「꺼진 등불」 30초 (11/26 지민 결정: 영상 파일 대신 게임 안 카메라로) — 담당: 지민
// 새 그림 없이 이미 지은 마을을 카메라가 날아다니며 찍음. 공용 FollowCamera.jsx는 고치지 않고,
// 망원경(bk_telescope)처럼 재생 중에만 매 프레임 카메라를 덮어씀. 끝나면 3인칭 카메라가 다시 캐릭터 뒤로.
// 언제 나오나: 입구 쪽에서 터널에 처음 들어설 때 한 번 (이 브라우저 기준, localStorage). ESC·Space·Enter·클릭으로 건너뛰기
// 끝나면 플레이어는 터널 입구에 서 있음(마지막 컷이 그 캐릭터 뒤 카메라 자리로 내려앉으며 이어짐). 터널을 나서면 jm_entryTitle의 세로쓰기 제목이 이어서 뜸 (그래서 마지막 자막 없음)
// 「등불이 꺼짐」은 화면 전체 색 빼기(캔버스 CSS filter)로 표현. 좌표 = shared/places.json 명장면 위치(월드 좌표)
// 개발 중에만: 왼쪽 아래 「▶ 컷신 시험」 버튼, 콘솔 window.__jmIntro(), 다시 자동 재생 보려면 window.__jmIntroReset()

const SEEN_KEY = 'jm-intro-seen-v1'
const FADE = 0.35 // 컷 사이 암전(초)
const lerp = (a, b, k) => a + (b - a) * k
const clamp01 = (x) => Math.min(1, Math.max(0, x))
// 색 빼기 정도 g(0=원래 색, 1=거의 회색·어둡게) → 캔버스 filter
const greyFilter = (g) => (g <= 0.001 ? '' : `grayscale(${0.85 * g}) brightness(${1 - 0.45 * g}) contrast(${1 - 0.1 * g})`)
// 저녁 색감 w(0=한낮 원래 색, 1=해 질 녘): 따뜻하게·조금 어둡게. 캔버스 filter는 warm 먼저, grey 뒤에 이어 붙임
// + 화면 위 겹침(.jm-it__warm: 위쪽 주황빛 + 가장자리 어둡게)을 opacity = w 로 (11/30 지민 결정: 첫 컷 「카메라 + 저녁 색감」)
const warmFilter = (w) => (w <= 0.001 ? '' : `sepia(${0.28 * w}) saturate(${1 + 0.3 * w}) brightness(${1 - 0.14 * w}) contrast(${1 + 0.06 * w})`)
const END_FADE_S = 2.2 // 끝날 때 저녁빛 → 게임 원래 색으로 천천히 (갑자기 튀지 않게)

// black = 암전 화면에 가운데 자막. 나머지는 카메라가 from → to 로 움직이며 look 을 바라봄
// grey(t, sec) = 그 장면의 색 빼기 정도, warm(t, sec) = 저녁 색감 정도, lookTo = 끝에서 바라볼 곳(없으면 look 고정)
const SHOTS = [
  { sec: 4.5, black: true, lines: ['어릴 적 보았던 장면들은', '사라지지 않고, 이 터널 너머에 남아 있다.'] },
  {
    // 마을 전경: 온천장이 지붕·굴뚝까지 위 띠 안에 들어오는 높이에서 등불 거리 위로 내려앉음 (11/30 시안 B)
    // 끝에서 가운데 나무가 온천장 정문을 가리지 않게 시선을 살짝 비킴
    sec: 4.5,
    from: [0, 34, -128],
    to: [-1.3, 13, -150],
    look: [0, 14, -205],
    lookTo: [0.3, 14.5, -210],
    warm: () => 1,
    lines: ['터널 너머, 등불의 마을.', '이야기를 기억하는 이가 올 때마다 등불이 켜졌다.'],
  },
  {
    // 명장면 ⑤ 붉은 다리: 옆으로 천천히 돌기
    sec: 4,
    from: [-11, 14, -208],
    to: [9, 13, -209],
    look: [0, 9, -221.5],
    warm: () => 1,
    lines: ['마을 곳곳엔 오래된 이야기가', '하나씩 잠들어 있었다.'],
  },
  {
    // 명장면 ③ 등나무 숲길: 다가가는 동안 색이 빠지고 어두워짐 (등불이 꺼짐)
    sec: 5,
    from: [37, 8.6, -181],
    to: [40.2, 7.8, -185.2], // 끝에서 오른쪽 나무 기둥이 화면을 가리지 않게 (11/30 확인)
    look: [46, 6, -192],
    grey: (t) => clamp01((t - 1.2) / 2.8),
    warm: (t) => 1 - clamp01((t - 1.2) / 2.8), // 저녁빛이 빠지며 회색으로
    lines: ['찾아오는 발길이 끊기자', '등불도 하나둘 꺼져 갔다.'],
  },
  { sec: 3, black: true, lines: ['그리고 오늘,', '터널 저편에서 발소리가 들렸다.'] },
  {
    // 음식점 거리 입구, 눈높이: 회색으로 꺼진 거리에 색이 다시 돌아옴
    sec: 4,
    from: [0, 9, -144],
    to: [0, 8.8, -150],
    look: [0, 7, -200],
    grey: (t) => 1 - clamp01((t - 1.2) / 2),
    warm: (t) => clamp01((t - 1.2) / 2), // 회색 → 첫 컷과 같은 저녁빛으로 돌아옴
    lines: [],
  },
  {
    // 마지막: 구역 입구 쪽에서 터널 입구로 다가가 「터널 입구에 서 있는 내 캐릭터」 뒤에 내려앉음 (발소리)
    // toPlayer = 끝 위치·시선을 컷신 시작 때의 3인칭 카메라 자리·캐릭터 머리로 바꿈 → 끝나고 조작이 풀릴 때 화면이 튀지 않음
    // (11/30 지민 결정: 끝 장면이 캐릭터 자리와 달라 휙 넘어가던 것을, 거리 → 터널 순서로 바꾸고 캐릭터 뒤로 이어지게)
    // to·lookTo는 캐릭터를 못 찾을 때(개발용 시험 버튼 등) 쓰는 기본값
    sec: 5,
    from: [0, 4.2, -47],
    to: [0, 2.8, -58],
    look: [0, 2.4, -95],
    lookTo: [0, 1.6, -64],
    toPlayer: true,
    warm: () => 1,
    steps: true,
    lines: [],
  },
]
const TOTAL = SHOTS.reduce((s, x) => s + x.sec, 0)
const SKIP_KEYS = new Set(['Escape', 'Space', 'Enter'])
const HIDE_ATTR = 'data-jm-intro' // 재생 중 labelLayer에 켜서 3D 이름표·조작 안내를 숨김 (망원경과 같은 방식)

// 누르고 있던 이동 키를 모두 뗀 것으로 알림 (drei KeyboardControls가 window keyup을 들음)
// 안 하면 W·Shift를 누른 채 컷신이 시작됐을 때 끝난 뒤에도 계속 달림 (11/30 지민 발견)
function releaseMoveKeys() {
  for (const { keys } of KEYBOARD_MAP) {
    for (const code of keys) window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code }))
  }
}

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}
function writeSeen(v) {
  try {
    if (v) localStorage.setItem(SEEN_KEY, '1')
    else localStorage.removeItem(SEEN_KEY)
  } catch {
    /* 저장 못 하는 브라우저면 매번 처음처럼 */
  }
}

// anchor = jm_entryTitle 소품 자리(터널 뒤 출구 한가운데). 로컬 +z = 터널 쪽, len = 터널 길이, hw = 반폭
export function JmIntroCutscene({ anchor, len = 18, hw = 4 }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const play = useRef(null) // { t0 } 재생 중 / { hold } 개발용 고정
  const tmp = useRef({ p: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), l: new THREE.Vector3(), me: new THREE.Vector3() })
  const [state, setState] = useState({ on: false, shot: -1, key: 0 })
  const root = useRef(null)
  const fadeEl = useRef(null)
  const warmEl = useRef(null)
  const endTimer = useRef(0)
  const player = useRef(null)
  const lookupAt = useRef(0)
  const lastZ = useRef(null)
  const audio = useRef(null)
  const shotRef = useRef(-1) // 장면 바뀜 감지 (state는 한 프레임 늦을 수 있어서 따로)
  const camStart = useRef(null) // 컷신 시작 때 3인칭 카메라 자리·캐릭터 머리 (마지막 컷이 여기로 돌아옴)

  // 끝(또는 건너뛰기): 저녁빛·회색을 END_FADE_S초 동안 풀며 게임 원래 색으로
  const stop = () => {
    play.current = null
    const c = gl.domElement
    c.style.transition = `filter ${END_FADE_S}s ease`
    c.style.filter = ''
    if (warmEl.current) {
      warmEl.current.style.transition = `opacity ${END_FADE_S}s ease`
      warmEl.current.style.opacity = '0'
    }
    clearTimeout(endTimer.current)
    endTimer.current = setTimeout(() => (c.style.transition = ''), END_FADE_S * 1000 + 100)
    stopSteps(audio)
    setState((s) => ({ ...s, on: false, shot: -1 }))
  }
  const start = () => {
    clearTimeout(endTimer.current)
    gl.domElement.style.transition = '' // 재생 중엔 매 프레임 바로 반영
    if (warmEl.current) warmEl.current.style.transition = ''
    writeSeen(true)
    // 지금 3인칭 카메라 자리와 캐릭터 머리 위치를 기억 (캐릭터를 못 찾으면 null → 마지막 컷은 기본 좌표)
    const pl = player.current?.parent ? player.current : scene.getObjectByName('player')
    camStart.current = pl
      ? { pos: camera.position.clone(), look: pl.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.6, 0)) }
      : null
    play.current = { t0: performance.now() }
    shotRef.current = -1
    setState((s) => ({ on: true, shot: 0, key: s.key + 1 }))
  }

  // 화면 위 겹침(자막·위아래 검은 띠·암전)은 문서에 직접 붙임 (jm_entryTitle과 같은 방식)
  useEffect(() => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    root.current = createRoot(el)
    return () => {
      const r = root.current
      root.current = null
      clearTimeout(endTimer.current)
      gl.domElement.style.filter = ''
      gl.domElement.style.transition = ''
      stopSteps(audio)
      setTimeout(() => {
        r?.unmount()
        el.remove()
      })
    }
  }, [gl])

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined
    window.__jmIntro = start
    window.__jmIntroReset = () => writeSeen(false)
    // 장면 캡처용: window.__jmShot([x,y,z], [lookX,lookY,lookZ]) 로 카메라 고정, window.__jmShot() 로 해제
    window.__jmShot = (pos, look) => {
      play.current = pos ? { hold: { pos, look } } : null
      document.body.classList.toggle('jm-it-playing', !!pos)
    }
    return () => {
      delete window.__jmIntro
      delete window.__jmIntroReset
      delete window.__jmShot
    }
  }, [])

  useEffect(() => {
    root.current?.render(<Overlay state={state} fadeRef={fadeEl} warmRef={warmEl} onStart={start} onSkip={stop} />)
  }, [state])

  // 재생 중: 걷기 키를 막고(캐릭터가 안 움직이게), 건너뛰기 키만 받음
  useEffect(() => {
    if (!state.on) return undefined
    document.body.classList.add('jm-it-playing')
    labelLayer.current?.setAttribute(HIDE_ATTR, '')
    releaseMoveKeys()
    // 누르는 것(keydown)만 막고 떼는 것(keyup)은 통과시킴 — 재생 중에 손을 떼도 캐릭터 쪽이 알 수 있게
    const block = (e) => {
      if (SKIP_KEYS.has(e.code)) stop()
      e.stopImmediatePropagation()
      e.preventDefault()
    }
    window.addEventListener('keydown', block, true)
    return () => {
      window.removeEventListener('keydown', block, true)
      labelLayer.current?.removeAttribute(HIDE_ATTR)
      document.body.classList.remove('jm-it-playing')
      releaseMoveKeys()
    }
  }, [state.on])

  useFrame(({ clock, controls }) => {
    const p = play.current
    // 재생 전: 입구 쪽(z ≥ len)에서 터널 안으로 들어서는 순간 처음 한 번만 시작
    if (!p) {
      const t = clock.elapsedTime
      if (!player.current?.parent && t - lookupAt.current > 1) {
        lookupAt.current = t
        player.current = scene.getObjectByName('player') ?? null
      }
      if (!player.current?.parent || !anchor?.current) return
      const me = tmp.current.me
      player.current.getWorldPosition(me)
      anchor.current.worldToLocal(me)
      const inTunnel = Math.abs(me.x) < hw && me.z > 0 && me.z < len
      if (inTunnel && lastZ.current !== null && lastZ.current >= len && !readSeen()) start()
      lastZ.current = me.z
      return
    }
    if (p.hold) {
      camera.position.fromArray(p.hold.pos)
      camera.lookAt(tmp.current.l.fromArray(p.hold.look))
      camera.updateMatrixWorld()
      // 개발용 캡처: 로그인 전 전체 보기(OrbitControls)는 매 프레임 지도 가운데를 다시 바라보게 해서, 바라볼 곳을 맞춰 줌
      // (실제 재생은 로그인 뒤 3인칭 카메라에서만 일어나므로 해당 없음)
      if (controls?.object === camera && controls.target?.copy) controls.target.copy(tmp.current.l)
      return
    }
    const t = (performance.now() - p.t0) / 1000
    if (t >= TOTAL) {
      if (fadeEl.current) fadeEl.current.style.opacity = '0'
      stop()
      return
    }
    let acc = 0
    let i = 0
    while (i < SHOTS.length - 1 && t >= acc + SHOTS[i].sec) acc += SHOTS[i++].sec
    const shot = SHOTS[i]
    const local = t - acc
    if (i !== shotRef.current) {
      shotRef.current = i
      if (shot.steps) startSteps(audio, shot.sec)
      setState((s) => (s.on ? { ...s, shot: i } : s))
    }
    if (shot.black) {
      if (fadeEl.current) fadeEl.current.style.opacity = '1'
      if (warmEl.current) warmEl.current.style.opacity = '0'
      return
    }
    const k = THREE.MathUtils.smootherstep(local / shot.sec, 0, 1)
    const v = tmp.current
    const cs = shot.toPlayer ? camStart.current : null
    v.a.fromArray(shot.from)
    if (cs) v.b.copy(cs.pos)
    else v.b.fromArray(shot.to)
    v.p.lerpVectors(v.a, v.b, k)
    camera.position.copy(v.p)
    v.l.fromArray(shot.look)
    if (cs) v.l.lerp(cs.look, k)
    else if (shot.lookTo) v.l.lerp(v.a.fromArray(shot.lookTo), k)
    camera.lookAt(v.l)
    camera.updateMatrixWorld()
    const w = shot.warm ? shot.warm(local, shot.sec) : 0
    gl.domElement.style.filter = [warmFilter(w), greyFilter(shot.grey ? shot.grey(local, shot.sec) : 0)].filter(Boolean).join(' ')
    if (warmEl.current) warmEl.current.style.opacity = String(w)
    // 컷 앞뒤로 짧게 어두워짐 (마지막 컷은 검게 끝나지 않고 그대로 게임으로 넘어감)
    const fadeIn = Math.max(0, 1 - local / FADE)
    const fadeOut = i === SHOTS.length - 1 ? 0 : Math.max(0, 1 - (shot.sec - local) / FADE)
    if (fadeEl.current) fadeEl.current.style.opacity = String(Math.min(1, Math.max(fadeIn, fadeOut)))
  })

  return null
}

// 발소리: 짧은 잡음을 저역 필터로 걸러 0.55초마다 (오디오 파일·외부 요청 없음)
function startSteps(audio, sec) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = audio.current ?? new Ctx()
    audio.current = ctx
    const len = Math.floor(ctx.sampleRate * 0.12)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3
    const t0 = ctx.currentTime + 0.3
    for (let s = 0; s * 0.55 < sec - 0.6; s++) {
      const src = ctx.createBufferSource()
      src.buffer = buf
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 700 + (s % 2) * 120
      const g = ctx.createGain()
      g.gain.value = lerp(0.18, 0.45, Math.min(1, s / 6)) // 점점 가까워짐
      src.connect(f).connect(g).connect(ctx.destination)
      src.start(t0 + s * 0.55)
    }
  } catch {
    /* 소리 못 내는 환경이면 조용히 */
  }
}
function stopSteps(audio) {
  try {
    audio.current?.close()
  } catch {
    /* 이미 닫힘 */
  }
  audio.current = null
}

function Overlay({ state, fadeRef, warmRef, onStart, onSkip }) {
  const shot = SHOTS[state.shot]
  return (
    <>
      <style>{CSS}</style>
      {/* 저녁빛 겹침: 끝난 뒤에도 천천히 사라져야 해서 재생 여부와 상관없이 항상 둠 (평소엔 opacity 0) */}
      <div ref={warmRef} className="jm-it__warm" aria-hidden="true" />
      {import.meta.env.DEV && !state.on ? (
        <button type="button" className="jm-it__test" onClick={onStart}>
          ▶ 컷신 시험
        </button>
      ) : null}
      {state.on ? (
        <div className="jm-it" onClick={onSkip} role="presentation">
          <div className="jm-it__bar jm-it__bar--top" />
          <div className="jm-it__bar jm-it__bar--bottom" />
          <div ref={fadeRef} className="jm-it__fade" />
          {shot?.lines.length ? (
            <div key={`${state.key}-${state.shot}`} className={`jm-it__lines${shot.black ? ' is-center' : ''}`} role="status" aria-live="polite">
              {shot.lines.map((l, i) => (
                <div key={i} style={{ animationDelay: `${0.4 + i * 0.6}s` }}>
                  {l}
                </div>
              ))}
            </div>
          ) : null}
          <div className="jm-it__skip">ESC · 클릭으로 건너뛰기</div>
        </div>
      ) : null}
    </>
  )
}

const CSS = `
/* 공용 HUD(.ui-root)가 z-index 16777280이라 그보다 위에 두고, 재생 중엔 HUD·조작 안내를 숨김 */
.jm-it { position: fixed; inset: 0; z-index: 2147483000; cursor: pointer; }
body.jm-it-playing .ui-root, body.jm-it-playing a[href="#/admin"] { visibility: hidden; }
/* 왼쪽 위 조작 키 안내(sg/KeyHints.jsx, GameRoot에 붙음)는 클래스가 없어 인라인 스타일로 찾음 — 남의 파일이라 고치지 않음.
   로그인해야 나타나서 로그인 전 미리보기에선 안 보였음 (11/30 지민 발견) */
body.jm-it-playing #root div[aria-hidden="true"][style*="top: 64px"][style*="z-index: 20"] { visibility: hidden; }
/* labelLayer(Scene.jsx 바깥 div) 안에서 3D 화면만 남기고 나머지(장소 이름표, 루미 길 안내 말풍선, 조작 키 안내 등)를 숨김 */
/* .game-world = R3F Canvas가 만드는 감싸는 div (className이 canvas가 아니라 이 div에 붙음) */
[data-jm-intro] > :not(.game-world) { visibility: hidden !important; }
.jm-it__warm { position: fixed; inset: 0; z-index: 2147482990; pointer-events: none; opacity: 0;
  background: linear-gradient(180deg, rgba(255,140,60,.32) 0%, rgba(255,120,60,.1) 35%, transparent 55%),
    radial-gradient(ellipse at 50% 55%, transparent 50%, rgba(20,8,0,.5) 100%); }
.jm-it__bar { position: absolute; left: 0; right: 0; height: 11vh; background: #000; }
.jm-it__bar--top { top: 0; }
.jm-it__bar--bottom { bottom: 0; }
.jm-it__fade { position: absolute; inset: 0; background: #000; opacity: 1; pointer-events: none; }
.jm-it__lines { position: absolute; left: 16px; right: 16px; bottom: calc(11vh + 28px); text-align: center;
  color: #f4ecdc; font-family: 'Noto Serif KR', 'Nanum Myeongjo', 'NanumMyeongjo', serif; font-size: clamp(15px, 2.1vw, 22px);
  line-height: 1.75; letter-spacing: .04em; text-shadow: 0 1px 6px rgba(0,0,0,.85); pointer-events: none; }
.jm-it__lines.is-center { bottom: auto; top: 50%; transform: translateY(-50%); }
.jm-it__lines > div { opacity: 0; animation: jm-it-line .8s ease-out forwards; }
@keyframes jm-it-line { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.jm-it__skip { position: absolute; right: 20px; bottom: calc(11vh - 30px); color: rgba(255,255,255,.55); font-size: 12px; pointer-events: none; }
.jm-it__test { position: fixed; left: 16px; bottom: 64px; z-index: 2147483000; padding: 8px 12px; border: 0; border-radius: 8px;
  background: rgba(20,20,30,.78); color: #fff; font-size: 13px; cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .jm-it__lines > div { animation: none; opacity: 1; } }
`

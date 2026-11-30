import { useEffect, useRef } from 'react'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { labelLayer } from '../../game/labelLayer.js'
import { lastPlayerPosition } from './hjAreas.js'
import { usePalaceSeatStore } from './palaceSeating.js'
import { useSpecialAccess } from './specialAccessStore.js'
import { useGameStore } from '../../store/gameStore.js'
import { DOCENT_FADE_MS, GUIDE_UI, LEAVE_RADIUS, localizedStop, stopToStart, useDocentTour } from './docentTour.js'
import { DOCENT_LANGS, personaFor } from './timeDocent.js'

// [3. 개발 > 프론트엔드] AI 해설사 등장 해설 (혜진 영화·드라마 구역 · 경복궁 / 경성거리)
// DocentGuideScene: 3D 해설사 (경복궁 = 한복 해설사, 경성거리 = 양복·중절모 안내원) + 머리 위 말풍선
// DocentGuideCard:  화면 아래 작은 조작 카드 (🔊 목소리 · ⏭ 다음 · ✕ 그만 · 💬 더 물어보기)

const FEET = 1.0 // 캐릭터 몸통 중심 → 발
const CHECK_SEC = 0.25
const v = new THREE.Vector3()
const cam = new THREE.Vector3()

const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra })
const SKIN = M('#f1d3b8')
const HAIR = M('#2a1d17', { roughness: 0.5 })
const LOOK = {
  palace: { skirt: M('#c43d5a'), top: M('#f3d36b'), ribbon: M('#9b1f3a') },
  gyeongseong: { suit: M('#6b4a32'), pants: M('#4a3426'), shirt: M('#f4efe4'), tie: M('#a42a2a'), hat: M('#3a2a1e') },
}
const EYE = M('#2b211b', { roughness: 0.3 })
const CHEEK = M('#f2a7a0', { roughness: 0.9 })
const RING = new THREE.MeshBasicMaterial({ color: '#ffe3a1', transparent: true, opacity: 0.8, depthWrite: false })

const GEO = {
  head: new THREE.SphereGeometry(0.13, 20, 16),
  hand: new THREE.SphereGeometry(0.045, 10, 8),
  arm: new THREE.CylinderGeometry(0.045, 0.04, 0.46, 10),
  skirt: new THREE.CylinderGeometry(0.17, 0.42, 0.98, 20),
  top: new THREE.CylinderGeometry(0.15, 0.19, 0.34, 16),
  torso: new THREE.CylinderGeometry(0.17, 0.18, 0.6, 16),
  leg: new THREE.CylinderGeometry(0.07, 0.065, 0.82, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  brim: new THREE.CylinderGeometry(0.22, 0.22, 0.02, 20),
  crown: new THREE.CylinderGeometry(0.12, 0.135, 0.13, 16),
  bun: new THREE.SphereGeometry(0.075, 12, 10),
  ring: new THREE.RingGeometry(0.45, 0.62, 40),
  eye: new THREE.SphereGeometry(0.018, 10, 8),
  cheek: new THREE.SphereGeometry(0.022, 10, 8),
  smile: new THREE.TorusGeometry(0.035, 0.007, 6, 16, Math.PI),
  hairCap: new THREE.SphereGeometry(0.138, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
}

/** 웃는 얼굴 (눈 · 볼 · 입) — y = 머리 가운데 높이 */
function Face({ y }) {
  return (
    <group position={[0, y, 0.12]}>
      {[-1, 1].map((s) => <mesh key={`e${s}`} geometry={GEO.eye} material={EYE} position={[s * 0.045, 0.02, 0]} />)}
      {[-1, 1].map((s) => <mesh key={`c${s}`} geometry={GEO.cheek} material={CHEEK} position={[s * 0.075, -0.02, -0.012]} scale={[1, 0.6, 0.4]} />)}
      <mesh geometry={GEO.smile} material={EYE} position={[0, -0.03, 0.002]} rotation-z={Math.PI} />
    </group>
  )
}

function Arm({ side, material, armRef }) {
  return (
    <group ref={armRef} position={[side * 0.2, 1.24, 0]}>
      <mesh geometry={GEO.arm} material={material} position={[0, -0.22, 0]} />
      <mesh geometry={GEO.hand} material={SKIN} position={[0, -0.47, 0]} />
    </group>
  )
}

/** 해설사 모습 (앞 = +z) */
function Figure({ area, armRef }) {
  if (area === 'gyeongseong') {
    const L = LOOK.gyeongseong
    return (
      <group>
        {[-1, 1].map((s) => <mesh key={s} geometry={GEO.leg} material={L.pants} position={[s * 0.08, 0.41, 0]} />)}
        <mesh geometry={GEO.torso} material={L.suit} position={[0, 1.08, 0]} />
        <mesh geometry={GEO.box} material={L.shirt} position={[0, 1.2, 0.15]} scale={[0.12, 0.3, 0.05]} />
        <mesh geometry={GEO.box} material={L.tie} position={[0, 1.17, 0.18]} scale={[0.04, 0.24, 0.02]} />
        <Arm side={-1} material={L.suit} />
        <Arm side={1} material={L.suit} armRef={armRef} />
        <mesh geometry={GEO.head} material={SKIN} position={[0, 1.52, 0]} />
        <Face y={1.52} />
        <mesh geometry={GEO.brim} material={L.hat} position={[0, 1.62, 0]} />
        <mesh geometry={GEO.crown} material={L.hat} position={[0, 1.69, 0]} />
      </group>
    )
  }
  const L = LOOK.palace
  return (
    <group>
      <mesh geometry={GEO.skirt} material={L.skirt} position={[0, 0.49, 0]} />
      <mesh geometry={GEO.top} material={L.top} position={[0, 1.13, 0]} />
      <mesh geometry={GEO.box} material={L.ribbon} position={[0.05, 1.06, 0.17]} rotation-z={0.3} scale={[0.04, 0.24, 0.02]} />
      <Arm side={-1} material={L.top} />
      <Arm side={1} material={L.top} armRef={armRef} />
      <mesh geometry={GEO.head} material={SKIN} position={[0, 1.44, 0]} />
      <mesh geometry={GEO.hairCap} material={HAIR} position={[0, 1.455, -0.01]} rotation-x={-0.35} />
      <Face y={1.44} />
      <mesh geometry={GEO.bun} material={HAIR} position={[0, 1.4, -0.15]} />
    </group>
  )
}

export function DocentGuideScene() {
  const camera = useThree((s) => s.camera)
  const active = useDocentTour((s) => s.active)
  const lang = useDocentTour((s) => s.lang)
  const root = useRef(null)
  const body = useRef(null)
  const arm = useRef(null)
  const ring = useRef(null)
  const acc = useRef(0)

  useFrame(({ clock }, delta) => {
    // 가까이 왔는지 확인 (0.25초마다)
    acc.current += delta
    if (acc.current >= CHECK_SEC) {
      acc.current = 0
      const tour = useDocentTour.getState()
      const p = lastPlayerPosition()
      const a = tour.active
      if (p && a && !a.leavingAt && Math.hypot(p.x - a.pos[0], p.z - a.pos[2]) > LEAVE_RADIUS) tour.end()
      const busy = useGameStore.getState().inputLocked || useSpecialAccess.getState().panel || usePalaceSeatStore.getState().seated?.vehicle
      // [11/30] 가까이 가면 캡슐만 보여 주고(near), 해설사는 캡슐을 눌렀을 때만 나와요
      tour.setNear(p && !busy && !tour.chatOpen ? stopToStart(p.x, p.z) : null)
    }
    // 캡슐을 눌렀으면 바로 세워요 (0.25초 기다리지 않게)
    const tour = useDocentTour.getState()
    const stop = tour.near
    const p = tour.callRequested && !tour.active && stop ? lastPlayerPosition() : null
    if (p) {
      // 건물 앞 자리(stop.pos) 옆에 서요 — 내 옆에 서면 건물로 걸어가는 길을 막았어요
      // 카메라 기준 오른쪽으로 2m 비켜, 건물 입구를 가리지 않고 화면엔 보여요
      camera.getWorldDirection(cam)
      v.set(cam.x, 0, cam.z)
      if (v.lengthSq() < 1e-4) v.set(stop.pos[0] - p.x, 0, stop.pos[2] - p.z)
      v.normalize()
      const x = stop.pos[0] - v.z * 2.0
      const z = stop.pos[2] + v.x * 2.0
      tour.start(stop, [x, p.y - FEET, z], Math.atan2(p.x - x, p.z - z))
    }
    // 움직임: 나타나기(통통) · 사라지기 · 말할 때 손짓 · 발밑 빛 고리
    const a = useDocentTour.getState().active
    const g = root.current
    if (!g || !a) return
    const now = performance.now()
    const t = clock.elapsedTime
    const appear = Math.min(1, (now - a.startedAt) / 600)
    const leave = a.leavingAt ? Math.min(1, (now - a.leavingAt) / DOCENT_FADE_MS) : 0
    const back = appear < 1 ? 1 + 2.2 * Math.pow(appear - 1, 3) + 1.2 * Math.pow(appear - 1, 2) : 1 // easeOutBack
    g.scale.setScalar(Math.max(0.001, back * (1 - leave)))
    if (body.current) body.current.position.y = Math.sin(t * 2.2) * 0.015
    const speaking = a.idx < a.lines.length && !a.leavingAt
    if (arm.current) {
      arm.current.rotation.x = speaking ? -0.5 - Math.sin(t * 3.1) * 0.25 : -0.1
      arm.current.rotation.z = speaking ? 0.25 + Math.sin(t * 2.3) * 0.12 : 0.05
    }
    if (ring.current) {
      ring.current.material.opacity = 0.8 * (1 - appear) + 0.25 * (1 - leave) * appear
      ring.current.scale.setScalar(1 + (1 - appear) * 0.6)
    }
  })

  useEffect(() => {
    const close = (e) => e.key === 'Escape' && useDocentTour.getState().active && useDocentTour.getState().end()
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  if (!active) return null
  const persona = personaFor(active.stop.area)
  const loc = localizedStop(active.stop, lang)
  const line = loc.lines[active.idx]
  return (
    <group ref={root} position={active.pos} rotation-y={active.yaw}>
      <mesh ref={ring} geometry={GEO.ring} material={RING} rotation-x={-Math.PI / 2} position={[0, 0.04, 0]} />
      <group ref={body}>
        <Figure area={active.stop.area} armRef={arm} />
      </group>
      <Html portal={labelLayer} position={[0, 1.95, 0]} center zIndexRange={[40, 20]}>
        <div className={`hj-guide-bubble${active.leavingAt ? ' is-leaving' : ''}`}>
          <span className="hj-guide-bubble__who">{persona.icon} {persona.name[lang] ?? persona.name.easy}</span>
          <p key={`${lang}${active.idx}`}>{line ?? (GUIDE_UI[lang] ?? GUIDE_UI.easy).bubbleDone(loc.name)}</p>
        </div>
      </Html>
    </group>
  )
}

// 읽어 줄 때 이모지·따옴표는 빼요
const speakable = (text) => text.replace(/[\p{Extended_Pictographic}️"]/gu, '').trim()

/** 화면 아래 조작 카드 + 목소리 · 자동 넘김 */
export function DocentGuideCard() {
  const active = useDocentTour((s) => s.active)
  const muted = useDocentTour((s) => s.muted)
  const lang = useDocentTour((s) => s.lang)
  const near = useDocentTour((s) => s.near)
  const idx = active?.idx
  const loc = active ? localizedStop(active.stop, lang) : null
  const lines = loc?.lines
  const leaving = Boolean(active?.leavingAt)
  const key = active ? `${active.stop.id}:${active.startedAt}:${idx}` : ''

  // 한 줄씩: 목소리로 읽고 끝나면 다음 줄 (목소리를 끄면 글 길이만큼 기다렸다가)
  useEffect(() => {
    if (!active || leaving) return undefined
    const tour = useDocentTour.getState()
    if (idx >= lines.length) {
      const id = setTimeout(() => useDocentTour.getState().end(), 12000) // 끝나고 12초 뒤 인사하고 사라져요
      return () => clearTimeout(id)
    }
    const line = lines[idx]
    let done = false
    // 목소리가 없거나 바로 끝나도 글을 읽을 시간은 꼭 줘요 (한 줄 최소 3초 · 글자당 0.12초)
    const readUntil = performance.now() + Math.max(3000, line.length * 120)
    let wait
    const advance = () => {
      if (done) return
      done = true
      wait = setTimeout(() => {
        const a = useDocentTour.getState().active
        if (a && `${a.stop.id}:${a.startedAt}:${a.idx}` === key) tour.next()
      }, Math.max(650, readUntil - performance.now()))
    }
    const synth = globalThis.speechSynthesis
    const canSpeak = !muted && synth && typeof SpeechSynthesisUtterance !== 'undefined'
    let safety
    if (canSpeak) {
      synth.cancel()
      const u = new SpeechSynthesisUtterance(speakable(line))
      u.lang = DOCENT_LANGS.find((l) => l.id === lang)?.speech ?? 'ko-KR'
      u.onend = advance
      u.onerror = advance
      synth.speak(u)
      safety = setTimeout(advance, 3000 + line.length * 230) // 목소리가 끝 신호를 못 줄 때를 대비
    } else {
      safety = setTimeout(advance, Math.max(2800, line.length * 120))
    }
    return () => {
      done = true
      clearTimeout(safety)
      clearTimeout(wait)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, muted, leaving, lang])

  useEffect(() => () => globalThis.speechSynthesis?.cancel(), [])

  if (!active || leaving) {
    // [11/30] 해설 자리 가까이 오면 [AI 해설사] 캡슐 — 누르면 해설사가 나와서 해설해요
    if (!near || (active && !leaving)) return null
    const np = personaFor(near.area)
    const nu = GUIDE_UI[lang] ?? GUIDE_UI.easy
    return (
      <button type="button" className="hj-guide-capsule ui-interactive" onClick={() => useDocentTour.getState().call()}>
        <span className="hj-guide-capsule__icon" aria-hidden="true">{np.icon}</span>
        <span className="hj-guide-capsule__text">
          <strong>{nu.call}</strong>
          <small>{localizedStop(near, lang).name}</small>
        </span>
      </button>
    )
  }
  const tour = useDocentTour.getState()
  const persona = personaFor(active.stop.area)
  const finished = idx >= lines.length
  const U = GUIDE_UI[lang] ?? GUIDE_UI.easy
  const who = persona.name[lang] ?? persona.name.easy
  return (
    <div className="hj-guide-card ui-interactive" role="region" aria-label={`${who} · ${loc.name}`}>
      <div className="hj-guide-card__head">
        <span className="hj-guide-card__icon" aria-hidden="true">{persona.icon}</span>
        <div className="hj-guide-card__text">
          <strong>{who} · {loc.name}</strong>
          <span className="hj-guide-card__progress">{finished ? U.end : `${idx + 1} / ${lines.length}`}</span>
        </div>
        <div className="hj-guide-card__actions">
          {!finished && (
            <>
              <button type="button" onClick={() => tour.setMuted(!muted)} aria-label={muted ? U.muteOn : U.muteOff} title={muted ? U.muteOn : U.muteOff}>
                {muted ? '🔇' : '🔊'}
              </button>
              <button type="button" onClick={() => tour.next()} aria-label={U.next} title={U.next}>⏭</button>
            </>
          )}
          <button type="button" className="is-primary" onClick={() => tour.openChat()}>{U.more}</button>
          <button type="button" onClick={() => tour.end()} aria-label={U.stop} title={U.stop}>✕</button>
        </div>
      </div>
      {/* [11/30] 지금 해설하는 말을 큰 자막으로 (말풍선이 화면 밖이어도 한눈에 보이게) */}
      <p className="hj-guide-card__line" key={`${lang}${idx}`} aria-live="polite">
        {finished ? U.done(loc.name) : lines[idx]}
      </p>
      {/* 해설 언어 고르기 (채팅 탭과 같은 언어) */}
      <div className="hj-guide-card__langs" role="group" aria-label={U.lang}>
        {DOCENT_LANGS.map((l) => (
          <button key={l.id} type="button" aria-pressed={lang === l.id} className={lang === l.id ? 'is-on' : ''} onClick={() => tour.setLang(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
    </div>
  )
}

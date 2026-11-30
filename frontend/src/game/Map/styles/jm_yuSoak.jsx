import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useGameStore } from '../../../store/gameStore.js'
import { findPlayer } from '../../Player/findPlayer.js'
import { sendHj, useRealtimeStore } from '../../multiplayer/realtimeStore.js'
import { useRemoteSeats } from '../../../components/movieZone/hjSync.js'
import { useYuHerb, HERBS } from './jm_yuBath.jsx'

// ── (11/30 지민 요청) 여관 1층 큰 탕에서 E로 온천 즐기기 ──
// 탕(타원 6개) 안에 들어가 E → 탕 바닥에 앉아 어깨까지 물에 잠김 (카메라는 탕 가운데 쪽) → E 또는 ESC로 일어남
// 효과(지민 고름): 머리에 접은 수건 + 볼 발그레 / 화면 가장자리 김 서림(내 화면만) / 몸 둘레 물결·거품 + 첨벙·잔잔한 물소리(내 화면만)
// 멀티: 앉는 동안 hj.sit(좌석 'jmbath.<탕 번호>')을 보냄 → 다른 화면의 RemotePlayer가 그 사람을 앉은 자세로 내려 그림(혜진 님 형식 그대로),
//       수건·볼·물결은 이 파일이 그 사람 자리에 그려 줌 (공용 RemotePlayer·서버는 고치지 않음)
// 좌표: jm_yutoya.jsx YuHallBaths 그룹 안 (그룹 원점 높이 = 1층 바닥). HB.tubs = [[x, z, rx, rz]], 물 높이 HB.water

const SOAK_PANEL = 'jm_soak'
const SEAT_PREFIX = 'jmbath.'
const HIP_Y = 0.08 // 탕 바닥 위 골반 높이 (앉았을 때)
const BODY_H = 1 - HIP_Y // 몸통 중심(바닥 + 1) - 골반 → hj.sit h (RemotePlayer가 모델을 이만큼 내림)
const SOAK_TIME = 0.6
const ease = (t) => t * t * (3 - 2 * t)
const isTyping = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const findModel = (player) => player?.getObjectByName('player-character-model') ?? null

// 탕 안인지: 타원 안쪽 85% + 높이가 탕 바닥 근처
function tubAt(tubs, x, y, z) {
  if (y < -0.5 || y > 1.8) return -1
  for (let i = 0; i < tubs.length; i++) {
    const [tx, tz, rx, rz] = tubs[i]
    if (((x - tx) / rx) ** 2 + ((z - tz) / rz) ** 2 < 0.72) return i
  }
  return -1
}

// ── 소리 (내 화면만): 들어갈 때 첨벙 + 앉아 있는 동안 잔잔한 물소리 ──
let audio = null
let loop = null
function ctx() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)()
  if (audio.state === 'suspended') audio.resume()
  return audio
}
function noiseBuffer(a, sec) {
  const b = a.createBuffer(1, a.sampleRate * sec, a.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}
function splash() {
  try {
    const a = ctx()
    const t = a.currentTime
    const src = a.createBufferSource()
    src.buffer = noiseBuffer(a, 0.7)
    const f = a.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(2600, t)
    f.frequency.exponentialRampToValueAtTime(400, t + 0.6)
    const g = a.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65)
    src.connect(f).connect(g).connect(a.destination)
    src.start(t)
  } catch {
    // 소리 없이
  }
}
function startLoop() {
  try {
    if (loop) return
    const a = ctx()
    const src = a.createBufferSource()
    src.buffer = noiseBuffer(a, 3)
    src.loop = true
    const f = a.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 700
    f.Q.value = 0.6
    const g = a.createGain()
    g.gain.value = 0
    g.gain.setTargetAtTime(0.035, a.currentTime, 0.8)
    // 물이 찰랑이는 느낌: 소리 크기를 천천히 오르내림
    const lfo = a.createOscillator()
    lfo.frequency.value = 0.35
    const lg = a.createGain()
    lg.gain.value = 0.015
    lfo.connect(lg).connect(g.gain)
    src.connect(f).connect(g).connect(a.destination)
    src.start()
    lfo.start()
    loop = { src, lfo, g, a }
  } catch {
    loop = null
  }
}
function stopLoop() {
  if (!loop) return
  const { src, lfo, g, a } = loop
  loop = null
  try {
    g.gain.setTargetAtTime(0, a.currentTime, 0.3)
    src.stop(a.currentTime + 1.2)
    lfo.stop(a.currentTime + 1.2)
  } catch {
    // 이미 멈춤
  }
}

// ── 수건 + 볼 (머리 기준) ──
const TOWEL = new THREE.MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.95 })
const TOWEL_LINE = new THREE.MeshStandardMaterial({ color: '#7fb3c9', roughness: 0.9 })
const BLUSH = new THREE.MeshBasicMaterial({ color: '#ff8fa0', transparent: true, opacity: 0.55, depthWrite: false })
const DISC = new THREE.CircleGeometry(1, 16)
const GUESS = { top: 0.22, cheekY: 0.05, cheekZ: [0.09, 0.09] } // 모델을 못 찾았을 때 어림값

// 그룹 원점 = 머리 뼈, +z = 얼굴 앞. 수건(userData.towel)은 머리카락 꼭대기로, 볼(userData.cheek)은 얼굴 면에 — headShape로 잰 자리에 놓음
function HeadDeco({ refObj }) {
  return (
    <group ref={refObj} visible={false}>
      {/* 접은 수건: 납작한 네모 두 겹 + 파란 줄 */}
      <group userData={{ towel: true }}>
        <mesh material={TOWEL} position={[0, 0.025, 0]}>
          <boxGeometry args={[0.29, 0.05, 0.21]} />
        </mesh>
        <mesh material={TOWEL} position={[0, 0.06, 0]}>
          <boxGeometry args={[0.27, 0.03, 0.19]} />
        </mesh>
        <mesh material={TOWEL_LINE} position={[0, 0.0455, 0]}>
          <boxGeometry args={[0.292, 0.006, 0.03]} />
        </mesh>
      </group>
      {/* 볼 발그레 */}
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={DISC} material={BLUSH} userData={{ cheek: s }} rotation={[0, s * 0.3, 0]} scale={0.024} />
      ))}
    </group>
  )
}

// 머리 모양 재기 (캐릭터마다 머리카락·얼굴 크기가 달라서 모델에 광선을 쏴 한 번 재 둠, 모델에 저장)
//   top = 머리 뼈 → 머리카락 꼭대기, cheekY = 볼 높이, cheekZ = [왼쪽, 오른쪽] 볼 면이 머리 뼈보다 얼마나 앞인지
const rc = new THREE.Raycaster()
const DOWN = new THREE.Vector3(0, -1, 0)
const probe = new THREE.Vector3()
const fwd = new THREE.Vector3()
const side = new THREE.Vector3()
const back = new THREE.Vector3()
function headShape(model, head, yaw) {
  if (model.userData.jmHead) return model.userData.jmHead
  const meshes = []
  model.traverse((o) => o.isMesh && meshes.push(o))
  head.getWorldPosition(probe)
  const hx = probe.x
  const hy = probe.y
  const hz = probe.z
  probe.y += 1
  rc.set(probe, DOWN)
  rc.far = 1.2
  const hit = rc.intersectObjects(meshes, false)[0]
  const top = hit ? Math.min(0.4, Math.max(0.08, hit.point.y - hy)) : 0.2
  const cheekY = top * 0.22
  fwd.set(Math.sin(yaw), 0, Math.cos(yaw))
  side.set(Math.cos(yaw), 0, -Math.sin(yaw))
  back.copy(fwd).negate()
  const cheekZ = [-1, 1].map((s) => {
    probe.set(hx, hy + cheekY, hz).addScaledVector(fwd, 0.6).addScaledVector(side, s * 0.055)
    rc.set(probe, back)
    rc.far = 0.7
    const h = rc.intersectObjects(meshes, false)[0]
    return h ? Math.max(0.02, 0.6 - h.distance) : 0.09
  })
  model.userData.jmHead = { top, cheekY, cheekZ }
  return model.userData.jmHead
}

// ── 물결 고리 + 거품 (앉은 사람 둘레) ──
const RING_GEO = new THREE.RingGeometry(0.9, 1, 32)
const BUBBLE_GEO = new THREE.SphereGeometry(1, 8, 6)
const BUBBLE_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, roughness: 0.2 })
function Ripples({ refObj }) {
  const mats = useMemo(() => [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })), [])
  return (
    <group ref={refObj} visible={false}>
      {mats.map((m, i) => (
        <mesh key={i} geometry={RING_GEO} material={m} rotation={[-Math.PI / 2, 0, 0]} userData={{ ring: i }} />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={`b${i}`} geometry={BUBBLE_GEO} material={BUBBLE_MAT} userData={{ bubble: i }} scale={0.0001} />
      ))}
    </group>
  )
}
function animateRipples(g, t, seed) {
  for (const c of g.children) {
    if (c.userData.ring !== undefined) {
      const k = (t * 0.45 + c.userData.ring / 3 + seed) % 1
      const r = 0.35 + k * 0.9
      c.scale.set(r, r, r)
      c.material.opacity = 0.45 * (1 - k)
    } else if (c.userData.bubble !== undefined) {
      const i = c.userData.bubble
      const k = (t * 0.6 + i * 0.37 + seed) % 1
      const a = i * 2.1 + seed * 6
      const d = 0.25 + ((i * 0.53) % 0.3)
      c.position.set(Math.cos(a) * d, 0.01 + k * 0.05, Math.sin(a) * d)
      const s = k < 0.85 ? 0.012 + k * 0.022 : 0.0001 // 커지다가 톡 터짐
      c.scale.setScalar(s)
    }
  }
}

export function JmYuSoak({ HB }) {
  const tubs = HB.tubs
  const water = HB.water ?? 0.4
  const scene = useThree((s) => s.scene)
  const getState = useThree((s) => s.get)
  const group = useRef(null)
  const deco = useRef(null)
  const ripple = useRef(null)
  const remoteDeco = useRef([])
  const remoteRipple = useRef([])
  const [tub, setTub] = useState(-1) // 지금 서 있는 탕 (안내용)
  const [soaking, setSoaking] = useState(false)
  const tubRef = useRef(-1)
  const st = useRef({ phase: null, t: 0, from: 0, model: null, saved: null, tub: -1, x: 0, z: 0, yaw: 0 })
  const tmp = useMemo(() => ({ me: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), inv: new THREE.Matrix4(), p: new THREE.Vector3(), lq: new THREE.Quaternion(), s: new THREE.Vector3(), e: new THREE.Euler(), head: new THREE.Vector3() }), [])
  // 다른 사람 중 탕에 앉은 사람 (hj.sit 좌석이 'jmbath.'로 시작)
  const remoteSeats = useRemoteSeats((s) => s.seats)
  const soakers = useMemo(() => Object.entries(remoteSeats).filter(([, s]) => typeof s?.seat === 'string' && s.seat.startsWith(SEAT_PREFIX)).map(([id, s]) => ({ id, ...s })), [remoteSeats])

  function sitDown() {
    const s = st.current
    const player = findPlayer(scene)
    if (!player || !group.current || tubRef.current < 0) return
    const model = findModel(player)
    if (model && !s.model) {
      s.model = model
      s.saved = { p: model.position.clone(), q: model.quaternion.clone(), s: model.scale.clone() }
    }
    s.tub = tubRef.current
    player.getWorldPosition(tmp.me)
    group.current.worldToLocal(tmp.me)
    s.x = tmp.me.x
    s.z = tmp.me.z
    // 탕 가운데 쪽을 바라봄 (그룹이 돌아 있어도 맞게 월드 방향으로)
    const [tx, tz] = tubs[s.tub]
    const dx = tx - s.x
    const dz = tz - s.z
    const len = Math.hypot(dx, dz)
    group.current.getWorldQuaternion(tmp.q)
    tmp.w.set(len > 0.2 ? dx / len : 0, 0, len > 0.2 ? dz / len : 1).applyQuaternion(tmp.q)
    s.yaw = Math.atan2(tmp.w.x, tmp.w.z)
    s.from = s.model?.userData.seatProgress ?? 0
    s.phase = 'sitting'
    s.t = 0
    const controls = getState().controls
    if (controls?.rotateTo) controls.rotateTo(Math.atan2(-tmp.w.x, -tmp.w.z), 1.15, true)
    // 카메라를 가까이 (일어나면 원래 거리로)
    if (controls?.dollyTo) {
      // controls.distance는 벽 때문에 당겨진 거리라 getSpherical(사용자가 휠로 정한 거리)을 기억 (FollowCamera.jsx와 같은 이유)
      s.dist = controls.getSpherical(new THREE.Spherical()).radius
      controls.dollyTo(Math.max(controls.minDistance ?? 0, 3.2), true)
    }
    splash()
    startLoop()
    sendHj({ t: 'hj.sit', seat: `${SEAT_PREFIX}${s.tub}`, h: BODY_H, r: Math.round(s.yaw * 1000) / 1000 })
  }
  function standUp() {
    const s = st.current
    if (!s.phase) return
    s.from = s.model?.userData.seatProgress ?? 0
    s.phase = 'standing'
    s.t = 0
    const controls = getState().controls
    if (controls?.dollyTo && Number.isFinite(s.dist)) controls.dollyTo(s.dist, true)
    stopLoop()
    splash()
    sendHj({ t: 'hj.sit', seat: null })
  }
  function restoreModel() {
    const s = st.current
    if (s.model && s.saved) {
      s.model.userData.seatProgress = 0
      s.model.position.copy(s.saved.p)
      s.model.quaternion.copy(s.saved.q)
      s.model.scale.copy(s.saved.s)
    }
    s.model = null
    s.saved = null
    s.phase = null
  }

  // E: 탕 안이면 앉기 / 앉아 있으면 일어나기
  useEffect(() => {
    const down = (e) => {
      if (e.code !== 'KeyE' || e.repeat || isTyping(e.target)) return
      const game = useGameStore.getState()
      if (game.openPanel?.type === SOAK_PANEL) {
        game.close()
        return
      }
      if (tubRef.current < 0 || game.openPanel || game.nearbyPlaceId || game.inputLocked) return
      game.open({ type: SOAK_PANEL, placeId: SOAK_PANEL })
      setSoaking(true)
      sitDown()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
    // sitDown은 ref만 씀
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // 패널이 닫히면(ESC·E·다른 곳에서 닫음) 일어남
  useEffect(
    () =>
      useGameStore.subscribe((state) => {
        if (st.current.phase === 'sitting' && state.openPanel?.type !== SOAK_PANEL) {
          setSoaking(false)
          standUp()
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // 화면을 떠나면 원래대로 + 서버에도 일어났다고
  useEffect(
    () => () => {
      if (st.current.phase) sendHj({ t: 'hj.sit', seat: null })
      stopLoop()
      restoreModel()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useFrame(({ clock }, delta) => {
    const g = group.current
    if (!g) return
    const t = clock.elapsedTime
    const s = st.current
    const player = findPlayer(scene)

    // 탕 안인지 (안내)
    if (player && !s.phase) {
      player.getWorldPosition(tmp.me)
      g.worldToLocal(tmp.me)
      const i = tubAt(tubs, tmp.me.x, tmp.me.y, tmp.me.z)
      if (i !== tubRef.current) {
        tubRef.current = i
        setTub(i)
      }
    }

    // 앉기/일어나기: 모델을 탕 바닥 자리로 (벤치 jm_bench.jsx와 같은 방식, 몸 캡슐은 그대로)
    if (s.phase === 'sitting' && !s.model) {
      const model = findModel(player)
      if (model) {
        s.model = model
        s.saved = { p: model.position.clone(), q: model.quaternion.clone(), s: model.scale.clone() }
      }
    }
    if (s.phase && s.model?.parent) {
      s.t = Math.min(1, s.t + delta / SOAK_TIME)
      const k = s.phase === 'sitting' ? s.from + (1 - s.from) * ease(s.t) : s.from * (1 - ease(s.t))
      s.model.userData.seatProgress = k
      g.localToWorld(tmp.p.set(s.x, HIP_Y - (s.model.userData.seatHipHeight ?? 0.45), s.z))
      tmp.lq.setFromEuler(tmp.e.set(0, s.yaw, 0, 'YXZ'))
      tmp.m.compose(tmp.p, tmp.lq, tmp.s.set(1, 1, 1))
      s.model.parent.updateWorldMatrix(true, false)
      tmp.inv.copy(s.model.parent.matrixWorld).invert()
      tmp.m.premultiply(tmp.inv)
      tmp.m.decompose(tmp.p, tmp.lq, tmp.s)
      s.model.position.lerpVectors(s.saved.p, tmp.p, k)
      s.model.quaternion.slerpQuaternions(s.saved.q, tmp.lq, k)
      s.model.scale.lerpVectors(s.saved.s, tmp.s, k)
      if (s.phase === 'standing' && s.t >= 1) restoreModel()
    } else if (s.phase === 'standing') restoreModel()

    // 내 수건·볼: 머리 뼈 위 (앉는 동작이 반쯤 넘으면 보임)
    const k = s.model?.userData.seatProgress ?? 0
    const d = deco.current
    if (d) {
      const head = s.model?.getObjectByName('Head')
      d.visible = Boolean(head) && s.phase === 'sitting' && k > 0.97
      if (d.visible) {
        head.getWorldPosition(tmp.head)
        placeHead(d, tmp.head, s.yaw, headShape(s.model, head, s.yaw))
      }
    }
    // 내 물결·거품: 물 높이에서 몸 둘레
    const r = ripple.current
    if (r) {
      r.visible = s.phase === 'sitting' && k > 0.7
      if (r.visible) {
        r.position.set(s.x, water + 0.012, s.z)
        animateRipples(r, t, 0)
      }
    }

    // 다른 사람: 받은 위치(몸통 중심)에서 수건·물결 자리 계산 (RemotePlayer 모델의 머리 뼈가 있으면 그걸 씀)
    const peers = useRealtimeStore.getState().peers
    soakers.forEach((p, i) => {
      const rd = remoteDeco.current[i]
      const rr = remoteRipple.current[i]
      const state = peers[p.id]?.state
      if (!rd || !rr) return
      if (!state) {
        rd.visible = false
        rr.visible = false
        return
      }
      const yaw = Number.isFinite(p.r) ? p.r : state[3]
      const body = scene.getObjectByName(`remote-player-${p.id}`)
      const head = body?.getObjectByName('Head')
      let shape = GUESS
      if (head) {
        head.getWorldPosition(tmp.head)
        // 앉은 자세가 다 잡힌 뒤에 재야 맞음 (RemotePlayer가 Sit으로 바꾸는 데 잠깐 걸림)
        const model = body.getObjectByName('player-character-model') ?? head.parent
        shape = (p.since ??= t) && t - p.since > 0.6 ? headShape(model, head, yaw) : model.userData.jmHead ?? GUESS
      } else tmp.head.set(state[0], state[1] - (p.h ?? BODY_H) + 0.55, state[2])
      rd.visible = true
      placeHead(rd, tmp.head, yaw, shape)
      tmp.w.set(state[0], 0, state[2])
      g.worldToLocal(tmp.w)
      rr.visible = true
      rr.position.set(tmp.w.x, water + 0.012, tmp.w.z)
      animateRipples(rr, t, (i * 0.31) % 1)
    })
  })

  // 머리 뼈 자리·얼굴 방향에 맞추고, 수건은 머리카락 꼭대기·볼은 얼굴 면에 (shape = headShape로 잰 값)
  function placeHead(obj, headWorld, yaw, shape) {
    obj.parent.updateWorldMatrix(true, false)
    tmp.w.copy(headWorld)
    obj.parent.worldToLocal(tmp.w)
    obj.position.copy(tmp.w)
    obj.parent.getWorldQuaternion(tmp.q)
    tmp.lq.setFromEuler(tmp.e.set(0, yaw, 0, 'YXZ'))
    obj.quaternion.copy(tmp.q.invert().multiply(tmp.lq))
    for (const c of obj.children) {
      if (c.userData.towel) c.position.set(0, shape.top - 0.075, -0.01) // 머리카락에 살짝 묻히게 (가운데가 제일 높아서)
      else if (c.userData.cheek) c.position.set(c.userData.cheek * 0.055, shape.cheekY, shape.cheekZ[c.userData.cheek < 0 ? 0 : 1] + 0.004)
    }
  }

  const herb = useYuHerb((h) => h.i)
  const busy = useGameStore((gs) => Boolean(gs.nearbyPlaceId) || (Boolean(gs.openPanel) && gs.openPanel.type !== SOAK_PANEL))
  return (
    // noMerge: 정적 부품 합치기(jm_perf.jsx)에서 빼기 — 수건·물결은 매 프레임 움직임
    <group ref={group} userData={{ noMerge: true }}>
      <HeadDeco refObj={deco} />
      <Ripples refObj={ripple} />
      {soakers.map((p, i) => (
        <group key={p.id}>
          <HeadDeco refObj={(el) => (remoteDeco.current[i] = el)} />
          <Ripples refObj={(el) => (remoteRipple.current[i] = el)} />
        </group>
      ))}
      {(soaking || (tub >= 0 && !busy)) && <SoakHud soaking={soaking} herb={HERBS[herb]?.name} />}
    </group>
  )
}

// 안내 칩 + 김 서림 (화면 전체, 마우스는 통과)
function SoakHud({ soaking, herb }) {
  const size = useThree((s) => s.size)
  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, pointerEvents: 'none' }}>
        <style>{STEAM_CSS}</style>
        {soaking && (
          <div className="jm-soak-steam">
            <div className="jm-soak-puff a" />
            <div className="jm-soak-puff b" />
            <div className="jm-soak-puff c" />
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 72, display: 'flex', justifyContent: 'center' }}>
          <div style={chip}>
            <kbd style={kbd}>E</kbd> {soaking ? '일어나기' : '온천 즐기기'}
            <span style={{ opacity: 0.75 }}>{soaking ? ` · ${herb ?? '맑은 탕'}에서 몸을 녹이는 중… · ESC도 가능` : ` · 지금 ${herb ?? '맑은 탕'}`}</span>
          </div>
        </div>
      </div>
    </Html>
  )
}
const chip = { padding: '6px 12px', borderRadius: 999, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 13 }
const kbd = { padding: '0 5px', borderRadius: 4, background: '#fff', color: '#111', fontSize: 11, fontWeight: 700 }
// 가장자리가 뽀얗게 흐려지고(김 서림) 따뜻한 빛이 돌며 천천히 숨 쉬듯 짙어졌다 옅어짐 + 김 덩어리 셋이 위로 흘러감
const STEAM_CSS = `
.jm-soak-steam{position:absolute;inset:0;overflow:hidden;animation:jmSoakIn 1.6s ease-out both}
.jm-soak-steam::before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 50% 55%,rgba(255,236,214,0) 42%,rgba(255,240,226,.5) 74%,rgba(255,248,240,.82) 100%);animation:jmSoakBreath 6s ease-in-out infinite}
.jm-soak-steam::after{content:'';position:absolute;inset:0;background:rgba(255,190,150,.09)}
.jm-soak-puff{position:absolute;width:46vmax;height:30vmax;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.34),rgba(255,255,255,0));filter:blur(6px);animation:jmSoakRise 12s linear infinite}
.jm-soak-puff.a{left:-12vmax;bottom:-18vmax}
.jm-soak-puff.b{right:-14vmax;bottom:-22vmax;animation-delay:-4s;animation-duration:14s}
.jm-soak-puff.c{left:30%;bottom:-26vmax;animation-delay:-8s;animation-duration:16s;opacity:.7}
@keyframes jmSoakIn{from{opacity:0}to{opacity:1}}
@keyframes jmSoakBreath{0%,100%{opacity:.75}50%{opacity:1}}
@keyframes jmSoakRise{0%{transform:translateY(0) scale(1);opacity:0}15%{opacity:1}100%{transform:translateY(-120vh) scale(1.4);opacity:0}}
`

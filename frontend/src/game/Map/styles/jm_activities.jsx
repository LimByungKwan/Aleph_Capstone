import { useEffect, useMemo, useRef } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useGameStore } from '../../../store/gameStore.js'
import { useUiStore } from '../../../components/movieZone/uiStore.js'
import { RAIN_WAIT, SHOOT_GOAL, useJmActivity } from './jm_activityStore.js'
import { findPlayer } from '../../Player/findPlayer.js'

// 애니메이션 구역(JM) 체험: 농구 슛. 담당: 지민
//
// 골대(jmHoop) 앞 코트에서 E → 슛 모드 (캐릭터 멈춤) → Space 꾹 눌러 힘 조절 → 떼면 슛 → ESC로 나감
// SHOOT_GOAL골 넣으면 체험 완료.
//
// 왜 물리 엔진(rapier)을 안 쓰고 직접 계산하나:
// - 골대는 맵 스타일(MapLayout)이라 <Physics> 밖에서 그려짐 → 공용 Scene.jsx를 고쳐야 rapier를 쓸 수 있음
// - 공 1개 + 림(원) + 백보드(판) + 바닥만 계산하면 돼서 직접 계산이 더 가볍고, 팀 공용 파일을 안 건드림
// - 공은 슛 중에만 존재 → 평소 비용 0

const G = 9.8
const BALL_R = 0.12
const RIM_R = 0.23
const RIM_TUBE = 0.02
const NEAR_DIST = 7.5 // 골대에서 이 거리 안 + 코트 쪽이면 슛 가능
const SHOT_TIME = 3.2 // 슛 하나가 끝나기까지(초)
const FIXED_DT = 1 / 240
const FIND_PLAYER_EVERY = 1 // 캐릭터를 다시 찾는 간격(초)
const ZONE_STEPS = 50 // 초록 칸 미리 계산: 힘 0~1을 50칸으로 나눠 던져 봄

// 힘 게이지 → 속도 배율 (게이지 가운데 = 계산상 딱 맞는 속도)
// 같은 계산을 따로 돌려 정면·30°·55°·75° × 거리 2~7m에서 힘 0~1을 0.02 간격으로 다 던져 보고 맞춤:
// - 배율 폭 0.08: 들어가는 칸이 어느 자리에서나 최소 5칸(10%) 이상 → 너무 어렵지 않게
// - AIM_BACK: 림 가운데보다 12cm 뒤를 겨냥 (앞쪽 림에 걸리는 슛이 줄어듦)
// - 던지는 각도: 가까울수록 높게(2m 63° ~ 5m 이상 52°) → 골대 바로 앞에서도 들어감
const powerToFactor = (p) => 1.0 + 0.08 * (p - 0.5)
const AIM_BACK = 0.12
const launchAngle = (d) => THREE.MathUtils.degToRad(Math.min(64, Math.max(52, 70 - 3.5 * d)))

// 골대 정보(월드 좌표)는 JmHoop이 rimY를 넘겨줌
export function HoopShoot({ item, rimY }) {
  const scene = useThree((state) => state.scene)
  const getState = useThree((state) => state.get)
  const getControls = () => getState().controls
  const anchor = useRef(null) // 골대 그룹 안의 빈 그룹 → 월드 좌표 계산용
  const ballRef = useRef(null)
  const player = useRef(null)
  const lastLookup = useRef(-Infinity)
  const phase = useRef(0)
  const nextCheck = useRef(0) // 렉 줄이기: 멀면 가끔만 확인

  const tmp = useMemo(
    () => ({
      rim: new THREE.Vector3(),
      board: new THREE.Vector3(),
      forward: new THREE.Vector3(),
      me: new THREE.Vector3(),
      q: new THREE.Vector3(),
      d: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
    }),
    [],
  )
  // 지금 날아가는 공 (없으면 null)
  const shot = useRef(null)

  // 키 입력: E(슛 모드), Space(힘 모으기 → 떼면 슛)
  useEffect(() => {
    const down = (event) => {
      if (event.repeat) return
      const s = useJmActivity.getState().shoot
      const game = useGameStore.getState()
      if (event.code === 'KeyE' && s.near === item.id && !s.active && !game.openPanel && !game.nearbyPlaceId) {
        useJmActivity.getState().startShoot(item.id)
        // 캐릭터를 멈추고(ESC로 나가기) — 대화창은 placeId가 places.json에 없어서 뜨지 않음
        game.open({ type: 'jm_shoot', placeId: item.id })
        faceHoop()
        // 선 자리(거리·각도) 기준으로 실제 들어가는 힘 구간 계산 → 초록 칸
        useJmActivity.getState().setShoot({ zone: computeZone() })
      }
      if (event.code === 'Space' && s.active === item.id && !shot.current) {
        phase.current = 0
        // 힘 모으기 시작할 때 선 자리로 초록 칸을 다시 계산 (모드에 들어온 뒤 조금 밀렸어도 맞게)
        useJmActivity.getState().setShoot({ charging: true, power: 0, zone: computeZone() })
      }
    }
    const up = (event) => {
      const s = useJmActivity.getState().shoot
      if (event.code === 'Space' && s.active === item.id && s.charging) {
        useJmActivity.getState().setShoot({ charging: false })
        launch(s.power)
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
    // launch는 ref만 쓰므로 의존성 없음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])

  // ESC(공용 InteractionKeys)로 패널이 닫히면 슛 모드도 끝냄
  useEffect(
    () =>
      useGameStore.subscribe((state) => {
        const s = useJmActivity.getState().shoot
        if (s.active === item.id && state.openPanel?.placeId !== item.id) useJmActivity.getState().endShoot()
      }),
    [item.id],
  )

  // 슛 모드에 들어가면 3인칭 카메라(공용 CameraControls)를 캐릭터 뒤 → 골대 쪽으로 돌림
  // 공용 FollowCamera.jsx는 고치지 않고, makeDefault로 등록된 controls의 rotateTo만 씀
  function faceHoop() {
    const controls = getControls()
    if (!controls?.rotateTo || !player.current) return
    updateHoopWorld()
    player.current.getWorldPosition(tmp.me)
    const dx = tmp.rim.x - tmp.me.x
    const dz = tmp.rim.z - tmp.me.z
    // camera-controls 각도: 카메라가 대상에서 (sinθ, cosθ) 방향에 있음 → 골대 반대편
    // 위아래 1.4rad: 카메라를 낮춰서 높은 림까지 화면에 들어오게
    controls.rotateTo(Math.atan2(-dx, -dz), 1.4, true)
  }

  function updateHoopWorld() {
    const a = anchor.current
    a.localToWorld(tmp.rim.set(0, rimY, 0.05))
    a.localToWorld(tmp.board.set(0, rimY + 0.4, -0.25))
    a.getWorldQuaternion(tmp.quat)
    tmp.forward.set(0, 0, 1).applyQuaternion(tmp.quat)
  }

  // 슛 하나 만들기 (실제 슛·미리 계산 둘 다 이 함수를 씀 → 초록 칸 = 실제 결과)
  function makeShot(power) {
    const start = tmp.me.clone()
    start.y += 0.75
    // 골대 쪽으로 살짝 앞에서 던짐
    const toRim = tmp.rim.clone().sub(start)
    toRim.y = 0
    const d = toRim.length()
    toRim.normalize()
    start.addScaledVector(toRim, 0.3)
    const dist = Math.max(0.5, d - 0.3 + AIM_BACK)
    const LAUNCH_ANGLE = launchAngle(d)
    const dy = tmp.rim.y - start.y
    // θ로 던졌을 때 겨냥점에 떨어지는 속도: v² = g·d² / (2cos²θ·(d·tanθ − dy))
    const denom = 2 * Math.cos(LAUNCH_ANGLE) ** 2 * (dist * Math.tan(LAUNCH_ANGLE) - dy)
    const ideal = Math.sqrt((G * dist * dist) / Math.max(denom, 0.01))
    const v = ideal * powerToFactor(power)
    const vel = toRim.multiplyScalar(v * Math.cos(LAUNCH_ANGLE))
    vel.y = v * Math.sin(LAUNCH_ANGLE)
    return { pos: start, vel, t: 0, acc: 0, scored: false, prevY: start.y }
  }

  // 지금 선 자리에서 힘 0~1을 0.02 간격으로 끝까지 던져 보고 들어가는 힘만 표시 (거리·각도마다 달라짐)
  function computeZone() {
    const p = player.current
    if (!p || !anchor.current) return null
    updateHoopWorld()
    p.getWorldPosition(tmp.me)
    const zone = []
    for (let i = 0; i <= ZONE_STEPS; i++) {
      const b = makeShot(i / ZONE_STEPS)
      while (b.t < SHOT_TIME && !b.scored) {
        step(b, FIXED_DT)
        b.t += FIXED_DT
      }
      zone.push(b.scored)
    }
    return zone
  }

  function launch(power) {
    const p = player.current
    if (!p || !anchor.current) return
    updateHoopWorld()
    p.getWorldPosition(tmp.me)
    shot.current = makeShot(power)
    const s = useJmActivity.getState().shoot
    useJmActivity.getState().setShoot({ shots: s.shots + 1, lastResult: null })
  }

  function finishShot() {
    const result = shot.current
    shot.current = null
    if (ballRef.current) ballRef.current.visible = false
    const store = useJmActivity.getState()
    const s = store.shoot
    if (!s.active) return
    const makes = s.makes + (result.scored ? 1 : 0)
    store.setShoot({ makes, lastResult: result.scored ? 'make' : 'miss' })
    if (result.scored && makes >= SHOOT_GOAL && store.complete('jm_hoop')) {
      useUiStore.getState().toast?.(`🏀 ${SHOOT_GOAL}골 성공! 농구 체험 완료`, 'success')
    }
  }

  // 공 한 걸음: 중력 → 림 → 백보드 → 바닥 → 골 판정
  function step(b, dt) {
    b.vel.y -= G * dt
    b.prevY = b.pos.y
    b.pos.addScaledVector(b.vel, dt)

    // 림(가로로 누운 원): 공 중심에서 가장 가까운 림 위의 점과 부딪힘
    tmp.d.set(b.pos.x - tmp.rim.x, 0, b.pos.z - tmp.rim.z)
    const horiz = tmp.d.length()
    if (horiz > 1e-4) {
      tmp.q.copy(tmp.rim).addScaledVector(tmp.d.multiplyScalar(1 / horiz), RIM_R)
      tmp.d.copy(b.pos).sub(tmp.q)
      const dist = tmp.d.length()
      if (dist < BALL_R + RIM_TUBE && dist > 1e-4) {
        const n = tmp.d.multiplyScalar(1 / dist)
        b.pos.copy(tmp.q).addScaledVector(n, BALL_R + RIM_TUBE)
        const vn = b.vel.dot(n)
        if (vn < 0) b.vel.addScaledVector(n, -1.6 * vn)
      }
    }

    // 백보드(1.8 × 1.05 판, 앞면이 forward)
    tmp.d.copy(b.pos).sub(tmp.board)
    const along = tmp.d.dot(tmp.forward)
    if (along < BALL_R && along > -0.3) {
      const side = tmp.d.clone().addScaledVector(tmp.forward, -along)
      const up = Math.abs(side.y)
      side.y = 0
      if (side.length() < 0.9 && up < 0.525 && b.vel.dot(tmp.forward) < 0) {
        b.pos.addScaledVector(tmp.forward, BALL_R - along)
        const vn = b.vel.dot(tmp.forward)
        b.vel.addScaledVector(tmp.forward, -1.6 * vn)
      }
    }

    // 바닥
    const floorY = tmp.rim.y - rimY + BALL_R
    if (b.pos.y < floorY) {
      b.pos.y = floorY
      if (b.vel.y < 0) b.vel.y *= -0.55
      b.vel.x *= 0.8
      b.vel.z *= 0.8
    }

    // 골: 림 높이를 위에서 아래로 지나갈 때 림 안쪽이면 성공
    if (!b.scored && b.vel.y < 0 && b.prevY > tmp.rim.y && b.pos.y <= tmp.rim.y && horiz < RIM_R - BALL_R * 0.4) {
      b.scored = true
    }
  }

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    if (!anchor.current) return

    // 캐릭터 찾기 (다시 생기거나 바뀔 수 있어서 가끔 다시 찾음)
    if (!player.current?.parent && t - lastLookup.current > FIND_PLAYER_EVERY) {
      lastLookup.current = t
      player.current = findPlayer(scene)
    }
    const store = useJmActivity.getState()
    const s = store.shoot

    // 가까이 있는지: 거리 + 코트 쪽(골대 앞). 멀리 있고 슛 중이 아니면 0.3초마다만 확인
    if (player.current?.parent && (t >= nextCheck.current || s.active || s.near === item.id)) {
      updateHoopWorld()
      player.current.getWorldPosition(tmp.me)
      tmp.d.copy(tmp.me).sub(tmp.rim)
      tmp.d.y = 0
      // 버그 수정: 코트 가운데에 서면 양쪽 골대가 둘 다 "가깝다"고 판단해 안내·슛 대상이 번갈아 바뀌었음
      // → 골대 앞쪽(코트 안, 옆으로 4.5m 이내)만 인정하고, 둘 다 해당하면 더 가까운 골대 하나만 잡음
      const ahead = tmp.d.dot(tmp.forward)
      const side = Math.abs(tmp.d.x * tmp.forward.z - tmp.d.z * tmp.forward.x)
      const dist = tmp.d.length()
      nextCheck.current = dist > 20 ? t + 0.3 : 0
      const near = !s.active && dist < NEAR_DIST && ahead > 0.8 && side < 4.5
      if (near) {
        if (s.near === item.id) {
          if (Math.abs((s.nearDist ?? 0) - dist) > 0.2) store.setShoot({ nearDist: dist })
        } else if (s.near === null || dist < (s.nearDist ?? Infinity) - 0.3) {
          store.setShoot({ near: item.id, nearDist: dist })
        }
      } else if (s.near === item.id && !s.active) {
        store.setShoot({ near: null, nearDist: Infinity })
      }
    }

    // 힘 게이지 (0 → 1 → 0 왕복)
    if (s.active === item.id && s.charging) {
      phase.current += delta * 1.3
      const power = 1 - Math.abs(1 - (phase.current % 2))
      store.setShoot({ power })
    }

    // 날아가는 공
    // 고정 간격(1/240초)으로 나눠 계산 → 프레임이 느려도 같은 힘이면 같은 결과
    const b = shot.current
    if (b) {
      updateHoopWorld()
      b.acc += Math.min(delta, 0.25)
      while (b.acc >= FIXED_DT) {
        step(b, FIXED_DT)
        b.acc -= FIXED_DT
        b.t += FIXED_DT
      }
      if (ballRef.current) {
        ballRef.current.visible = true
        ballRef.current.position.copy(b.pos)
        ballRef.current.rotation.x += delta * 8
      }
      if (b.t > SHOT_TIME) finishShot()
    }
  })

  return (
    <>
      <group ref={anchor} />
      {/* 공은 골대 그룹(회전됨)이 아니라 장면 맨 위에 그려서 월드 좌표를 그대로 씀 */}
      {createPortal(
        <mesh ref={ballRef} visible={false}>
          <sphereGeometry args={[BALL_R, 16, 12]} />
          <meshStandardMaterial color="#e8792a" />
        </mesh>,
        scene,
      )}
      <ShootHud hoopId={item.id} />
    </>
  )
}

// 화면 안내: 가까이 오면 "E 슛 모드", 슛 모드면 힘 게이지 + 점수
function ShootHud({ hoopId }) {
  const s = useJmActivity((state) => state.shoot)
  const done = useJmActivity((state) => Boolean(state.completed.jm_hoop))
  const size = useThree((state) => state.size)
  const showHint = s.near === hoopId && !s.active
  const active = s.active === hoopId
  if (!showHint && !active) return null

  // 골대 위치와 상관없이 화면 왼쪽 위(0,0)에 캔버스 크기 그대로 깔기
  // (fullscreen 옵션은 골대 그룹의 위치·회전을 따라가서 화면 밖으로 밀림)
  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ ...hudWrap, width: size.width, height: size.height }}>
        {showHint && (
          <div style={chip}>
            <kbd style={kbd}>E</kbd> 농구 슛 해 보기 {done && '· 완료 ✓'}
          </div>
        )}
        {active && (
          <div style={panel}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>
              🏀 {s.makes} / {SHOOT_GOAL}골 <span style={{ opacity: 0.7, fontWeight: 400 }}>· 시도 {s.shots}</span>
            </div>
            <div style={gauge}>
              {zoneSpans(s.zone).map(([a, b]) => (
                <div key={a} style={{ ...sweet, left: `${(a / ZONE_STEPS) * 100}%`, width: `${((b - a + 1) / ZONE_STEPS) * 100}%` }} />
              ))}
              <div style={{ ...gaugeFill, width: `${Math.round(s.power * 100)}%` }} />
            </div>
            <div style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>
              {s.zone && !s.zone.some(Boolean) && '여기서는 넣기 어려워요 — ESC로 나와서 골대 앞쪽으로 옮겨 보세요 · '}
              {s.lastResult === 'make' ? '골인! ' : s.lastResult === 'miss' ? '아깝다! ' : ''}
              <kbd style={kbd}>Space</kbd> 꾹 눌러 힘 조절 → 떼면 슛 · 초록 칸이 정확한 힘 · <kbd style={kbd}>ESC</kbd> 나가기
            </div>
          </div>
        )}
      </div>
    </Html>
  )
}

const hudWrap = { position: 'absolute', left: 0, top: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 72, boxSizing: 'border-box' }
const chip = { padding: '6px 12px', borderRadius: 999, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 13 }
const panel = { width: 320, padding: '10px 14px', borderRadius: 10, background: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: 14 }
const kbd = { padding: '0 5px', borderRadius: 4, background: '#fff', color: '#111', fontSize: 11, fontWeight: 700 }
const gauge = { position: 'relative', height: 12, borderRadius: 6, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }
// 정확한 힘 구간: 슛 모드 들어갈 때 그 자리에서 미리 던져 본 결과(shoot.zone)로 칠함
const sweet = { position: 'absolute', top: 0, bottom: 0, background: 'rgba(74,222,128,0.55)' }
// 들어가는 칸들을 이어진 구간 [시작, 끝]으로 묶음
function zoneSpans(zone) {
  const spans = []
  ;(zone ?? []).forEach((ok, i) => {
    if (!ok) return
    const last = spans[spans.length - 1]
    if (last && last[1] === i - 1) last[1] = i
    else spans.push([i, i])
  })
  return spans
}
const gaugeFill = { position: 'absolute', left: 0, top: 0, bottom: 0, background: '#f59e0b', opacity: 0.85 }

// ─────────────────────────────────────────────
// 비 오는 정류장 (가상 작품 「옆집 토토루」 성지) — 담당: 지민
//
// 정류장 반경 RAIN_R 안에 들어가면 비가 서서히 내리고 빗소리가 남 → E로 우산 펴기/접기
// 우산 쓰고 비 속에서 RAIN_WAIT초 기다리면 체험 완료. 우산 아래로는 비가 안 떨어짐.
// (11/30) 팀 규칙 7번(실제 작품 캐릭터 안 넣기)의 예외: 팀과 상의해서 이 장면만 고양이 버스를 넣음 → jm_catBus.jsx
//
// 가볍게 만든 방법:
// - 빗줄기 500개를 InstancedMesh 하나로 그림 (그리기 호출 1번), 조명은 새로 안 넣음 (SG 점광원 고정 규칙)
// - 비 구역 밖이면 세기 0 → 갱신도 그리기도 안 함
// - 빗소리는 파일 없이 Web Audio로 만든 잡음 (혜진님 입장 효과음과 같은 방식). 첫 E 누를 때 켬(브라우저 자동재생 정책)

// 비는 정류장 둘레(반경 RAIN_AREA)에만 내림. 캐릭터가 정류장 가까이(RAIN_R) 와야 시작
// (처음엔 캐릭터 주변에 내리게 했더니, 애니 구역 입구로 들어올 때 정류장 옆을 지나며 비가 와서 바꿈)
const RAIN_R = 5 // 비가 시작되는 거리 (정류장 중심에서)
const UMBRELLA_HINT_R = 5 // "E 우산" 안내가 뜨는 거리
const DROPS = 500
const RAIN_AREA = 5.5 // 비가 내리는 둘레 반경 (정류장 중심)
const RAIN_BOX = RAIN_AREA * 2
const RAIN_TOP = 9
const DROP_SPEED = 11
const CANOPY_R = 0.8
const CANOPY_Y = 1.15 // 캐릭터 중심(약 1m) 위로 우산 높이

const wrap = (v, size) => ((((v + size / 2) % size) + size) % size) - size / 2
// ── 오른손으로 우산 들기 (11/30) ──────────────────────
// 예전: 우산을 캐릭터 옆 허공에 띄워서 손과 따로 놀았음(처음엔 대가 머리를 뚫음). 이제 오른팔을 굽혀 가슴 앞에서 쥐고, 손 자리에 손잡이를 붙임
// 팔 자세는 공용 wavePose.js(손 흔들기)와 같은 '뼈를 월드 방향으로 겨누기' 방식. 공용 Player 파일은 안 고침
// 언제: three.js 그리기 순서 = 행렬 갱신 → scene.onBeforeRender → 스키닝. 여기서 뼈를 바꾸면 걷기 애니메이션 뒤에 덧씌워짐
const UMB_GRIP_Y = 0.88 // 우산 그룹 원점(꼭지 쪽)에서 손잡이까지
const UMB_BACK_TILT = 0.2 // 손이 가슴 앞이라, 대를 몸 쪽으로 살짝 기울여 우산 천이 머리 위에 오게
const UMB_IN_TILT = 0.25 // 오른손에서 몸 가운데 쪽으로 기울임
const UP = new THREE.Vector3(0, 1, 0)
const PALM = new THREE.Vector3(0, 0, 1) // RightHand 뼈에서 손바닥이 향하는 축 (wavePose.js와 같음)
const GRIP_ALONG = 0.07 // 손목에서 손바닥 가운데까지
const GRIP_OUT = 0.035 // 손바닥 면에서 대 중심까지 (대 반지름 0.012 + 손 두께 여유)

function createUmbrellaHold(model) {
  const shoulder = model.getObjectByName('RightShoulder')
  const arm = model.getObjectByName('RightArm')
  const forearm = model.getObjectByName('RightForeArm')
  const hand = model.getObjectByName('RightHand')
  if (!arm || !forearm || !hand) return null
  const from = new THREE.Vector3()
  const to = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const target = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const wq = new THREE.Quaternion()
  const pq = new THREE.Quaternion()
  const palm = new THREE.Vector3()
  const cross = new THREE.Vector3()
  const applyWorldTurn = (bone) => {
    bone.getWorldQuaternion(wq)
    bone.parent.getWorldQuaternion(pq)
    bone.quaternion.copy(pq.invert().multiply(turn.multiply(wq)))
    bone.updateMatrixWorld(true)
  }
  const aim = (bone, child, d, k) => {
    bone.getWorldPosition(from)
    child.getWorldPosition(to)
    axis.subVectors(to, from).normalize()
    target.copy(axis).lerp(d, k).normalize()
    turn.setFromUnitVectors(axis, target)
    applyWorldTurn(bone)
  }
  // k = 0~1 (우산 펼 때 팔이 서서히 올라옴). out.grip = 손 자리, out.face = 보는 방향, out.side = 오른쪽
  return (k, out) => {
    model.getWorldDirection(out.face).setY(0).normalize()
    if (shoulder) {
      shoulder.getWorldPosition(from)
      arm.getWorldPosition(to)
      out.side.subVectors(to, from).setY(0).normalize()
    } else out.side.crossVectors(out.face, UP).normalize()
    // 위팔: 아래로 내리되 팔꿈치가 조금 앞·옆으로
    dir.copy(UP).multiplyScalar(-0.85).addScaledVector(out.face, 0.45).addScaledVector(out.side, 0.2).normalize()
    aim(arm, forearm, dir, k)
    // 아래팔: 앞으로 들어 올려 손이 가슴 앞에 오게 (몸 가운데 쪽으로 조금)
    dir.copy(UP).multiplyScalar(0.6).addScaledVector(out.face, 0.75).addScaledVector(out.side, -0.3).normalize()
    aim(forearm, hand, dir, k)
    // 손바닥을 대 쪽(몸 가운데 = -side)으로: 아래팔 축을 중심으로 비틂 (wavePose.js와 같은 계산)
    // 캐릭터 모델에 손가락 뼈가 없어(RightHand 아래 자식 없음) 주먹을 쥘 수 없음 → 펼친 손바닥에 대를 붙여 '잡은' 모양으로
    forearm.getWorldPosition(from)
    hand.getWorldPosition(to)
    axis.subVectors(to, from).normalize()
    hand.getWorldQuaternion(wq)
    palm.copy(PALM).applyQuaternion(wq)
    palm.addScaledVector(axis, -palm.dot(axis)).normalize()
    target.copy(out.side).negate()
    target.addScaledVector(axis, -target.dot(axis)).normalize()
    const angle = Math.atan2(axis.dot(cross.crossVectors(palm, target)), palm.dot(target))
    turn.setFromAxisAngle(axis, angle * k)
    applyWorldTurn(forearm)
    // 손잡이 자리 = 손목(손 뼈 원점)에서 손가락 쪽으로 GRIP_ALONG, 손바닥 앞으로 GRIP_OUT → 대가 손을 뚫지 않고 손바닥에 닿음
    // (11/30 지민: 예전엔 손목 한가운데를 대가 지나가서 손을 통과해 보였음)
    hand.getWorldPosition(out.grip)
    hand.getWorldQuaternion(wq)
    palm.copy(PALM).applyQuaternion(wq)
    out.grip.addScaledVector(axis, GRIP_ALONG).addScaledVector(palm, GRIP_OUT)
  }
}

export function RainStop() {
  const scene = useThree((state) => state.scene)
  const anchor = useRef(null)
  const dropsRef = useRef(null)
  const umbrellaRef = useRef(null)
  const player = useRef(null)
  const lastLookup = useRef(-Infinity)
  const intensity = useRef(0)
  const waited = useRef(0)
  const audio = useRef(null)

  const tmp = useMemo(() => ({ stop: new THREE.Vector3(), me: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), side: new THREE.Vector3() }), [])
  // 빗방울 위치 (월드 x, 높이 y, 월드 z). x·z는 캐릭터 주변으로 감싸서(wrap) 보여 줌
  const drops = useMemo(() => {
    const arr = new Float32Array(DROPS * 3)
    for (let i = 0; i < DROPS; i++) {
      arr[i * 3] = Math.random() * RAIN_BOX
      arr[i * 3 + 1] = Math.random() * RAIN_TOP
      arr[i * 3 + 2] = Math.random() * RAIN_BOX
    }
    return arr
  }, [])

  // E: 비 구역 안에서 우산 펴기/접기 (상호작용 지점 근처면 공용 E에 양보)
  useEffect(() => {
    const down = (event) => {
      if (event.repeat || event.code !== 'KeyE') return
      const r = useJmActivity.getState().rain
      const game = useGameStore.getState()
      if (!r.inRain || game.openPanel || game.nearbyPlaceId) return
      useJmActivity.getState().setRain({ umbrella: !r.umbrella })
      startAudio()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
    // startAudio는 ref만 씀
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 우산 들기: 그리기 직전에 오른팔을 굽히고 우산을 손에 붙임 (이 장면이 있는 동안만 끼워 넣고, 나가면 원래대로)
  useEffect(() => {
    const hold = { model: null, pose: null, k: 0, last: performance.now(), out: { grip: new THREE.Vector3(), face: new THREE.Vector3(), side: new THREE.Vector3() }, q: new THREE.Quaternion(), qIn: new THREE.Quaternion(), off: new THREE.Vector3() }
    const prev = scene.onBeforeRender
    scene.onBeforeRender = function (...args) {
      prev?.apply(this, args)
      const um = umbrellaRef.current
      if (!um) return
      const now = performance.now()
      const dt = Math.min(0.1, (now - hold.last) / 1000)
      hold.last = now
      const r = useJmActivity.getState().rain
      const p = player.current?.parent ? player.current : null
      const want = r.umbrella && p ? 1 : 0
      hold.k += (want - hold.k) * Math.min(1, dt * 9)
      if (want === 0 && hold.k < 0.02) hold.k = 0
      um.visible = want === 1
      if (!p || hold.k === 0) return
      const model = p.getObjectByName('player-character-model')
      if (model !== hold.model) {
        hold.model = model
        hold.pose = model ? createUmbrellaHold(model) : null
      }
      if (!hold.pose) return
      hold.pose(hold.k, hold.out)
      if (!um.visible) return
      // 손잡이를 손에: 대는 위로, 몸 쪽(뒤)으로 살짝 기울임
      hold.q.setFromAxisAngle(hold.out.side, UMB_BACK_TILT)
      hold.qIn.setFromAxisAngle(hold.out.face, UMB_IN_TILT) // 손이 오른쪽이라 꼭지를 몸 가운데 쪽으로 (11/30 화면 확인: 우산이 오른 어깨 쪽으로 치우쳤음)
      hold.q.multiply(hold.qIn)
      hold.off.set(0, UMB_GRIP_Y, 0).applyQuaternion(hold.q)
      um.position.copy(hold.out.grip).add(hold.off)
      um.quaternion.copy(hold.q)
      um.updateMatrixWorld(true)
    }
    return () => {
      scene.onBeforeRender = prev
    }
  }, [scene])

  // 화면을 떠나면 소리 정리
  useEffect(
    () => () => {
      audio.current?.ctx.close().catch(() => {})
      audio.current = null
    },
    [],
  )

  function startAudio() {
    if (audio.current) return
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 1400
      const gain = ctx.createGain()
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(ctx.destination)
      source.start()
      audio.current = { ctx, gain, filter, last: -1 }
    } catch {
      // 소리를 못 내는 환경이면 조용히 넘어감
    }
  }

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    if (!anchor.current) return
    if (!player.current?.parent && t - lastLookup.current > FIND_PLAYER_EVERY) {
      lastLookup.current = t
      player.current = findPlayer(scene)
    }
    const store = useJmActivity.getState()
    const r = store.rain
    const p = player.current?.parent ? player.current : null

    anchor.current.getWorldPosition(tmp.stop)
    let dist = Infinity
    if (p) {
      p.getWorldPosition(tmp.me)
      dist = Math.hypot(tmp.me.x - tmp.stop.x, tmp.me.z - tmp.stop.z)
    }
    const inRain = dist < RAIN_R
    const near = dist < UMBRELLA_HINT_R
    if (inRain !== r.inRain || near !== r.near) {
      // 비 구역을 나가면 우산도 접힘
      store.setRain({ inRain, near, ...(inRain ? {} : { umbrella: false }) })
    }

    // 비 세기: 들어오면 서서히 세지고 나가면 서서히 그침
    intensity.current += ((inRain ? 1 : 0) - intensity.current) * Math.min(1, delta * 1.2)
    const k = intensity.current

    // 빗소리 크기 (우산을 펴면 우산에 떨어지는 소리처럼 조금 밝게)
    const a = audio.current
    if (a) {
      const vol = Math.round(k * (r.umbrella ? 0.22 : 0.16) * 100) / 100
      if (vol !== a.last) {
        a.gain.gain.setTargetAtTime(vol, a.ctx.currentTime, 0.3)
        a.filter.frequency.setTargetAtTime(r.umbrella ? 2400 : 1400, a.ctx.currentTime, 0.3)
        a.last = vol
      }
    }

    // 빗줄기
    const mesh = dropsRef.current
    if (mesh) {
      mesh.visible = k > 0.02 && !!p
      if (mesh.visible) {
        mesh.material.opacity = 0.5 * k
        const groundY = tmp.stop.y
        const shown = Math.floor(DROPS * k)
        for (let i = 0; i < DROPS; i++) {
          let y = drops[i * 3 + 1] - DROP_SPEED * delta
          if (y < 0) y += RAIN_TOP
          drops[i * 3 + 1] = y
          // 정류장 중심 기준 네모 안의 점 → 둥근 둘레 밖은 그리지 않음
          const x = tmp.stop.x + wrap(drops[i * 3], RAIN_BOX)
          const z = tmp.stop.z + wrap(drops[i * 3 + 2], RAIN_BOX)
          const outside = Math.hypot(x - tmp.stop.x, z - tmp.stop.z) > RAIN_AREA
          const wy = groundY + y
          // 세기만큼만 보이고, 우산 아래는 비가 안 옴
          const underUmbrella = r.umbrella && Math.hypot(x - tmp.me.x, z - tmp.me.z) < CANOPY_R && wy < tmp.me.y + CANOPY_Y
          if (i >= shown || outside || underUmbrella) tmp.m.makeTranslation(0, -100, 0)
          else tmp.m.makeTranslation(x, wy, z)
          mesh.setMatrixAt(i, tmp.m)
        }
        mesh.instanceMatrix.needsUpdate = true
      }
    }

    // 우산 자리·팔 자세는 그리기 직전(scene.onBeforeRender, 아래 useEffect)에 — 걷기 애니메이션이 팔을 덮어쓴 뒤라야 함

    // 우산 쓰고 비 속에서 기다린 시간 → 완료 (완료 기록은 한 번만)
    if (r.umbrella && inRain && !store.completed.jm_busstop) {
      waited.current += delta
      const shownWait = Math.floor(waited.current * 4) / 4
      if (shownWait !== r.waited) store.setRain({ waited: shownWait })
      if (waited.current >= RAIN_WAIT && store.complete('jm_busstop')) {
        useUiStore.getState().toast?.('☔ 비 오는 정류장에서 버스를 기다렸어요! 정류장 체험 완료', 'success')
      }
    }
  })

  return (
    <>
      <group ref={anchor} />
      {createPortal(
        <>
          <instancedMesh ref={dropsRef} args={[null, null, DROPS]} visible={false} frustumCulled={false}>
            <boxGeometry args={[0.012, 0.42, 0.012]} />
            <meshBasicMaterial color="#d6e6f5" transparent opacity={0} depthWrite={false} />
          </instancedMesh>
          <group ref={umbrellaRef} visible={false}>
            <mesh position={[0, 0.15, 0]}>
              <coneGeometry args={[CANOPY_R, 0.38, 10, 1, true]} />
              <meshStandardMaterial color="#2f4f7f" side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, -0.4, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 1.1, 6]} />
              <meshStandardMaterial color="#d1d5db" />
            </mesh>
            {/* 손잡이 (나무, 아래 끝) */}
            <mesh position={[0, -0.88, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 0.16, 8]} />
              <meshStandardMaterial color="#6b4a2e" />
            </mesh>
            <mesh position={[0, 0.37, 0]}>
              <sphereGeometry args={[0.03, 8, 6]} />
              <meshStandardMaterial color="#d1d5db" />
            </mesh>
          </group>
        </>,
        scene,
      )}
      <RainHud />
    </>
  )
}

function RainHud() {
  const r = useJmActivity((state) => state.rain)
  const done = useJmActivity((state) => Boolean(state.completed.jm_busstop))
  const shootActive = useJmActivity((state) => state.shoot.active)
  const size = useThree((state) => state.size)
  if (!r.inRain || shootActive) return null
  const waiting = r.umbrella && !done
  if (!waiting && !r.near && !r.umbrella) return null

  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ ...hudWrap, width: size.width, height: size.height }}>
        {waiting ? (
          <div style={panel}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>☔ 비 오는 정류장에서 버스 기다리는 중…</div>
            <div style={gauge}>
              <div style={{ ...gaugeFill, background: '#60a5fa', width: `${Math.min(100, (r.waited / RAIN_WAIT) * 100)}%` }} />
            </div>
            <div style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>
              <kbd style={kbd}>E</kbd> 우산 접기
            </div>
          </div>
        ) : (
          <div style={chip}>
            <kbd style={kbd}>E</kbd> {r.umbrella ? '우산 접기' : '우산 펴기'} {done && '· 정류장 체험 완료 ✓'}
          </div>
        )}
      </div>
    </Html>
  )
}

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useJmActivity } from './jm_activityStore.js'
import { getJpSignTexture } from './jm_landmarks.jsx'

// 명장면 ① 비 오는 정류장: 우산을 펴면 고양이 버스가 숲에서 달려와 정류장 앞에 멈춰 문을 열고 기다림 — 담당: 지민
// (11/30 지민 요청, 팀과 상의해서 이 장면만 고양이 버스 넣기로 함)
// 흐름: 우산 펴기 → WAIT초 뒤 숲 쪽(-x)에서 달려옴(ARRIVE초, 다리 굴림) → 멈춤·문 열림 → 정류장 앞에서 기다림
//       E로 우산 접기 → 버스는 FADE초 동안 투명해지며 사라짐 (11/30 지민: 타러 가지는 않아도 됨 → 탑승 뺌)
//       (우산이 접히면 언제든 — 달려오는 중이어도, 비 구역을 벗어나 저절로 접혀도 — 그 자리에서 사라짐)
// 좌표 = JmBusStop 그룹 로컬 (대기소 중심, +z = 트인 앞쪽). 장면 흙길(동서)이 대기소 앞 z ≈ 2.9 를 지나감
// 버스 그림은 앞 = +x. 조명은 새로 안 넣음 (눈·창은 스스로 빛나는 재질). 내 화면에서만 보임 (다른 사람 화면엔 안 나옴)
// 모양 (11/30 지민이 준 참고 사진): 둥근 주황 몸 + 갈색 지붕 덮개, 위가 둥근 창, 옆구리 갈색 줄, 노란 눈·세로 눈동자,
//   활짝 웃는 하얀 입, 분홍 코·수염, 안쪽 분홍 귀, 줄무늬 다리 6쌍·둥근 발, 줄무늬 꼬리, 지붕 위 빨간 행선판

const ROAD_Z = 3.0
const FROM_X = -15 // 숲 가장자리 (장면 둘레 숲 안쪽)
const STOP_X = 0 // 문이 대기소 정면에 오게
const WAIT = 2.5
const ARRIVE = 4.2
const DOOR_OPEN = 0.8
const FADE = 1.5
const LEGS = 6 // 한쪽 다리 수

const L = 5.6 // 몸 길이 (머리 빼고)
const W = 2.0
const BODY_Y = 0.78 // 몸 아랫면 높이 (다리 위)
const BODY_H = 1.75
const WIN_XS = [-1.95, -1.05, 1.15, 2.0] // 정류장 쪽 가운데(DOOR_X)는 문
const DOOR_X = 0.05

const easeOut = (t) => 1 - Math.pow(1 - t, 3)

export function CatBusArrival() {
  const root = useRef(null)
  const bus = useRef(null)
  const bob = useRef(null)
  const legs = useRef([])
  const door = useRef(null)
  const st = useRef({ phase: 'idle', t: 0, x: FROM_X, opacity: 0 })
  const mats = useMemo(() => makeMaterials(), [])
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose?.()), [mats])

  const setOpacity = (o) => {
    for (const m of Object.values(mats)) {
      m.opacity = o
      m.depthWrite = o > 0.95
    }
  }

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const s = st.current
    const umbrella = useJmActivity.getState().rain.umbrella
    const g = bus.current
    if (!g || !root.current) return

    // 우산을 접으면 어느 단계에서든 그 자리에서 사라짐
    if (!umbrella && s.phase !== 'idle' && s.phase !== 'leaving') {
      s.phase = 'leaving'
      s.t = 0
    }

    s.t += dt
    let running = false
    if (s.phase === 'idle') {
      if (umbrella) Object.assign(s, { phase: 'waiting', t: 0 })
    } else if (s.phase === 'waiting') {
      if (s.t >= WAIT) Object.assign(s, { phase: 'arriving', t: 0, x: FROM_X, opacity: 1 })
    } else if (s.phase === 'arriving') {
      const k = Math.min(1, s.t / ARRIVE)
      s.x = FROM_X + (STOP_X - FROM_X) * easeOut(k)
      running = k < 0.97
      if (k >= 1) Object.assign(s, { phase: 'stopped', t: 0 })
    } else if (s.phase === 'leaving') {
      s.opacity = Math.max(0, 1 - s.t / FADE)
      if (s.opacity <= 0) Object.assign(s, { phase: 'idle', t: 0, opacity: 0, x: FROM_X })
    }


    g.visible = s.phase !== 'idle' && s.phase !== 'waiting'
    if (!g.visible) return
    g.position.set(s.x, 0, ROAD_Z)
    setOpacity(s.opacity)
    // 달리는 동안 다리를 앞뒤로 (양쪽 엇갈리게), 몸은 살짝 출렁. 멈추면 숨 쉬듯 아주 조금
    const time = performance.now() / 1000
    const speed = running ? 14 : 0
    legs.current.forEach((leg, i) => {
      if (!leg) return
      const want = running ? Math.sin(time * speed + i * 1.3 + (i % 2) * Math.PI) * 0.7 : 0
      leg.rotation.z += (want - leg.rotation.z) * Math.min(1, dt * 10)
    })
    if (bob.current) bob.current.position.y = running ? Math.abs(Math.sin(time * speed)) * 0.08 : Math.sin(time * 1.6) * 0.015
    // 문: 멈추면 뒤쪽으로 미끄러지며 열림
    if (door.current) {
      const open = s.phase === 'stopped' ? Math.min(1, s.t / DOOR_OPEN) : s.phase === 'leaving' ? 1 : 0
      door.current.position.x = DOOR_X - open * 0.85
    }
  })

  return (
    <group ref={root}>
      <group ref={bus} visible={false}>
        <CatBusMesh mats={mats} legs={legs} door={door} bob={bob} />
      </group>
    </group>
  )
}

function makeMaterials() {
  const m = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, transparent: true, ...extra })
  return {
    // 비 오는 밤 장면이라 조명만으로는 주황이 갈색·입이 회색으로 죽음 → 살짝 스스로 빛나게 (11/30 화면 확인)
    fur: m('#eba24f', { emissive: '#7a3f10', emissiveIntensity: 0.35 }), // 몸 주황
    furLight: m('#f4bd73', { emissive: '#8a5520', emissiveIntensity: 0.35 }), // 얼굴·발 밝은 주황
    brown: m('#6b4630'), // 지붕·머리 덮개·줄무늬
    brownDark: m('#4a2f20'),
    pink: m('#e48a7a'),
    window: m('#5a3a22', { emissive: '#ffb35a', emissiveIntensity: 0.35, roughness: 0.6 }), // 안쪽이 따뜻하게 비침
    eye: m('#ffd23a', { emissive: '#ffc21a', emissiveIntensity: 1.4, roughness: 0.3 }),
    pupil: m('#16110c', { roughness: 0.3 }),
    teeth: m('#fbf6ea', { roughness: 0.5, side: THREE.DoubleSide, emissive: '#fff4e0', emissiveIntensity: 0.45 }),
    signRed: m('#d9544a', { emissive: '#ff6a50', emissiveIntensity: 0.6 }),
    sign: new THREE.MeshBasicMaterial({ map: getJpSignTexture('稲荷前', '#d9544a', '#fff3e6', 2.6), transparent: true }),
  }
}

// 단면(폭 w × 높이 h, 위·아래 모서리 둥근 네모)을 길이 len만큼 밀어 만든 몸통. 끝도 둥글게(bevel). 길이 방향 = x
// bevel은 단면을 bevelSize만큼 바깥으로 부풀림 → 단면을 그만큼 줄여 그려서 바깥 면이 정확히 폭 w·높이 h에 오게
// (11/30 확인: 안 줄였더니 옆면이 0.2m 튀어나와 창·옆줄·문이 몸 안에 묻혔음)
function roundedBody(len, w0, h0, rTop, rBot, bevel) {
  const bs = bevel * 0.6
  const w = w0 - bs * 2
  const h = h0 - bs * 2
  const s = new THREE.Shape()
  const x0 = -w / 2
  const x1 = w / 2
  s.moveTo(x0 + rBot, 0)
  s.lineTo(x1 - rBot, 0)
  s.quadraticCurveTo(x1, 0, x1, rBot)
  s.lineTo(x1, h - rTop)
  s.quadraticCurveTo(x1, h, x1 - rTop, h)
  s.lineTo(x0 + rTop, h)
  s.quadraticCurveTo(x0, h, x0, h - rTop)
  s.lineTo(x0, rBot)
  s.quadraticCurveTo(x0, 0, x0 + rBot, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: len - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bs, bevelSegments: 4, curveSegments: 8 })
  g.translate(0, bs, -(len - bevel * 2) / 2)
  g.rotateY(Math.PI / 2) // 밀어낸 방향(z) → x
  g.computeVertexNormals()
  return g
}

// 위가 둥근 창 모양
function archWindow(w, h) {
  const s = new THREE.Shape()
  const r = w / 2
  s.moveTo(-r, 0)
  s.lineTo(r, 0)
  s.lineTo(r, h - r)
  s.absarc(0, h - r, r, 0, Math.PI, false)
  s.lineTo(-r, 0)
  return new THREE.ShapeGeometry(s, 10)
}

// 반달 모양 (활짝 웃는 입): 위는 살짝 휜 선, 아래는 둥글게
function grinShape(w, h) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  s.quadraticCurveTo(0, 0.12 * h, w / 2, 0)
  s.quadraticCurveTo(w / 2, -h, 0, -h)
  s.quadraticCurveTo(-w / 2, -h, -w / 2, 0)
  return new THREE.ShapeGeometry(s, 12)
}

// 꼬리 곡선 (몸 뒤 엉덩이에서 시작 → 낮게 뒤로 → 끝이 위로 말림) + 그 위 줄무늬 고리 4개
function tailGeometry() {
  const x0 = -L / 2 + 0.1
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x0, BODY_Y + 0.45, 0),
    new THREE.Vector3(x0 - 0.6, BODY_Y + 0.3, 0),
    new THREE.Vector3(x0 - 1.15, BODY_Y + 0.5, 0.05),
    new THREE.Vector3(x0 - 1.35, BODY_Y + 1.0, 0.08),
    new THREE.Vector3(x0 - 1.15, BODY_Y + 1.42, 0.05),
  ])
  const tail = new THREE.TubeGeometry(curve, 32, 0.15, 10, false)
  const tailRings = [0.42, 0.58, 0.74, 0.9].map((t) => {
    const pts = [0, 1, 2, 3].map((k) => curve.getPointAt(Math.min(1, t + k * 0.015)))
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 4, 0.162, 10, false)
  })
  return { tail, tailRings }
}

// 앞 = +x. 정류장 쪽(문) = -z
function CatBusMesh({ mats, legs, door, bob }) {
  const geo = useMemo(
    () => ({
      body: roundedBody(L, W, BODY_H, 0.4, 0.3, 0.35), // 옆면이 거의 곧게 (참고 사진처럼), 위 모서리만 둥글게
      roof: roundedBody(L - 0.1, W + 0.06, 0.34, 0.16, 0.02, 0.1), // 몸 위에 살짝 덮인 갈색 뚜껑
      win: archWindow(0.62, 0.62),
      door: archWindow(0.78, 1.15),
      grin: grinShape(1.05, 0.34),
      ...tailGeometry(),
    }),
    [],
  )
  useEffect(() => () => Object.values(geo).flat().forEach((g) => g.dispose()), [geo])
  const legXs = Array.from({ length: LEGS }, (_, i) => -L / 2 + 0.5 + (i * (L - 1.0)) / (LEGS - 1))
  const front = L / 2 + 0.2
  return (
    <group ref={bob}>
      {/* 몸통 (주황, 둥근 네모를 밀어 만듦) + 지붕 덮개 (갈색) */}
      <mesh geometry={geo.body} material={mats.fur} position={[0, BODY_Y, 0]} />
      <mesh geometry={geo.roof} material={mats.brown} position={[-0.05, BODY_Y + BODY_H - 0.23, 0]} />
      {/* 옆구리 갈색 줄 (창 아래, 양옆) + 아래 비스듬한 줄무늬 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh material={mats.brown} position={[-0.1, BODY_Y + 0.55, s * (W / 2 + 0.005)]} scale={[L - 0.6, 0.13, 0.02]}>
            <boxGeometry args={[1, 1, 1]} />
          </mesh>
          {[-2.2, -1.2, -0.2, 0.8, 1.8].map((x) => (
            <mesh key={x} material={mats.brown} position={[x, BODY_Y + 0.2, s * (W / 2 + 0.005)]} rotation={[0, 0, 0.25]} scale={[0.12, 0.3, 0.02]}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* 위가 둥근 창 (양옆). 정류장 쪽 가운데는 문 */}
      {[-1, 1].map((s) =>
        WIN_XS.map((x) => (
          <mesh key={`${s}${x}`} geometry={geo.win} material={mats.window} position={[x, BODY_Y + 0.72, s * (W / 2 + 0.012)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]} />
        )),
      )}
      <mesh geometry={geo.win} material={mats.window} position={[DOOR_X, BODY_Y + 0.72, W / 2 + 0.012]} />
      <mesh geometry={geo.door} material={mats.window} position={[DOOR_X, BODY_Y + 0.3, -W / 2 - 0.012]} rotation={[0, Math.PI, 0]} />
      <group ref={door} position={[DOOR_X, BODY_Y + 0.3, -W / 2 - 0.03]}>
        <mesh geometry={geo.door} material={mats.fur} rotation={[0, Math.PI, 0]} />
      </group>
      {/* 지붕 위 행선판 (빨간 타원, 앞쪽) */}
      <group position={[L / 2 - 0.55, BODY_Y + BODY_H + 0.1, 0]}>
        <mesh material={mats.signRed} rotation={[0, 0, -0.25]} scale={[0.34, 0.09, 0.42]}>
          <sphereGeometry args={[1, 14, 8]} />
        </mesh>
        <mesh material={mats.sign} position={[0.25, 0.06, 0]} rotation={[0, Math.PI / 2, -0.3]}>
          <planeGeometry args={[0.6, 0.23]} />
        </mesh>
      </group>

      {/* 머리: 밝은 주황 얼굴 + 갈색 덮개(이마) + 귀 */}
      <group position={[front, BODY_Y + 0.75, 0]}>
        <mesh material={mats.furLight} scale={[0.55, 0.78, W / 2 - 0.02]}>
          <sphereGeometry args={[1, 20, 14]} />
        </mesh>
        <mesh material={mats.brown} position={[-0.08, 0.32, 0]} rotation={[0, 0, -0.35]} scale={[0.58, 0.55, W / 2 + 0.02]}>
          <sphereGeometry args={[1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s} position={[-0.2, 0.92, s * 0.62]} rotation={[s * 0.25, 0, -0.2]}>
            <mesh material={mats.brown} scale={[0.32, 0.5, 0.3]}>
              <coneGeometry args={[1, 1, 4]} />
            </mesh>
            <mesh material={mats.pink} position={[0.1, -0.04, 0]} scale={[0.18, 0.34, 0.17]}>
              <coneGeometry args={[1, 1, 4]} />
            </mesh>
          </group>
        ))}
        {/* 눈: 갈색 테 + 노란 큰 눈(스스로 빛남 = 전조등) + 세로로 가는 눈동자 */}
        {[-1, 1].map((s) => (
          <group key={s} position={[0.4, 0.2, s * 0.5]} rotation={[0, s * 0.45, 0]}>
            <mesh material={mats.brownDark} scale={[0.06, 0.27, 0.27]}>
              <sphereGeometry args={[1, 16, 12]} />
            </mesh>
            <mesh material={mats.eye} position={[0.03, 0, 0]} scale={[0.07, 0.24, 0.24]}>
              <sphereGeometry args={[1, 16, 12]} />
            </mesh>
            <mesh material={mats.pupil} position={[0.09, 0, 0]} scale={[0.02, 0.17, 0.035]}>
              <sphereGeometry args={[1, 10, 8]} />
            </mesh>
          </group>
        ))}
        {/* 분홍 코 + 활짝 웃는 하얀 입(윗선은 짙은 갈색) + 수염 */}
        <mesh material={mats.pink} position={[0.55, -0.06, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[0.07, 0.06, 0.09]}>
          <coneGeometry args={[1, 1, 3]} />
        </mesh>
        <mesh geometry={geo.grin} material={mats.teeth} position={[0.5, -0.2, 0]} rotation={[0, Math.PI / 2, 0]} />
        <mesh material={mats.brownDark} position={[0.505, -0.2, 0]} rotation={[0, Math.PI / 2, 0]} scale={[1.07, 0.03, 1]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {[-1, 1].map((s) =>
          [0, 1, 2].map((k) => (
            <mesh key={`${s}${k}`} material={mats.brownDark} position={[0.3, 0.02 - k * 0.07, s * 0.78]} rotation={[0, s * 0.9, (k - 1) * 0.18]} scale={[0.32, 0.012, 0.012]}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
          )),
        )}
      </group>

      {/* 꼬리: 뒤에서 낮게 뻗다가 위로 말림 (곡선 관 하나) + 갈색 줄무늬 고리 (11/30: 원통 토막을 이었더니 끊겨 보여서 바꿈) */}
      <mesh geometry={geo.tail} material={mats.fur} />
      {geo.tailRings.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.brown} />
      ))}

      {/* 다리 (양옆 6개씩): 바깥으로 살짝 벌어지고, 갈색 줄무늬 + 둥근 발. 엉덩이 쪽을 축으로 앞뒤로 흔듦 */}
      {[-1, 1].map((s) =>
        legXs.map((x, i) => (
          <group key={`${s}${i}`} position={[x, BODY_Y + 0.15, s * (W / 2 - 0.2)]} ref={(el) => (legs.current[(s > 0 ? LEGS : 0) + i] = el)}>
            <group rotation={[s * -0.35, 0, 0]}>
              <mesh material={mats.fur} position={[0, -0.42, 0]} scale={[0.19, 0.84, 0.19]}>
                <cylinderGeometry args={[1, 0.85, 1, 10]} />
              </mesh>
              {[-0.25, -0.55].map((y) => (
                <mesh key={y} material={mats.brown} position={[0, y, 0]} scale={[0.2, 0.07, 0.2]}>
                  <cylinderGeometry args={[1, 1, 1, 10]} />
                </mesh>
              ))}
              <mesh material={mats.furLight} position={[0.1, -0.86, 0]} scale={[0.28, 0.12, 0.22]}>
                <sphereGeometry args={[1, 12, 8]} />
              </mesh>
            </group>
          </group>
        )),
      )}
    </group>
  )
}

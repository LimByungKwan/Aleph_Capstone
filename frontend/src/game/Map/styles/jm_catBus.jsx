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
  useEffect(() => () => Object.values(mats).forEach((m) => { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose?.() }), [mats])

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

// (12/01 B안) 털 질감: 몸통 길이(u)·높이(v)에 맞춘 캔버스 그림 — 아래는 밝은 배, 옆구리 물결 줄무늬, 짧은 털 결
// 몸통 UV는 furUV()로 직접 매김 (u = 앞뒤, v = 아래→위)
function furTexture({ base, belly, stripe, stripes = true, w = 512, h = 256 }) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, h, 0, 0) // 캔버스 아래 = v 0 = 배
  grad.addColorStop(0, belly)
  grad.addColorStop(0.1, belly)
  grad.addColorStop(0.26, base)
  grad.addColorStop(1, base)
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  if (stripes) {
    // 옆구리 물결 줄무늬: 옆 갈색 줄(높이 0.6m) 아래 ~ 배 위 (v 0.07~0.32 = 캔버스 아래쪽, flipY라 캔버스 위 = 몸 위)
    g.fillStyle = stripe
    for (let i = 0; i < 9; i++) {
      const x = ((i + 0.5) / 9) * w
      g.beginPath()
      g.moveTo(x - 8, h * 0.93)
      g.quadraticCurveTo(x + 10, h * 0.8, x - 2, h * 0.68)
      g.lineTo(x + 3, h * 0.68)
      g.quadraticCurveTo(x + 17, h * 0.8, x + 8, h * 0.93)
      g.closePath()
      g.fill()
    }
  }
  // 짧은 털 결 (밝고 어두운 잔선)
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const len = 3 + rnd() * 5
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,240,210,0.22)' : 'rgba(90,45,15,0.18)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (rnd() - 0.5) * 2, y - len)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// 털 결 요철 (회색 잔선) → bumpMap
function furBump() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = '#808080'
  g.fillRect(0, 0, 256, 128)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * 256
    const y = rnd() * 128
    g.strokeStyle = rnd() < 0.5 ? '#b0b0b0' : '#505050'
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (rnd() - 0.5) * 1.5, y - 2 - rnd() * 3)
    g.stroke()
  }
  return new THREE.CanvasTexture(c)
}

function makeMaterials() {
  const m = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, transparent: true, ...extra })
  const bump = furBump()
  const bodyMap = furTexture({ base: '#e48d36', belly: '#f6cf8c', stripe: '#7a4526' })
  const plainMap = furTexture({ base: '#e48d36', belly: '#e48d36', stripe: '#7a4526', stripes: false, w: 256, h: 128 })
  return {
    // 비 오는 밤 장면이라 조명만으로는 주황이 갈색·입이 회색으로 죽음 → 살짝 스스로 빛나게 (11/30 화면 확인)
    // (12/01) 털 그림이 색을 내므로 color는 흰색, 빛남은 그대로
    body: m('#ffffff', { map: bodyMap, bumpMap: bump, bumpScale: 0.6, roughness: 0.9, emissive: '#6a3008', emissiveIntensity: 0.25 }),
    fur: m('#ffffff', { map: plainMap, bumpMap: bump, bumpScale: 0.6, roughness: 0.9, emissive: '#6a3008', emissiveIntensity: 0.28 }), // 다리·꼬리·문
    furLight: m('#f4bd73', { emissive: '#8a5520', emissiveIntensity: 0.35, bumpMap: bump, bumpScale: 0.4, roughness: 0.9 }), // 얼굴·발 밝은 주황
    cream: m('#fbe3b4', { emissive: '#8a6a40', emissiveIntensity: 0.3, roughness: 0.9 }), // 주둥이·볼 털·발바닥
    brown: m('#6b4630', { bumpMap: bump, bumpScale: 0.4, roughness: 0.9 }), // 지붕·머리 덮개·줄무늬
    brownDark: m('#4a2f20'),
    pink: m('#e48a7a'),
    frame: m('#3e2717', { roughness: 0.8 }), // 창틀
    glint: m('#ffffff', { emissive: '#ffffff', emissiveIntensity: 1.2, roughness: 0.2 }), // 눈 반짝임
    window: m('#ffcf7a', { emissive: '#ffb35a', emissiveIntensity: 0.85, roughness: 0.5 }), // 안쪽이 따뜻하게 비침 (12/01: 낮에도 보이게 밝힘)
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

// 털 그림을 앞뒤(u)·위아래(v)로 입히기: 기본 Extrude UV는 면마다 제각각이라 위치로 다시 매김 (12/01)
function furUV(g, len, h, y0 = 0) {
  const p = g.attributes.position
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / len + 0.5
    uv[i * 2 + 1] = (p.getY(i) - y0) / h
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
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

// 머리 타원 반지름 (머리 그룹 좌표). headX = 앞쪽 곡면의 x, headZ = 옆 곡면의 z (12/01: 얼굴 부품을 곡면에 붙이려고)
const HX = 0.55
const HY = 0.78
const HZ = W / 2 - 0.02
const headX = (y, z) => HX * Math.sqrt(Math.max(0, 1 - (y / HY) ** 2 - (z / HZ) ** 2))
const headZ = (x, y) => HZ * Math.sqrt(Math.max(0, 1 - (x / HX) ** 2 - (y / HY) ** 2))
// 곡면 법선의 수평 방향으로 로컬 +x를 돌리는 y회전
const faceYaw = (x, z) => Math.atan2(-(z / HZ ** 2), x / HX ** 2)

// 웃는 입을 머리 곡면 위에 휘어 붙인 모양 (반달 + 짙은 윗선). 좌표는 머리 그룹 기준
function grinOnHead(w, h, y0) {
  const shape = grinShape(w, h) // 이미 ShapeGeometry
  const p = shape.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = p.getX(i)
    const y = p.getY(i) + y0
    p.setXYZ(i, headX(y, z) + 0.01, y, z)
  }
  shape.computeVertexNormals()
  const pts = []
  for (let i = 0; i <= 16; i++) {
    const t = i / 16
    const z = -w / 2 + w * t
    const y = y0 + 0.24 * h * t * (1 - t)
    pts.push(new THREE.Vector3(headX(y, z) + 0.016, y, z))
  }
  const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.014, 6, false)
  return { grin: shape, grinLine: line }
}

// 앞 = +x. 정류장 쪽(문) = -z
function CatBusMesh({ mats, legs, door, bob }) {
  const geo = useMemo(
    () => ({
      // (12/01 B안) 배가 둥글게 내려오도록 아래 모서리를 크게 둥글림 + 끝도 더 둥글게 (식빵 상자 느낌 줄이기)
      body: furUV(roundedBody(L, W, BODY_H, 0.5, 0.62, 0.45), L, BODY_H),
      roof: roundedBody(L - 0.3, W - 0.1, 0.2, 0.1, 0.02, 0.1), // 몸 위에 얇게 덮인 갈색 등털 (12/01: 통나무처럼 보여 얇게)
      win: archWindow(0.62, 0.62),
      winFrame: archWindow(0.76, 0.76),
      door: archWindow(0.78, 1.15),
      doorFrame: archWindow(0.92, 1.29),
      ...grinOnHead(0.82, 0.3, -0.2),
      // 단위 구의 위쪽 모자 부분을 먼저 뒤로 기울인 뒤 타원으로 늘림 → 머리 곡면과 정확히 겹침 (메시를 돌리면 타원이 어긋남)
      cap: new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, 0.95).rotateZ(0.22),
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
      <mesh geometry={geo.body} material={mats.body} position={[0, BODY_Y, 0]} />
      <mesh geometry={geo.roof} material={mats.brown} position={[-0.05, BODY_Y + BODY_H - 0.1, 0]} />
      {/* (12/01) 등선 털 다발: 지붕 위로 작은 털 뭉치가 줄지어 솟음 */}
      {Array.from({ length: 11 }, (_, i) => -L / 2 + 0.45 + (i * (L - 0.9)) / 10).map((x, i) => (
        <mesh key={x} material={mats.brown} position={[x, BODY_Y + BODY_H + 0.08, (i % 2 ? 0.12 : -0.12)]} rotation={[0, 0, -0.5]} scale={[0.1, 0.2, 0.1]}>
          <coneGeometry args={[1, 1, 5]} />
        </mesh>
      ))}
      {/* 옆구리 갈색 줄 (창 아래, 양옆). 아래 줄무늬는 털 그림에 들어감 (12/01: 막대기처럼 보이던 상자 줄무늬 뺌) */}
      {[-1, 1].map((s) => (
        <mesh key={s} material={mats.brown} position={[-0.1, BODY_Y + 0.6, s * (W / 2 + 0.005)]} scale={[L - 0.9, 0.11, 0.02]}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
      {/* 위가 둥근 창 (양옆) + 짙은 창틀. 정류장 쪽 가운데는 문 */}
      {[-1, 1].map((s) =>
        WIN_XS.map((x) => (
          <group key={`${s}${x}`} position={[x, BODY_Y + 0.72, s * (W / 2 + 0.012)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
            <mesh geometry={geo.winFrame} material={mats.frame} position={[0, -0.07, -0.003]} />
            <mesh geometry={geo.win} material={mats.window} />
          </group>
        )),
      )}
      <group position={[DOOR_X, BODY_Y + 0.72, W / 2 + 0.012]}>
        <mesh geometry={geo.winFrame} material={mats.frame} position={[0, -0.07, -0.003]} />
        <mesh geometry={geo.win} material={mats.window} />
      </group>
      <group position={[DOOR_X, BODY_Y + 0.3, -W / 2 - 0.012]} rotation={[0, Math.PI, 0]}>
        <mesh geometry={geo.doorFrame} material={mats.frame} position={[0, -0.07, -0.003]} />
        <mesh geometry={geo.door} material={mats.window} />
      </group>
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

      {/* 머리: 밝은 주황 얼굴 + 갈색 이마 털 + 귀. (12/01) 얼굴 부품을 머리 타원 곡면(headX/headZ)에 맞춰 붙임 — 떠 있던 입·눈·주둥이·볼 털·귀 정리 */}
      <group position={[front, BODY_Y + 0.75, 0]}>
        <mesh material={mats.furLight} scale={[HX, HY, HZ]}>
          <sphereGeometry args={[1, 28, 20]} />
        </mesh>
        {/* 이마·정수리 갈색 털: 머리와 같은 타원을 1.5% 크게, 위쪽 모자 부분만 → 뒤로 기울여 얼굴은 비움 */}
        <mesh geometry={geo.cap} material={mats.brown} scale={[HX * 1.015, HY * 1.015, HZ * 1.015]} />
        {/* 귀: 밑면이 정수리 곡면에 앉게 */}
        {[-1, 1].map((s) => (
          <group key={s} position={[-0.05, 0.86, s * 0.5]} rotation={[s * 0.3, 0, -0.15]}>
            <mesh material={mats.brown} scale={[0.3, 0.5, 0.28]}>
              <coneGeometry args={[1, 1, 4]} />
            </mesh>
            <mesh material={mats.pink} position={[0.1, -0.03, 0]} scale={[0.16, 0.32, 0.15]}>
              <coneGeometry args={[1, 1, 4]} />
            </mesh>
          </group>
        ))}
        {/* 눈: 곡면 위 자리에 놓고 곡면이 향하는 쪽을 보게 (갈색 테 + 노란 눈 + 세로 눈동자 + 반짝임) */}
        {[-1, 1].map((s) => {
          const ey = 0.2
          const ez = s * 0.44
          const ex = headX(ey, ez)
          return (
            <group key={s} position={[ex - 0.025, ey, ez]} rotation={[0, faceYaw(ex, ez), 0.12]}>
              <mesh material={mats.brownDark} scale={[0.06, 0.27, 0.27]}>
                <sphereGeometry args={[1, 18, 14]} />
              </mesh>
              <mesh material={mats.eye} position={[0.025, 0, 0]} scale={[0.065, 0.24, 0.24]}>
                <sphereGeometry args={[1, 18, 14]} />
              </mesh>
              <mesh material={mats.pupil} position={[0.075, 0, 0]} scale={[0.02, 0.17, 0.035]}>
                <sphereGeometry args={[1, 10, 8]} />
              </mesh>
              <mesh material={mats.glint} position={[0.082, 0.08, 0.06]} scale={[0.012, 0.045, 0.045]}>
                <sphereGeometry args={[1, 8, 6]} />
              </mesh>
            </group>
          )
        })}
        {/* 볼 털 다발: 밑동이 옆 곡면에 박히고 바깥·뒤로 뻗음 */}
        {[-1, 1].map((s) =>
          [0, 1, 2].map((k) => {
            const x = 0.12 - k * 0.14
            const y = -0.22 - k * 0.12
            return (
              <mesh key={`c${s}${k}`} material={mats.furLight} position={[x, y, s * (headZ(x, y) - 0.04)]} rotation={[s * (Math.PI / 2 - 0.35), 0, 0.5 + k * 0.15]} scale={[0.1, 0.28, 0.1]}>
                <coneGeometry args={[1, 1, 5]} />
              </mesh>
            )
          }),
        )}
        {/* 크림색 주둥이 (곡면에 반쯤 묻힘) + 분홍 코 */}
        {[-1, 1].map((s) => (
          <mesh key={`m${s}`} material={mats.cream} position={[headX(-0.1, s * 0.15) - 0.08, -0.1, s * 0.15]} scale={[0.13, 0.12, 0.16]}>
            <sphereGeometry args={[1, 16, 12]} />
          </mesh>
        ))}
        <mesh material={mats.pink} position={[headX(0.0, 0) + 0.01, 0.0, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[0.07, 0.06, 0.09]}>
          <coneGeometry args={[1, 1, 3]} />
        </mesh>
        {/* 활짝 웃는 입: 곡면을 따라 휜 하얀 반달 + 윗선 (geo.grin/grinLine은 머리 좌표로 만듦) */}
        <mesh geometry={geo.grin} material={mats.teeth} />
        <mesh geometry={geo.grinLine} material={mats.brownDark} />
        {/* 수염: 주둥이 옆에서 바깥·뒤로 */}
        {[-1, 1].map((s) =>
          [0, 1, 2].map((k) => {
            const y = -0.06 - k * 0.06
            const wz = 0.5 // 수염 가운데: 볼 옆 곡면 바로 앞 (입 위를 긋지 않게)
            return (
              <mesh key={`${s}${k}`} material={mats.brownDark} position={[headX(y, wz) + 0.03, y, s * wz]} rotation={[0, -s * 1.35, (1 - k) * 0.15]} scale={[0.42, 0.012, 0.012]}>
                <boxGeometry args={[1, 1, 1]} />
              </mesh>
            )
          }),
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
            {/* (12/01 B안) 두 마디 다리: 굵은 허벅지(몸에 붙는 둥근 어깨) → 무릎에서 살짝 뒤로 꺾인 가는 종아리 → 둥근 발 + 크림색 발가락 3개 */}
            <group rotation={[s * -0.35, 0, 0]}>
              <mesh material={mats.fur} position={[0, -0.02, 0]} scale={[0.26, 0.22, 0.24]}>
                <sphereGeometry args={[1, 12, 10]} />
              </mesh>
              <mesh material={mats.fur} position={[0, -0.22, 0]} scale={[0.22, 0.42, 0.21]}>
                <cylinderGeometry args={[1, 0.8, 1, 12]} />
              </mesh>
              <mesh material={mats.brown} position={[0, -0.25, 0]} scale={[0.225, 0.07, 0.215]}>
                <cylinderGeometry args={[1, 0.95, 1, 12]} />
              </mesh>
              <group position={[0, -0.43, 0]} rotation={[0, 0, -0.18]}>
                <mesh material={mats.fur} position={[0, -0.2, 0]} scale={[0.16, 0.42, 0.16]}>
                  <cylinderGeometry args={[1, 0.85, 1, 12]} />
                </mesh>
                <mesh material={mats.brown} position={[0, -0.16, 0]} scale={[0.163, 0.06, 0.163]}>
                  <cylinderGeometry args={[1, 0.97, 1, 12]} />
                </mesh>
                <mesh material={mats.furLight} position={[0.07, -0.42, 0]} scale={[0.25, 0.11, 0.21]}>
                  <sphereGeometry args={[1, 14, 10]} />
                </mesh>
                {[-1, 0, 1].map((k) => (
                  <mesh key={k} material={mats.cream} position={[0.27, -0.44, k * 0.1]} scale={[0.06, 0.05, 0.055]}>
                    <sphereGeometry args={[1, 8, 6]} />
                  </mesh>
                ))}
              </group>
            </group>
          </group>
        )),
      )}
    </group>
  )
}

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { hipRoofGeometry } from './geometry.js'
import { Ball, Box, Cyl, GEO, Instances, mat, seeded, texMat } from './kit.jsx'
import { getJpSignTexture, GlowMaterial } from './jm_landmarks.jsx'
import { getTiledTexture } from './textures.js'

// 같은 입력이면 같은 0~1 난수 (kit의 seeded는 난수 '함수'를 돌려줌 → 숫자로 한 번 뽑음)
const srand = (n) => seeded(Math.round(n * 9973) + 7)()


// 애니 구역(JM) 명장면 ②③④⑥ (11/25 밤 지민이 다시 고름: 낡은 일본 요괴 마을에 어울리는 옛 일본·신령·숲 장면) — 담당: 지민
// ② 「너의 이름은.」 모티브: 산 위 분화구 속 거대한 나무 뿌리 밑 바위 사당 (금줄·종이 장식), 이끼 돌계단
// ③ 「귀멸의 칼날」 모티브: 보라 등나무 꽃이 지붕처럼 드리운 밤 숲길, 돌등, 떨어진 꽃잎
// ④ 「원령공주」 모티브: 이끼 낀 거대한 고목 숲, 안개 낀 연못 가운데 작은 섬 (정령·캐릭터는 넣지 않음)
// ⑥ 「나츠메 우인장」 모티브: 매미 우는 여름 숲 돌계단 위 작은 붉은 도리이와 사당, 작은 과자 노점
// 영화 속 고유 이름·캐릭터는 쓰지 않음. 로컬 +z = 골목(입구) 쪽. 걷는 판정은 생성 스크립트(gen-jm-kyoto.mjs)
// 담 없이 놓는 장면이라 네모난 바닥판 대신 가장자리가 부드러운 둥근 바닥(ScenePad)을 깜

const range = (n) => Array.from({ length: n }, (_, i) => i)
const rnd = (i) => srand(i * 7.13 + 3.1)

// 둥근 바닥: 타원형 얇은 판
export function ScenePad({ w, d, color = '#8a8a72', inset = 1.5, z = 0 }) {
  return (
    <mesh position={[0, 0.015, z]} scale={[(w - inset) / 2, 1, (d - inset) / 2]}>
      <cylinderGeometry args={[1, 1, 0.03, 40]} />
      <meshStandardMaterial color={color} roughness={1} polygonOffset polygonOffsetFactor={-1} />
    </mesh>
  )
}

const BARK = mat('#4a3626', { roughness: 1 })
const BARK_OLD = mat('#5a5040', { roughness: 1, flat: true })
const LEAF = mat('#3f6e34', { roughness: 1, flat: true })
const LEAF_DEEP = mat('#2f5a2c', { roughness: 1, flat: true })
const LEAF_SUMMER = mat('#4f8a3a', { roughness: 1, flat: true })
const MOSS = mat('#5f8a3e', { roughness: 1, flat: true })
const ROCK = mat('#7d7a70', { roughness: 1, flat: true })
const ROCK_MOSS = mat('#6a7a52', { roughness: 1, flat: true })
const ROPE = mat('#d9c48a', { roughness: 0.9 })
const PAPER = mat('#f7f3ea', { roughness: 0.8, double: true })
const LANTERN_GLOW = mat('#fff1c8', { emissive: '#ffcf7a', emissiveIntensity: 1.2 })
const SHRINE_WOOD = mat('#8a6a48', { roughness: 0.9 })
const SHRINE_RED = mat('#a24a36', { roughness: 0.6 })

// 큰 나무 (줄기 + 덩어리 잎)
function Tree({ p, h = 8, r = 0.35, leaf = LEAF, crown = 2.6, s = 0 }) {
  const blobs = useMemo(() => range(5).map((i) => [(rnd(s + i) - 0.5) * crown, h * (0.78 + rnd(s + i + 9) * 0.22), (rnd(s + i + 17) - 0.5) * crown, crown * (0.55 + rnd(s + i + 31) * 0.35)]), [h, crown, s])
  return (
    <group position={p}>
      <Cyl p={[0, h * 0.42, 0]} rad={r} h={h * 0.84} m={BARK} />
      {blobs.map(([x, y, z, rr], i) => (
        <mesh key={i} geometry={GEO.ico} material={i % 2 ? leaf : LEAF_DEEP} position={[x, y, z]} scale={rr} />
      ))}
    </group>
  )
}
// 석등 (11/30 다시 만듦: 상자+원뿔이라 작은 집처럼 보였음) — 육각 받침·기둥·받침대 → 네 면에 창이 난 불집 → 처마가 퍼진 육각 갓 → 보주
// glow=false면 불 꺼진 석등 (창 안쪽이 어두움)
const LANTERN_DARK = mat('#3a3a34', { roughness: 1 })
function StoneLantern({ p, glow = true }) {
  const fire = glow ? LANTERN_GLOW : LANTERN_DARK
  return (
    <group position={p}>
      <mesh material={ROCK} position={[0, 0.09, 0]}>
        <cylinderGeometry args={[0.4, 0.46, 0.18, 6]} />
      </mesh>
      <mesh material={ROCK} position={[0, 0.53, 0]}>
        <cylinderGeometry args={[0.11, 0.14, 0.7, 8]} />
      </mesh>
      <mesh material={ROCK} position={[0, 0.95, 0]}>
        <cylinderGeometry args={[0.34, 0.24, 0.14, 6]} />
      </mesh>
      {/* 불집: 돌 틀 + 앞뒤·양옆으로 뚫린 창 (안쪽 빛) */}
      <Box p={[0, 1.21, 0]} s={[0.4, 0.38, 0.4]} m={ROCK} />
      <Box p={[0, 1.22, 0]} s={[0.2, 0.2, 0.42]} m={fire} />
      <Box p={[0, 1.22, 0]} s={[0.42, 0.2, 0.2]} m={fire} />
      {/* 갓: 처마 판 + 육각 지붕 + 보주 */}
      <mesh material={ROCK} position={[0, 1.42, 0]}>
        <cylinderGeometry args={[0.5, 0.5, 0.05, 6]} />
      </mesh>
      <mesh material={ROCK} position={[0, 1.57, 0]}>
        <coneGeometry args={[0.47, 0.26, 6]} />
      </mesh>
      <mesh material={ROCK} position={[0, 1.74, 0]} scale={[0.08, 0.09, 0.08]}>
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
      <mesh material={ROCK} position={[0, 1.84, 0]} scale={[0.04, 0.08, 0.04]}>
        <coneGeometry args={[1, 1, 6]} />
      </mesh>
    </group>
  )
}
function Boulder({ p, s = 1, moss = false, seed = 0 }) {
  return <mesh geometry={GEO.rock} material={moss ? ROCK_MOSS : ROCK} position={p} scale={[s * (0.9 + rnd(seed) * 0.4), s * (0.6 + rnd(seed + 3) * 0.3), s * (0.9 + rnd(seed + 5) * 0.4)]} rotation={[0, rnd(seed + 7) * 6, 0]} />
}

// ── ② 산 위 신체 사당 ─────────────────────────
// stair: { z0, z1, h, w, top }. 계단 디딤판은 생성 스크립트의 계단 겉모습(C 이끼 정원)
export function ShintaiShrine({ w, d, stair }) {
  const { z0, z1, h, w: sw, top } = stair
  const len = z0 - z1
  const yAt = (z) => (z >= z0 ? 0 : z <= z1 ? h : (h * (z0 - z)) / len)
  const tz = z1 - top / 2 // 위 마당 가운데
  const cliffs = useMemo(() => {
    const out = []
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1
      const z = z0 + 1 - (i >> 1) * 1.9
      // (11/26 점검) 계단 높이만큼 공중에 뜨던 바위 → 땅에 박고, 계단이 높아질수록 큰 바위로 (벼랑처럼 쌓여 보이게)
      // (11/30) 큰 바위가 계단 위까지 넓게 덮어 어수선했음 → 크기 상한을 두고, 바위 크기만큼 계단에서 떨어뜨림
      const s = Math.min(3.2, 1.2 + rnd(i + 40) * 0.9 + yAt(z) * 0.55)
      out.push({ p: [side * (sw / 2 + 0.45 + s * 1.2), yAt(z) * 0.3, z], s, seed: i })
    }
    return out
  }, [z0, sw])
  // 위 마당 분화구 테두리: 안쪽 줄(낮은 이끼 바위) + 바깥 줄(높은 바위, 뒤의 호수·난간을 가림). 계단 쪽(+z)은 비움
  const rim = useMemo(() => {
    const out = []
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2
      if (Math.sin(a) > 0.62) continue
      out.push({ p: [Math.cos(a) * 5.0, 0.25, Math.sin(a) * 2.35], s: 0.75 + rnd(i + 60) * 0.45, moss: true, seed: i + 60 })
    }
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2
      if (Math.sin(a) > 0.5) continue
      // 뒤쪽(-z)일수록 높게 — 사당 뒤로 보이던 호수·난간을 가림 (11/30 화면 확인)
      const back = Math.max(0, -Math.sin(a))
      out.push({ p: [Math.cos(a) * 5.8, 0.6 + back * 0.4, Math.sin(a) * 2.9], s: 1.4 + rnd(i + 140) * 0.6 + back * 0.9, moss: i % 2 === 0, seed: i + 140 })
    }
    return out
  }, [])
  // 마당 풀포기 + 계단 끝에서 사당까지 디딤돌
  const tufts = useMemo(
    () =>
      range(46).map((i) => {
        const a = rnd(i + 300) * Math.PI * 2
        const r = 0.55 + rnd(i + 330) * 0.42
        return { p: [Math.cos(a) * r * 4.6, 0.12, Math.sin(a) * r * 2.3], s: [0.14, 0.24 + rnd(i + 360) * 0.18, 0.14], c: i % 3 ? '#5f8a3e' : '#7a9a4a' }
      }),
    [],
  )
  const steps = useMemo(() => range(4).map((i) => ({ p: [(i % 2 ? 0.18 : -0.15), 0.03, 2.55 - i * 0.62], s: [0.55, 0.06, 0.42], c: i % 2 ? '#9a968c' : '#8d8a82' })), [])
  return (
    <group>
      <ScenePad w={w} d={d} color="#6f7f58" />
      {/* 계단 양옆 바위 벼랑 (산을 오르는 느낌) + 삼나무 */}
      {cliffs.map((c, i) => (
        <Boulder key={i} p={c.p} s={c.s} moss={i % 2 === 0} seed={c.seed} />
      ))}
      {[[-1, 2], [1, -1], [-1, -4], [1, 3.5]].map(([s, z], i) => (
        <Tree key={i} p={[s * (sw / 2 + 4.2), 0, z]} h={11 + yAt(z) * 0.5} r={0.4} crown={2.2} leaf={LEAF_DEEP} s={i * 11} />
      ))}
      {/* 위 마당: 분화구 테두리처럼 둘러선 이끼 바위 */}
      <group position={[0, h, tz]}>
        <ScenePad w={12} d={top} color="#6a8a4a" inset={0.4} />
        {rim.map((b, i) => (
          <Boulder key={i} p={b.p} s={b.s} moss={b.moss} seed={b.seed} />
        ))}
        <Instances geometry={GEO.cone} material={TUFT_MAT} items={tufts} />
        <Instances geometry={GEO.cyl8} material={TUFT_MAT} items={steps} />
        {/* 거대한 신목 + 뿌리 밑 바위 사당 (자리·굵기는 생성 스크립트 판정과 같게: 줄기 z -10.1, 뿌리 바위 -9.8, 사당 -8.1) */}
        <group position={[0, 0, -0.5]}>
          <SacredTree />
          {/* 작은 바위 사당 (뿌리 사이, 앞) */}
          <group position={[0, 0, 1.4]}>
            <Hokora />
          </group>
        </group>
        {[-1, 1].map((s) => (
          <StoneLantern key={s} p={[s * 2.6, 0, 1.6]} />
        ))}
      </group>
    </group>
  )
}

// ── ② 신목: 아래로 넓어지는 줄기 + 껍질 골 + 바위를 감싸 내려오는 굵은 뿌리 + 굵은 가지 + 금줄·시데·짚술 ──
// 줄기 중심 (0, -0.6). 줄기 바닥 y 1.0 (뿌리 바위 위), 꼭대기 y 8.0
const TRUNK_Z = -0.6
const TRUNK_R0 = 1.5 // 바닥 반지름
const TRUNK_R1 = 1.05 // 꼭대기 반지름
const trunkR = (y) => TRUNK_R0 - ((TRUNK_R0 - TRUNK_R1) * (y - 1)) / 7
const BARK_DARK = mat('#3f3428', { roughness: 1, flat: true })
const ROPE_DARK = mat('#b49a62', { roughness: 0.9 })
const TUFT_MAT = mat('#ffffff', { roughness: 1, flat: true })
const CERAMIC = mat('#f4f1ea', { roughness: 0.4 })
const COPPER_ROOF = mat('#4f6b5e', { roughness: 0.7, flat: true })
const DOOR_DARK = mat('#2e2218', { roughness: 0.9 })
// 시데(번개 모양 종이) 한 장: 위 끝이 줄에 걸림, 아래로 지그재그
function shideGeometry(wd = 0.16, ht = 0.5) {
  const s = new THREE.Shape()
  const q = ht / 4
  s.moveTo(-wd / 2, 0)
  s.lineTo(wd / 2, 0)
  s.lineTo(wd / 2, -q)
  s.lineTo(0, -q)
  s.lineTo(0, -2 * q)
  s.lineTo(wd / 2, -2 * q)
  s.lineTo(wd / 2, -3 * q)
  s.lineTo(0, -3 * q)
  s.lineTo(0, -4 * q)
  s.lineTo(-wd / 2, -4 * q)
  s.lineTo(-wd / 2, -3 * q)
  s.lineTo(-wd, -3 * q)
  s.lineTo(-wd, -2 * q)
  s.lineTo(-wd / 2, -2 * q)
  s.lineTo(-wd / 2, -q)
  s.lineTo(-wd, -q)
  s.lineTo(-wd, 0)
  s.lineTo(-wd / 2, 0)
  return new THREE.ShapeGeometry(s)
}

function SacredTree() {
  const geo = useMemo(() => {
    // 뿌리: 줄기 옆구리(y 2.3)에서 바위를 타고 땅까지 휘어 내려옴. 앞(+z, 사당 쪽)은 사당을 양옆에서 감싸게 벌림
    const angles = [Math.PI / 2 - 0.62, Math.PI / 2 + 0.62, Math.PI / 2 + 1.55, Math.PI / 2 - 1.55, Math.PI / 2 + 2.45, Math.PI / 2 - 2.45, -Math.PI / 2]
    const roots = []
    angles.forEach((a, i) => {
      const reach = 2.9 + rnd(i + 500) * 0.6
      const pt = (r, y) => new THREE.Vector3(Math.cos(a) * r, y, TRUNK_Z + Math.sin(a) * r)
      const curve = new THREE.CatmullRomCurve3([pt(TRUNK_R0 - 0.35, 2.5), pt(TRUNK_R0 + 0.15, 1.7), pt(TRUNK_R0 + 0.8, 1.0), pt(reach - 0.4, 0.35), pt(reach, 0.02)])
      roots.push(new THREE.TubeGeometry(curve, 20, 0.3 - (i % 3) * 0.03, 8, false))
      // 뿌리 밑동은 더 굵게 (가늘어지는 느낌)
      const base = new THREE.CatmullRomCurve3([pt(TRUNK_R0 - 0.45, 2.7), pt(TRUNK_R0 + 0.05, 1.9), pt(TRUNK_R0 + 0.55, 1.25)])
      roots.push(new THREE.TubeGeometry(base, 10, 0.42, 8, false))
    })
    return { roots, shide: shideGeometry() }
  }, [])
  useEffect(() => () => [...geo.roots, geo.shide].forEach((g) => g.dispose()), [geo])
  const ropeY = 3.2
  const ropeR = trunkR(ropeY) + 0.1
  const shideAngles = range(10).map((i) => (i / 10) * Math.PI * 2 + 0.31)
  return (
    <group>
      {/* 뿌리 밑 바위 (이끼) + 뿌리 사이 작은 바위 */}
      <mesh geometry={GEO.rock} material={ROCK_MOSS} position={[0, 0.9, -0.3]} scale={[2.0, 1.4, 1.8]} />
      <Boulder p={[-1.9, 0.2, 0.9]} s={0.55} moss seed={410} />
      <Boulder p={[2.0, 0.2, 0.6]} s={0.5} moss seed={420} />
      {/* 줄기: 아래로 넓어짐 */}
      <mesh position={[0, 4.5, TRUNK_Z]} material={BARK_OLD}>
        <cylinderGeometry args={[TRUNK_R1, TRUNK_R0, 7, 14]} />
      </mesh>
      {/* 껍질 골 (세로 능선, 줄기 기울기를 따라 안쪽으로 기움) */}
      {range(12).map((i) => {
        const a = (i / 12) * Math.PI * 2 + 0.13
        const r = trunkR(4.5) - 0.02
        return (
          <group key={i} position={[Math.cos(a) * r, 4.5, TRUNK_Z + Math.sin(a) * r]} rotation={[0, -a, 0]}>
            <mesh material={BARK_DARK} rotation={[0, 0, (TRUNK_R0 - TRUNK_R1) / 7]} scale={[0.16, 6.7 - (i % 3) * 0.6, 0.2]}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
          </group>
        )
      })}
      {geo.roots.map((g, i) => (
        <mesh key={i} geometry={g} material={i % 2 ? BARK_OLD : BARK_DARK} />
      ))}
      {/* 굵은 가지 3개 → 잎 덩어리 */}
      {[0.4, 2.5, 4.4].map((a, i) => (
        <group key={i} position={[0, 7.2, TRUNK_Z]} rotation={[0, -a, 0]}>
          <mesh material={BARK_OLD} position={[1.1, 0.7, 0]} rotation={[0, 0, -0.9]} scale={[0.32, 2.6, 0.32]}>
            <cylinderGeometry args={[0.7, 1, 1, 8]} />
          </mesh>
        </group>
      ))}
      {range(11).map((i) => (
        <mesh key={i} geometry={GEO.ico} material={i % 2 ? LEAF : LEAF_DEEP} position={[(rnd(i + 80) - 0.5) * 7, 8 + rnd(i + 90) * 2.8, TRUNK_Z + (rnd(i + 99) - 0.5) * 6]} scale={2.2 + rnd(i + 70) * 1.4} />
      ))}
      {/* 금줄(시메나와): 줄기에 붙는 굵은 줄 + 꼬임 무늬 */}
      <mesh position={[0, ropeY, TRUNK_Z]} rotation={[Math.PI / 2, 0, 0]} material={ROPE}>
        <torusGeometry args={[ropeR, 0.14, 8, 36]} />
      </mesh>
      {range(26).map((i) => {
        const a = (i / 26) * Math.PI * 2
        return (
          <group key={i} position={[Math.cos(a) * ropeR, ropeY, TRUNK_Z + Math.sin(a) * ropeR]} rotation={[0, -a, 0]}>
            <mesh material={ROPE_DARK} position={[0.09, 0, 0]} rotation={[0.7, 0, 0]} scale={[0.04, 0.3, 0.05]}>
              <boxGeometry args={[1, 1, 1]} />
            </mesh>
          </group>
        )
      })}
      {/* 시데 (번개 모양 흰 종이) — 바깥을 보게 */}
      {shideAngles.map((a, i) => (
        <mesh key={i} geometry={geo.shide} material={PAPER} position={[Math.cos(a) * (ropeR + 0.16), ropeY - 0.08, TRUNK_Z + Math.sin(a) * (ropeR + 0.16)]} rotation={[0, Math.PI / 2 - a, 0]} />
      ))}
      {/* 짚술 (앞쪽 세 가닥, 위는 좁고 아래로 퍼짐) */}
      {[Math.PI / 2 - 0.45, Math.PI / 2, Math.PI / 2 + 0.45].map((a, i) => (
        <mesh key={i} material={ROPE_DARK} position={[Math.cos(a) * (ropeR + 0.12), ropeY - 0.32, TRUNK_Z + Math.sin(a) * (ropeR + 0.12)]} scale={[0.09, 0.42, 0.09]}>
          <coneGeometry args={[1, 1, 6]} />
        </mesh>
      ))}
    </group>
  )
}

// ── ② 바위 사당(호코라): 2단 돌 받침 + 나무 사당(박공 동판 지붕·용마루·치기) + 문 + 앞 금줄·시데 + 공물(술병·쌀 접시) ──
// 판정 상자 [1.2, 1.6, 0.9] 안에 들어가게 (앞 = +z)
function Hokora() {
  const shide = useMemo(() => shideGeometry(0.07, 0.2), [])
  useEffect(() => () => shide.dispose(), [shide])
  return (
    <group>
      <Box p={[0, 0.12, 0]} s={[1.2, 0.24, 0.9]} m={ROCK} />
      <Box p={[0, 0.34, -0.04]} s={[0.92, 0.2, 0.7]} m={ROCK_MOSS} />
      {/* 몸체 + 네 기둥 */}
      <Box p={[0, 0.72, -0.06]} s={[0.58, 0.56, 0.44]} m={SHRINE_WOOD} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} p={[sx * 0.31, 0.72, -0.06 + sz * 0.23]} s={[0.06, 0.58, 0.06]} c="#5e4630" />))}
      {/* 문 두 짝 + 문고리 */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Box p={[s * 0.13, 0.7, 0.165]} s={[0.24, 0.4, 0.02]} m={DOOR_DARK} />
          <Box p={[s * 0.13, 0.7, 0.177]} s={[0.18, 0.02, 0.006]} c="#5e4630" />
          <Box p={[s * 0.03, 0.7, 0.18]} s={[0.025, 0.025, 0.01]} c="#c9a640" />
        </group>
      ))}
      {/* 박공 지붕(동판, 녹청) + 용마루 + 양 끝 치기(X자 나무) */}
      {[-1, 1].map((s) => (
        <mesh key={s} material={COPPER_ROOF} position={[s * 0.2, 1.1, -0.06]} rotation={[0, 0, -s * 0.6]} scale={[0.5, 0.045, 0.74]}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
      <Box p={[0, 1.25, -0.06]} s={[0.08, 0.07, 0.78]} c="#3e5449" />
      {[-1, 1].map((sz) =>
        [-1, 1].map((sx) => (
          <mesh key={`${sz}${sx}`} material={SHRINE_WOOD} position={[sx * 0.05, 1.33, -0.06 + sz * 0.36]} rotation={[0, 0, sx * 0.55]} scale={[0.03, 0.26, 0.03]}>
            <boxGeometry args={[1, 1, 1]} />
          </mesh>
        )),
      )}
      {/* 앞 금줄 + 작은 시데 2장 */}
      <Box p={[0, 0.98, 0.2]} s={[0.68, 0.04, 0.04]} m={ROPE} />
      {[-0.17, 0.17].map((x) => (
        <mesh key={x} geometry={shide} material={PAPER} position={[x + 0.035, 0.96, 0.225]} />
      ))}
      {/* 공물: 하얀 술병 두 개 + 쌀 접시 */}
      {[-0.32, 0.32].map((x) => (
        <group key={x} position={[x, 0.44, 0.24]}>
          <Cyl p={[0, 0.07, 0]} rad={0.045} h={0.14} m={CERAMIC} />
          <Cyl p={[0, 0.17, 0]} rad={0.018} h={0.07} m={CERAMIC} />
        </group>
      ))}
      <Cyl p={[0, 0.46, 0.26]} rad={0.08} h={0.02} m={CERAMIC} />
      <mesh material={CERAMIC} position={[0, 0.48, 0.26]} scale={[0.055, 0.03, 0.055]}>
        <sphereGeometry args={[1, 8, 6]} />
      </mesh>
    </group>
  )
}

// ── ③ 등나무 꽃 숲길 ─────────────────────────
// (11/30 다시 만듦) 원뿔 꽃이 고드름처럼 보였음 → 작은 꽃 구슬이 층층이 달린 송이(위 연보라·굵게 → 아래 진보라·가늘게)
// 나무 격자 시렁이 길 위를 덮고 꽃은 시렁에 매달림 · 두 줄기가 꼬여 오르는 덩굴 · 돌판 디딤길 + 떨어진 꽃잎
// 길 끝 「藤」 돌비석 + 뒤 꽃 커튼(길 끝 산울타리 가림) · 양옆 대나무 울타리(난간·줄 조명 가림)
// 줄기 자리(x ±3.4, z 9 - k*4.4)는 생성 스크립트 충돌 기둥(jm_scene3_trunk_*)과 같게 둠
const WISTERIA_TOP = 3.95 // 꽃이 매달리는 높이 (시렁 바로 아래)
const BLOOM_LEVELS = ['#f1e4fb', '#dfc6f5', '#c6a3ea', '#a97cd8', '#8c5cc2', '#7046a8'] // 위 → 아래
const BLOOM_GEO = new THREE.IcosahedronGeometry(1, 0) // 꽃 구슬 하나 (면 20개로 가볍게)
// 인스턴스 색을 곱함 + 은은한 보랏빛 (11/30 화면 확인: 아래에서 올려다보면 그늘져 전부 남보라로 보여서 발광을 올림)
const BLOOM_MAT = mat('#ffffff', { emissive: '#6a3a9a', emissiveIntensity: 0.55, roughness: 0.7, flat: true })
const PERGOLA_WOOD = mat('#6e5236', { roughness: 0.9 })
const BAMBOO_MAT = mat('#ffffff', { roughness: 0.6 })
const STELE_TEX_CACHE = {}

// 꽃송이 하나 = 층마다 구슬 몇 개 (위 3 → 아래 1), 아래로 갈수록 작고 진하게
function pushBloom(out, x, z, top, len, seed) {
  const n = BLOOM_LEVELS.length
  for (let j = 0; j < n; j++) {
    const y = top - (j + 0.5) * (len / n)
    const r = 0.12 * (1 - j * 0.11)
    const count = j < 2 ? 3 : j < 4 ? 2 : 1
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + seed * 1.7 + j * 0.9
      const off = count > 1 ? r * 0.75 : 0
      out.push({ p: [x + Math.cos(a) * off, y, z + Math.sin(a) * off], s: [r, r * 1.15, r], c: BLOOM_LEVELS[j] })
    }
  }
}

export function WisteriaPath({ w, d }) {
  const trunks = useMemo(() => {
    const out = []
    for (const side of [-1, 1]) for (let k = 0; k < 5; k++) out.push([side * 3.4, 9 - k * 4.4])
    return out
  }, [])
  const zEnd = -11.2 // 꽃 커튼 자리
  const blooms = useMemo(() => {
    const out = []
    // 시렁 아래 꽃송이 (길 위 + 양옆)
    for (let i = 0; i < 170; i++) {
      const x = (rnd(i * 5 + 13) - 0.5) * 7.6
      const z = 11 - rnd(i * 3 + 7) * 21.6
      const len = 0.8 + rnd(i * 7 + 3) * 0.9 + (Math.abs(x) > 2 ? 0.3 : 0)
      pushBloom(out, x, z, WISTERIA_TOP - Math.abs(x) * 0.03, len, i)
    }
    // 길 끝 꽃 커튼: 더 길고 촘촘하게
    for (let i = 0; i < 46; i++) {
      const x = -4.2 + (i / 45) * 8.4 + (rnd(i + 900) - 0.5) * 0.15
      pushBloom(out, x, zEnd + (rnd(i + 950) - 0.5) * 0.35, 4.2, 1.7 + rnd(i + 990) * 0.8, i + 300)
    }
    return out
  }, [])
  // 떨어진 꽃잎: 길 위·양옆에 흩어짐
  const petals = useMemo(
    () =>
      range(260).map((i) => ({
        p: [(rnd(i + 300) - 0.5) * (i % 3 ? 4.2 : 8), 0.045, 11 - rnd(i + 400) * 22],
        s: [0.07, 0.008, 0.05],
        r: [0, rnd(i + 450) * 6, 0],
        c: BLOOM_LEVELS[1 + (i % 4)],
      })),
    [],
  )
  // 돌판 디딤길 (길 가운데, 살짝 엇갈리게)
  const slabs = useMemo(
    () =>
      range(24).map((i) => ({
        p: [(rnd(i + 1200) - 0.5) * 0.3, 0.05, 10.6 - i * 0.92],
        s: [1.3 + rnd(i + 1210) * 0.3, 0.06, 0.62],
        r: [0, (rnd(i + 1220) - 0.5) * 0.12, 0],
        c: i % 3 ? '#8f8b80' : '#9d998e',
      })),
    [],
  )
  // 시렁: 줄기 위 가로보(길을 가로지름) + 세로 도리 5줄 + 위 살
  const pergola = useMemo(() => {
    const out = []
    for (let k = 0; k < 5; k++) out.push({ p: [0, 4.05, 9 - k * 4.4], s: [8.0, 0.16, 0.16], c: '#6e5236' })
    out.push({ p: [0, 4.05, zEnd], s: [8.6, 0.16, 0.16], c: '#6e5236' })
    for (const x of [-3.4, -1.7, 0, 1.7, 3.4]) out.push({ p: [x, 4.22, -0.6], s: [0.12, 0.12, 23.4], c: '#7a5c3e' })
    for (let i = 0; i < 26; i++) out.push({ p: [0, 4.33, 11.2 - i * 0.9], s: [7.4, 0.05, 0.07], c: '#856748' })
    for (const x of [-4.2, 4.2]) out.push({ p: [x, 2.15, zEnd], s: [0.18, 4.3, 0.18], c: '#5e4630' }) // 커튼 보 기둥
    return out
  }, [])
  // 시렁 위 잎 (납작한 덩어리)
  const leaves = useMemo(() => range(22).map((i) => ({ p: [(rnd(i + 1300) - 0.5) * 8, 4.45 + rnd(i + 1310) * 0.2, 11 - (i / 21) * 22.4], s: [1.6 + rnd(i + 1320), 0.35, 1.3 + rnd(i + 1330) * 0.6], c: i % 2 ? '#3f6e34' : '#4f7f3a' })), [])
  // 대나무 울타리 (길 양옆 x ±5.4): 세로 대나무 + 가로 띠 3줄
  const bamboo = useMemo(() => {
    const out = []
    for (const side of [-1, 1]) {
      for (let i = 0; i < 150; i++) {
        const z = 11.4 - i * 0.15
        const hh = 1.75 + rnd(i * 2 + (side > 0 ? 1 : 0)) * 0.12
        out.push({ p: [side * 5.4, hh / 2, z], s: [0.055, hh, 0.055], c: i % 4 === 0 ? '#8e9a4e' : i % 3 ? '#a3ae62' : '#b4b872' })
      }
    }
    return out
  }, [])
  const fenceBands = useMemo(() => [-1, 1].flatMap((side) => [0.35, 0.95, 1.55].map((y) => ({ p: [side * 5.33, y, -0.1], s: [0.05, 0.07, 22.6], c: '#3a2a1e' }))), [])
  // 덩굴 줄기: 두 가닥이 꼬여 오르고(나선), 위에서 시렁을 따라 길 쪽으로 뻗음
  const vineGeo = useMemo(() => {
    const helix = (phase) =>
      new THREE.CatmullRomCurve3(
        range(16).map((i) => {
          const t = i / 15
          const a = phase + t * Math.PI * 3
          return new THREE.Vector3(Math.cos(a) * 0.17, t * 4.1, Math.sin(a) * 0.17)
        }),
      )
    const arm = (dir) => new THREE.CatmullRomCurve3([new THREE.Vector3(0, 3.9, 0), new THREE.Vector3(dir * 0.6, 4.35, 0.2), new THREE.Vector3(dir * 1.5, 4.3, -0.15), new THREE.Vector3(dir * 2.4, 4.4, 0.1)])
    return {
      a: new THREE.TubeGeometry(helix(0), 40, 0.14, 7, false),
      b: new THREE.TubeGeometry(helix(Math.PI), 40, 0.12, 7, false),
      armL: new THREE.TubeGeometry(arm(1), 16, 0.08, 6, false), // 왼쪽(-x) 줄기에서 길 쪽(+x)으로
      armR: new THREE.TubeGeometry(arm(-1), 16, 0.08, 6, false),
    }
  }, [])
  useEffect(() => () => Object.values(vineGeo).forEach((g) => g.dispose()), [vineGeo])
  const steleTex = useMemo(() => (STELE_TEX_CACHE.t ??= getJpSignTexture('藤', '#7d7a70', '#2a2420', 0.62)), [])
  const flies = useRef(null)
  const flySeeds = useMemo(() => range(24).map((i) => ({ x: (rnd(i + 500) - 0.5) * 9, z: 10 - rnd(i + 600) * 20, y: 0.8 + rnd(i + 700) * 2, p: rnd(i + 800) * 6.28 })), [])
  const flyTmp = useMemo(() => new THREE.Object3D(), [])
  useFrame(({ clock }) => {
    const m = flies.current
    if (!m) return
    const t = clock.elapsedTime
    flySeeds.forEach((f, i) => {
      flyTmp.position.set(f.x + Math.sin(t * 0.6 + f.p) * 0.6, f.y + Math.sin(t * 1.3 + f.p) * 0.3, f.z + Math.cos(t * 0.5 + f.p) * 0.6)
      flyTmp.scale.setScalar(0.025 + 0.02 * Math.max(0, Math.sin(t * 2 + f.p)))
      flyTmp.updateMatrix()
      m.setMatrixAt(i, flyTmp.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  })
  const gravel = useMemo(() => getTiledTexture('gardenPath', 1.5, d / 2.4), [d])
  return (
    <group>
      <ScenePad w={w} d={d} color="#4f5a3e" />
      <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.2, d - 2]} />
        <primitive object={texMat(gravel)} attach="material" />
      </mesh>
      <Instances geometry={GEO.box} material={TUFT_MAT} items={slabs} />
      <Instances geometry={GEO.box} material={TUFT_MAT} items={petals} />
      {/* 덩굴 줄기 (두 가닥 꼬임) + 시렁을 따라 길 쪽으로 뻗는 가지 */}
      {trunks.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh geometry={vineGeo.a} material={BARK} />
          <mesh geometry={vineGeo.b} material={BARK_OLD} />
          <mesh geometry={x < 0 ? vineGeo.armL : vineGeo.armR} material={BARK} />
        </group>
      ))}
      <Instances geometry={GEO.box} material={TUFT_MAT} items={pergola} />
      <Instances geometry={GEO.ico} material={TUFT_MAT} items={leaves} />
      <Instances geometry={BLOOM_GEO} material={BLOOM_MAT} items={blooms} />
      {/* 돌등 줄 (길 양옆) */}
      {[-1, 1].map((s) => [6.8, 0.2, -6.4].map((z) => <StoneLantern key={`${s}${z}`} p={[s * 2.2, 0, z]} />))}
      {/* 양옆 대나무 울타리 */}
      <Instances geometry={GEO.cyl8} material={BAMBOO_MAT} items={bamboo} />
      <Instances geometry={GEO.box} material={TUFT_MAT} items={fenceBands} />
      <instancedMesh ref={flies} args={[null, mat('#f3ff9a', { emissive: '#d8ff5a', emissiveIntensity: 2 }), flySeeds.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 4]} />
      </instancedMesh>
      {/* 길 끝 「藤」 돌비석 (받침 + 비석 + 새긴 글자, 앞 = +z 입구 쪽) */}
      <group position={[0, 0, -10.3]}>
        <Box p={[0, 0.12, 0]} s={[1.3, 0.24, 0.8]} m={ROCK} />
        <Box p={[0, 0.3, 0]} s={[1.0, 0.14, 0.6]} m={ROCK_MOSS} />
        <Box p={[0, 1.22, 0]} s={[0.72, 1.7, 0.32]} m={ROCK} />
        <mesh position={[0, 2.1, 0]} material={ROCK} rotation={[0, 0, Math.PI / 4]} scale={[0.255, 0.255, 0.32]}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        <mesh position={[0, 1.35, 0.165]}>
          <planeGeometry args={[0.52, 0.84]} />
          <meshStandardMaterial map={steleTex} roughness={1} />
        </mesh>
      </group>
    </group>
  )
}

// ── ④ 이끼 숲과 신령의 연못 ─────────────────────
const POND = new THREE.MeshStandardMaterial({ color: '#3d6f6a', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.9 })
const MIST = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide })
const SHAFT = new THREE.MeshBasicMaterial({ color: '#fff6d8', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide })
export function MossForest({ w, d, pond }) {
  const giants = [[-9, -6], [10.5, 5], [-11, 6]]
  const ferns = useMemo(() => range(70).map((i) => {
    const x = (rnd(i + 900) - 0.5) * (w - 3)
    const z = (rnd(i + 950) - 0.5) * (d - 3)
    if (Math.hypot((x - pond.x) / pond.rx, (z - pond.z) / pond.rz) < 1.15) return null
    return { p: [x, 0.25, z], s: [0.45, 0.3, 0.45], r: [0, rnd(i) * 6, 0] }
  }).filter(Boolean), [w, d, pond])
  const ripple = useRef(null)
  useFrame(({ clock }) => {
    if (ripple.current) ripple.current.position.y = 0.12 + Math.sin(clock.elapsedTime * 0.8) * 0.01
  })
  return (
    <group>
      <ScenePad w={w} d={d} color="#4f7a34" />
      {/* 거대한 고목 3그루 (뿌리가 퍼진 이끼 낀 줄기) */}
      {giants.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <Cyl p={[0, 6, 0]} rad={1.15} h={12} m={BARK_OLD} />
          {range(5).map((k) => {
            const a = (k / 5) * Math.PI * 2 + i
            return <Cyl key={k} p={[Math.cos(a) * 1.3, 0.5, Math.sin(a) * 1.3]} rad={0.32} h={1.4} m={MOSS} r={[Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6]} />
          })}
          <Cyl p={[0, 1.2, 0]} rad={1.2} h={1.6} m={MOSS} />
          {range(6).map((k) => (
            <mesh key={k} geometry={GEO.ico} material={k % 2 ? LEAF_DEEP : LEAF} position={[(rnd(i * 10 + k) - 0.5) * 7, 11 + rnd(i * 10 + k + 5) * 3, (rnd(i * 10 + k + 9) - 0.5) * 7]} scale={2.8 + rnd(k + i) * 1.3} />
          ))}
        </group>
      ))}
      {/* 이끼 바위 + 고사리 */}
      {range(10).map((i) => (
        <Boulder key={i} p={[(rnd(i + 120) - 0.5) * (w - 4), 0.25, (rnd(i + 140) - 0.5) * (d - 4)]} s={0.6 + rnd(i + 160) * 0.8} moss seed={i + 120} />
      ))}
      <Instances geometry={GEO.cone} material={mat('#5f9a3a', { flat: true })} items={ferns} />
      {/* 연못: 이끼 둑 + 물 + 가운데 작은 섬과 마른 나무 */}
      <group position={[pond.x, 0, pond.z]}>
        <mesh position={[0, 0.06, 0]} scale={[pond.rx + 0.6, 1, pond.rz + 0.6]} material={MOSS}>
          <cylinderGeometry args={[1, 1, 0.12, 36]} />
        </mesh>
        <mesh ref={ripple} position={[0, 0.12, 0]} scale={[pond.rx, 1, pond.rz]} material={POND}>
          <cylinderGeometry args={[1, 1, 0.02, 36]} />
        </mesh>
        <mesh position={[1, 0.25, -0.5]} scale={[1.4, 0.4, 1.1]} material={MOSS}>
          <sphereGeometry args={[1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <Cyl p={[1, 1.6, -0.5]} rad={0.15} h={2.6} m={BARK_OLD} r={[0, 0, 0.15]} />
        <Cyl p={[1.5, 2.6, -0.5]} rad={0.07} h={1.2} m={BARK_OLD} r={[0, 0, -0.8]} />
        {range(3).map((i) => (
          <mesh key={i} position={[0, 0.4 + i * 0.4, 0]} rotation={[-Math.PI / 2, 0, i]} material={MIST}>
            <circleGeometry args={[pond.rx * (1.1 + i * 0.15), 24]} />
          </mesh>
        ))}
      </group>
      {/* 숲 사이 빛줄기 */}
      {[[-3, 2], [6, -4], [-6, -2]].map(([x, z], i) => (
        <mesh key={i} position={[x, 6, z]} rotation={[0.25, i, 0.15]} material={SHAFT}>
          <cylinderGeometry args={[0.6, 2.2, 12, 10, 1, true]} />
        </mesh>
      ))}
    </group>
  )
}

// ── ⑥ 여름 숲 속 작은 신사 ─────────────────────
// stair: { z0, z1, h, w, top }. 계단 디딤판은 생성 스크립트 겉모습(C)
export function NatsumeShrine({ w, d, stair }) {
  const { z0, z1, h, w: sw, top } = stair
  const len = z0 - z1
  const yAt = (z) => (z >= z0 ? 0 : z <= z1 ? h : (h * (z0 - z)) / len)
  const tz = z1 - top / 2
  return (
    <group>
      <ScenePad w={w} d={d} color="#5a7f3a" />
      {/* 계단 양옆 우거진 여름 나무 (판정 = 줄기) */}
      {[-1, 1].map((s) => [0, 1, 2].map((k) => {
        const z = z0 - 2 - k * 4.6
        // (11/26 점검) 계단 높이만큼 공중에 떠 있던 나무 → 땅에서 자라게, 대신 그만큼 키를 키움
        return <Tree key={`${s}${k}`} p={[s * (sw / 2 + 2.4), 0, z]} h={9 + k + yAt(z) * 0.8} r={0.32} crown={3} leaf={LEAF_SUMMER} s={k * 7 + (s > 0 ? 3 : 0)} />
      }))}
      {[-1, 1].map((s) => (
        <Boulder key={s} p={[s * (sw / 2 + 0.6), 0.2, z0 - 0.5]} s={0.6} moss seed={s + 10} />
      ))}
      {/* 위 마당: 작은 붉은 도리이 → 사당 (방울 줄, 새전함) + 옆 과자 노점 */}
      <group position={[0, h, 0]}>
        {/* (11/26 점검) 위 마당 풀밭은 단 가운데(tz)에 — 전엔 z 0에 있어 절반이 계단 위로 떠 삐져나왔음 */}
        <ScenePad w={11} d={top} color="#6a8a4a" inset={0.4} z={tz} />
        <group position={[0, 0, -4.2]}>
          {[-1, 1].map((s) => (
            <Cyl key={s} p={[s * 1.3, 1.5, 0]} rad={0.13} h={3} m={SHRINE_RED} />
          ))}
          <Box p={[0, 3.0, 0]} s={[3.6, 0.18, 0.24]} m={SHRINE_RED} />
          <Box p={[0, 2.55, 0]} s={[3.0, 0.12, 0.14]} m={SHRINE_RED} />
          <Box p={[0, 3.14, 0]} s={[3.9, 0.08, 0.3]} c="#2a1a12" />
        </group>
        <group position={[0, 0, tz + 0.5 - 0]}>
          <Box p={[0, 0.25, -5.6 + 5.6]} s={[2.4, 0.5, 2]} m={ROCK} />
        </group>
        <group position={[0, 0, -10.6]}>
          <Box p={[0, 0.3, 0]} s={[2.2, 0.6, 1.8]} m={ROCK} />
          <Box p={[0, 1.15, 0]} s={[1.6, 1.1, 1.3]} m={SHRINE_WOOD} />
          <mesh position={[0, 1.7, 0]} geometry={hipRoofGeometry(2.4, 2.0, 0.7, 0.08)}>
            <meshStandardMaterial color="#5e615f" flatShading side={THREE.DoubleSide} />
          </mesh>
          <Cyl p={[0, 1.6, 0.85]} rad={0.015} h={1.0} c="#a24a36" />
          <Ball p={[0, 2.05, 0.85]} rad={0.12} c="#d4a83e" />
          <Box p={[0, 0.85, 1.1]} s={[0.9, 0.5, 0.45]} c="#5a3d2a" />
          {range(5).map((i) => (
            <Box key={i} p={[-0.36 + i * 0.18, 1.11, 1.1]} s={[0.04, 0.02, 0.4]} c="#2a1a12" />
          ))}
        </group>
        {[-1, 1].map((s) => (
          <StoneLantern key={s} p={[s * 2.4, 0, -7.4]} glow={false} />
        ))}
        {/* 과자 노점 (쿠폰 가게 자리) */}
        <group position={[3.5, 0, -9]} rotation={[0, -0.6, 0]}>
          <Box p={[0, 0.5, 0]} s={[1.8, 1.0, 0.8]} c="#7a5634" />
          {[-0.8, 0.8].map((x) => (
            <Cyl key={x} p={[x, 1.3, -0.3]} rad={0.05} h={2.6} c="#5a3d2a" />
          ))}
          <Box p={[0, 2.6, -0.1]} s={[2.0, 0.08, 1.2]} c="#a24a36" />
          <mesh position={[0, 2.1, 0.32]}>
            <planeGeometry args={[1.6, 0.7]} />
            <GlowMaterial glow={0.4} map={getJpSignTexture('妖の菓子屋', '#f2ead8', '#2a1a10', 1.6 / 0.7)} side={THREE.DoubleSide} />
          </mesh>
          {range(5).map((i) => (
            <mesh key={i} position={[-0.6 + i * 0.3, 1.08, 0.1]} scale={[0.12, 0.08, 0.12]}>
              <sphereGeometry args={[1, 8, 6]} />
              <meshStandardMaterial color={i % 2 ? '#f2ead8' : '#c88a5a'} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  )
}

// 동쪽 단 → ④ 숲으로 내려가는 비탈 돌길 그림 (생성 스크립트의 jm_crossing_slope와 같은 자리, 소품 기준 = 비탈 아래 끝)
export function JmSlopeRoad({ item }) {
  const [w, h, len] = item.size
  const tilt = Math.atan2(h, len)
  const tex = useMemo(() => getTiledTexture('stone', w / 2, Math.hypot(len, h) / 2), [w, len, h])
  return (
    <group>
      <mesh position={[0, h / 2 + 0.05, -len / 2]} rotation={[-Math.PI / 2 + tilt, 0, 0]}>
        <planeGeometry args={[w, Math.hypot(len, h)]} />
        <primitive object={texMat(tex)} attach="material" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 + 0.15), h / 2 + 0.4, -len / 2]} rotation={[tilt, 0, 0]}>
          <boxGeometry args={[0.3, 0.8, Math.hypot(len, h)]} />
          <meshStandardMaterial color="#9d978c" roughness={1} />
        </mesh>
      ))}
      {range(3).map((i) => (
        <group key={i} position={[(i % 2 ? 1 : -1) * (w / 2 + 0.6), (h * (i + 0.5)) / 3, -((i + 0.5) * len) / 3]}>
          <Cyl p={[0, 1.6, 0]} rad={0.05} h={3.2} c="#2a2622" />
          <Ball p={[0, 3.25, 0]} rad={0.18} c="#fff2c8" />
        </group>
      ))}
    </group>
  )
}


// ── 바닥 풀 (11/25 밤 지민 요청: 풀이 많은 장면은 바닥에 풀이 좀 있게) ──
// item.size [w, _, d] = 이 조각 크기(14m 이하로 잘라 거리 숨기기가 되게), item.grass = { origin: [조각 가운데 x, z](장면 로컬), avoid: [...], density }
//   avoid: { strip: 반폭 } (가운데 길·계단 비움) | { ellipse: [x, z, rx, rz] } (연못 비움) — 장면 로컬 좌표
const GRASS_COLORS = ['#5f8f3e', '#6f9e48', '#4f7a34']
export function JmGrassTufts({ item }) {
  const [w, , d] = item.size
  const g = item.grass ?? {}
  const [ox, oz] = g.origin ?? [0, 0]
  const groups = useMemo(() => {
    const count = Math.min(220, Math.round(w * d * (g.density ?? 1.2)))
    const out = GRASS_COLORS.map(() => [])
    let seed = Math.round((ox * 31 + oz * 17 + w * 7) * 10)
    const r = () => srand(seed++ * 0.37)
    for (let i = 0; i < count; i++) {
      const x = (r() - 0.5) * w
      const z = (r() - 0.5) * d
      const sx = x + ox
      const sz = z + oz
      if ((g.avoid ?? []).some((a) => (a.strip ? Math.abs(sx) < a.strip : Math.hypot((sx - a.ellipse[0]) / a.ellipse[2], (sz - a.ellipse[1]) / a.ellipse[3]) < 1.05))) continue
      const h = 0.25 + r() * 0.35
      for (let k = 0; k < 3; k++) {
        out[Math.floor(r() * GRASS_COLORS.length)].push({ p: [x + (r() - 0.5) * 0.2, h / 2, z + (r() - 0.5) * 0.2], s: [0.045, h, 0.045], r: [(r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7] })
      }
    }
    return out
  }, [w, d, ox, oz, g.density, g.avoid])
  // 이끼 조각 (돌바닥 위 드문드문 얇은 원판, 2색)
  const moss = useMemo(() => {
    const n = Math.round(w * d * (g.moss ?? 0))
    const out = [[], []]
    let seed = Math.round((ox * 13 + oz * 29 + d * 3) * 10) + 777
    const r = () => srand(seed++ * 0.41)
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * w
      const z = (r() - 0.5) * d
      const sx = 0.4 + r() * 1.3
      out[r() < 0.6 ? 0 : 1].push({ p: [x, 0.01 + (i % 4) * 0.002, z], s: [sx * 0.6, 0.02, sx * 0.6 * (0.5 + r() * 0.6)], r: [0, r() * 6, 0] })
    }
    return out
  }, [w, d, ox, oz, g.moss])
  return (
    <group>
      {groups.map((items, i) => (
        <Instances key={i} geometry={GEO.cone} material={mat(GRASS_COLORS[i], { flat: true, roughness: 1 })} items={items} />
      ))}
      {moss.map((items, i) => (
        <Instances key={`m${i}`} geometry={GEO.cyl8} material={mat(i ? '#3f4f2c' : '#4f5f34', { roughness: 1 })} items={items} />
      ))}
    </group>
  )
}

// ── (11/25 밤 지민 요청) 굽이치는 강 띠 (맵 벽 바깥, 보이기만) ──
// item.river = { points: [[x, z], ...] (소품 위치 기준), widths: [시작 폭, 끝 폭], y: [시작 물 높이, 끝 물 높이], sea: 끝 쪽을 바다색으로 }
//   가운데 점들을 부드러운 곡선으로 잇고, 흐를수록 폭이 넓어짐. 단면 = 바깥 풀밭 → 풀 둑 → 진흙 → 얕은 물 → 깊은 물 (꼭짓점 색)
const RIBBON_M = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 })
function riverRibbonGeometry(R) {
  const curve = new THREE.CatmullRomCurve3(R.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
  const n = Math.max(8, Math.round(curve.getLength() / 2.5))
  const [w0, w1] = R.widths
  const [y0, y1] = R.y ?? [0.1, 0.1]
  const C = (c) => new THREE.Color(c)
  const sea = C('#286f91')
  const pos = []
  const col = []
  const idx = []
  // 단면: [가운데에서 거리(폭/2 기준 비율 또는 고정 m), 높이 더하기, 색]
  const section = (half) => [
    [half + 3.2, -0.22, C('#789957')], [half + 0.9, 0.1, C('#5f8748')], [half + 0.25, 0.04, C('#6f7a4c')], [half, 0, C('#8a7d5e')],
    [half - 0.9, 0, C('#7d9a72')], [half * 0.6, 0, C('#4f8f8f')], [half * 0.25, 0, C('#35778a')],
  ]
  const cols = 14
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const p = curve.getPointAt(t)
    const tan = curve.getTangentAt(t)
    const nx = tan.z
    const nz = -tan.x
    const half = (w0 + (w1 - w0) * t) / 2
    const y = y0 + (y1 - y0) * t
    const sec = section(half)
    const full = [...sec.map(([d, dy, c]) => [-d, dy, c]), ...sec.slice().reverse().map(([d, dy, c]) => [d, dy, c])]
    const toSea = R.sea ? THREE.MathUtils.smoothstep(t, 0.8, 1) : 0
    const fromSea = R.seaStart ? 1 - THREE.MathUtils.smoothstep(t, 0, 0.12) : 0
    full.forEach(([d, dy, c], k) => {
      const wob = k > 2 && k < 11 ? 0 : Math.sin(i * 1.7 + k) * 0.25 // 둑 바깥선은 살짝 들쭉날쭉
      pos.push(p.x + nx * (d + Math.sign(d) * wob), y + dy, p.z + nz * (d + Math.sign(d) * wob))
      const cc = c.clone()
      if (k > 2 && k < 11) cc.lerp(sea, Math.max(toSea, fromSea))
      col.push(cc.r, cc.g, cc.b)
    })
    if (i) for (let k = 0; k < cols - 1; k++) {
      const a = (i - 1) * cols + k
      const b = i * cols + k
      idx.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
export function JmRiverRibbon({ item }) {
  const geo = useMemo(() => riverRibbonGeometry(item.river), [item.river])
  return <mesh geometry={geo} material={RIBBON_M} frustumCulled={false} />
}

export const JM_SCENE_STYLES = { jmSlopeRoad: JmSlopeRoad, jmGrassTufts: JmGrassTufts, jmRiverRibbon: JmRiverRibbon }

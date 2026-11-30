import { useMemo } from 'react'
import * as THREE from 'three'
import { Box, Cyl, GEO, Instances, mat } from './kit.jsx'
import { getJpSignTexture, GlowMaterial } from './jm_landmarks.jsx'

// 선착장 가는 절벽 속 계단 그림 (11/30 지민 3안: 바깥 빨간 계단을 없애고 섬 판 안으로) — 담당: 지민
// 걷는 판정은 생성 스크립트(gen-jm-kyoto.mjs)가 맡음: 계단(jm_dock_stairs) · 섬 판을 비운 도랑 · 지붕 판·난간·출입문 충돌
// 여기서는 그림만: 위 정원의 지붕 덮인 입구(박공 지붕·기둥·난간·간판) · 안쪽 천장 들보·벽 등 · 아래 절벽 얼굴의 돌 벽·나무 문틀·작은 지붕·등
// 소품 기준 = 도랑 가운데, 바닥 높이 0. 로컬 +z = 선착장(절벽 얼굴) 쪽
// item.cliff = { hw: 도랑 반폭, z0: 위 끝(정원 쪽, 로컬), z1: 절벽 얼굴(로컬), roofZ: 지붕이 시작되는 곳(로컬), top: 정원 높이, doorW, doorH }
const WOOD = mat('#6e5236', { roughness: 0.9 })
const WOOD_DARK = mat('#3e2c1e', { roughness: 0.95 })
const STONE = mat('#6f6a62', { roughness: 1, flat: true })
const STONE_DARK = mat('#57534c', { roughness: 1, flat: true })
const ROOF = mat('#4f6b5e', { roughness: 0.7, flat: true })
const LAMP = mat('#fff1cf', { emissive: '#ffcf7a', emissiveIntensity: 1.4 })

export function JmCliffStair({ item }) {
  const c = item.cliff
  const { hw, z0, z1, roofZ, top } = c
  const doorW = c.doorW ?? 2.2
  const doorH = c.doorH ?? 2.7
  const len = z1 - z0
  const stairY = (z) => (top * (z1 - z)) / len // 위 끝(z0) = top, 절벽 얼굴(z1) = 0
  const sign = useMemo(() => getJpSignTexture('船着場', '#f2ead8', '#2a1a10', 2.6), [])
  // 안쪽 천장 들보 + 벽 등 (지붕 덮인 구간)
  const inside = useMemo(() => {
    const beams = []
    const lamps = []
    for (let z = roofZ + 0.4; z < z1 - 0.2; z += 1.2) beams.push({ p: [0, top - 0.5, z], s: [hw * 2, 0.18, 0.2] })
    for (let z = roofZ + 1.2; z < z1 - 0.6; z += 3) {
      const y = stairY(z) + 1.7
      for (const s of [-1, 1]) lamps.push({ p: [s * (hw - 0.06), y, z], s: [0.12, 0.28, 0.22] })
    }
    return { beams, lamps }
  }, [hw, roofZ, z1, top])
  const shelterLen = roofZ - z0
  const shelterZ = (z0 + roofZ) / 2
  const pitch = 0.5
  return (
    <group>
      {/* 안쪽: 천장 판 + 들보 + 벽 등 */}
      <mesh position={[0, top - 0.42, (roofZ + z1) / 2]} material={WOOD_DARK}>
        <boxGeometry args={[hw * 2, 0.04, z1 - roofZ]} />
      </mesh>
      <Instances geometry={GEO.box} material={WOOD} items={inside.beams} />
      <Instances geometry={GEO.box} material={LAMP} items={inside.lamps} />

      {/* 위 정원: 지붕 덮인 입구 (기둥 4 + 박공 지붕 + 용마루) — 계단 머리 위 지붕이 낮은 구간을 덮음 */}
      <group position={[0, top, shelterZ]}>
        {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <Cyl key={`${sx}${sz}`} p={[sx * (hw + 0.15), 1.35, sz * (shelterLen / 2 - 0.1)]} rad={0.1} h={2.7} m={WOOD} />))}
        {[-1, 1].map((sx) => (
          <Box key={sx} p={[sx * (hw + 0.15), 2.62, 0]} s={[0.16, 0.16, shelterLen + 0.1]} m={WOOD} />
        ))}
        {[-1, 1].map((sx) => (
          <mesh key={`r${sx}`} material={ROOF} position={[sx * (hw / 2 + 0.25), 3.0, 0]} rotation={[0, 0, -sx * pitch]} scale={[hw + 0.95, 0.07, shelterLen + 0.9]}>
            <boxGeometry args={[1, 1, 1]} />
          </mesh>
        ))}
        <Box p={[0, 3.36, 0]} s={[0.14, 0.12, shelterLen + 1.0]} c="#3e5449" />
        {/* 난간 (양옆, 정원 높이) */}
        {[-1, 1].map((sx) => (
          <group key={`g${sx}`}>
            <Box p={[sx * (hw + 0.06), 1.0, 0]} s={[0.1, 0.1, shelterLen]} m={WOOD} />
            <Box p={[sx * (hw + 0.06), 0.5, 0]} s={[0.07, 0.07, shelterLen]} m={WOOD} />
          </group>
        ))}
        {/* 지붕 판 끝 난간 (지붕 위 잔디에서 도랑으로 떨어지지 않게) */}
        <Box p={[0, 1.0, shelterLen / 2 - 0.05]} s={[hw * 2, 0.1, 0.1]} m={WOOD} />
        <Box p={[0, 0.5, shelterLen / 2 - 0.05]} s={[hw * 2, 0.07, 0.07]} m={WOOD} />
        {/* 입구 간판 「船着場」 (정원 쪽을 봄) */}
        <group position={[0, 2.3, -shelterLen / 2 - 0.12]}>
          <Box p={[0, 0, 0.02]} s={[1.5, 0.62, 0.06]} m={WOOD_DARK} />
          <mesh position={[0, 0, -0.02]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.36, 0.5]} />
            <GlowMaterial glow={0.3} map={sign} side={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>

      {/* 아래 절벽 얼굴: 섬 앞면 장식(jm_spirit.jsx JmYuLowerFacade, 두께 0.6)이 문 자리를 비워 둠 → 그 앞에 나무 문틀 + 작은 지붕 + 매단 등
          문 안쪽 옆면(장식 벽 두께만큼)은 돌로 막음 */}
      {[-1, 1].map((sx) => (
        <Box key={`jamb${sx}`} p={[sx * (doorW / 2 + 0.05), doorH / 2, z1 + 0.3]} s={[0.1, doorH, 0.6]} m={STONE_DARK} />
      ))}
      <Box p={[0, doorH + 0.05, z1 + 0.3]} s={[doorW + 0.2, 0.1, 0.6]} m={STONE} />
      <group position={[0, 0, z1 + 0.62]}>
        {[-1, 1].map((sx) => (
          <Box key={`p${sx}`} p={[sx * (doorW / 2 - 0.08), doorH / 2, 0.08]} s={[0.18, doorH, 0.18]} m={WOOD} />
        ))}
        <Box p={[0, doorH + 0.08, 0.08]} s={[doorW + 0.3, 0.18, 0.2]} m={WOOD} />
        <mesh material={ROOF} position={[0, doorH + 0.42, 0.42]} rotation={[0.35, 0, 0]} scale={[doorW + 0.9, 0.07, 1.0]}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        <group position={[doorW / 2 + 0.25, doorH - 0.15, 0.4]}>
          <Cyl p={[0, 0.25, 0]} rad={0.015} h={0.4} c="#2a2a2a" />
          <Box p={[0, 0, 0]} s={[0.22, 0.32, 0.22]} m={LAMP} />
        </group>
      </group>
    </group>
  )
}

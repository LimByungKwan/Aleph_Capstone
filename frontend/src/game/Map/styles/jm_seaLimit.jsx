import { useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { seaWater, waterHeight } from './jm_water.jsx'
import { layout } from '../../data/mapData.js'

// ── (11/30 지민 요청: 바다 끝 부표 줄 대신) 깊은 물에서 밀려나기 ──
// 바다는 어디든 걸어 들어갈 수 있지만, 만들어 둔 곳(물가·여관 섬·다리·바다 역 가는 물 밑 길·선착장 등)에서 멀어지면
// "물이 깊어서 더 갈 수 없어요" 안내와 함께 마지막으로 서 있던 얕은 곳 쪽으로 천천히 밀려남 → 맵 끝 벽(공용)까지 갈 일이 없음
// '깊은 곳' = 바다 물 위(jm_water.jsx 바다 물 높이 표)이고, 둘레 LAND_R m 안에 땅(물 밖)이 없고, STRUCT_R m 안에 구조물 충돌체도 없음
// 구조물 = 땅 판·맵 경계벽·지형 그물(바닥·언덕)을 뺀 충돌 상자 (여관·다리·물 밑 길·전차 선로 기둥·선착장 등)
// 캐릭터 몸(playerRef)은 jm_guestLift.jsx JmGuestLifts가 Scene.jsx에서 받아 넘겨 줌 (공용 파일 수정 없음)

const LAND_R = 10 // 이 거리 안에 물가(땅)가 있으면 얕은 곳
const STRUCT_R = 8 // 이 거리 안에 구조물이 있으면 얕은 곳
const PUSH = 3.2 // 밀려나는 빠르기 (m/s)
const CHECK = 0.2 // 깊은 곳인지 다시 재는 간격 (초)
const DIRS = 16

// (11/30 지민 요청: 여관 → 湯灯駅 가는 길 둘레 투명 벽 없애기)
//   선착장(여관 섬 서쪽)과 역 사이 바다는 땅·구조물이 멀어서 x -84 ~ -116쯤에서 밀려나 역까지 못 걸어갔음
//   → 선로를 따라 띠(ROUTE_BAND m 안)는 얕은 곳. 띠 서쪽 끝은 물 밑 바닥(jm_sea_walk_w) 끝보다 안쪽이라 바닥 밖으로 떨어지지 않음
//   선로 z = 물 밑 바닥 가운데 z (월드), 동쪽 끝 = 여관 섬 서쪽 물가
const ROUTE_BAND = 14
const WALK_W = layout.props.find((r) => r.id === 'JM/jm_sea_walk_w') ?? null
const ROUTE = WALK_W ? { x0: WALK_W.position[0] - WALK_W.size[0] / 2 + ROUTE_BAND + 6, x1: -30, z: WALK_W.position[1] } : null
function onRoute(x, z) {
  if (!ROUTE) return false
  const cx = Math.min(Math.max(x, ROUTE.x0), ROUTE.x1)
  return Math.hypot(x - cx, z - ROUTE.z) < ROUTE_BAND
}

export function JmSeaLimit({ playerRef }) {
  const { world, rapier } = useRapier()
  const st = useMemo(() => ({ t: 0, next: 0, deep: false, safe: null, local: new THREE.Vector3(), ball: null }), [])
  const [deep, setDeep] = useState(false)
  const deepRef = useRef(false)

  // 둘레 땅: 바다 물 높이 표에서 물 밖(null)인 점이 LAND_R 안에 있는지 (반지름 3단계 × 16방향)
  function landNear(W, x, z) {
    for (const r of [LAND_R * 0.35, LAND_R * 0.7, LAND_R]) {
      for (let k = 0; k < DIRS; k++) {
        const a = (k / DIRS) * Math.PI * 2
        if (waterHeight(W, x + Math.cos(a) * r, z + Math.sin(a) * r) === null) return true
      }
    }
    return false
  }
  // 둘레 구조물: 반지름 STRUCT_R 공과 겹치는 충돌체 중 땅·경계벽·지형 그물이 아닌 것이 있는지
  function structureNear(p, self) {
    st.ball ??= new rapier.Ball(STRUCT_R)
    let found = false
    world.intersectionsWithShape(p, { x: 0, y: 0, z: 0, w: 1 }, st.ball, (c) => {
      if (c.isSensor() || c.parent()?.handle === self) return true
      const type = c.shape.type
      if (type !== rapier.ShapeType.Cuboid && type !== rapier.ShapeType.Cylinder && type !== rapier.ShapeType.Ball) return true // 지형 그물(바닥·언덕)·다른 사람 캡슐 빼기
      if (type === rapier.ShapeType.Cuboid) {
        const h = c.halfExtents()
        if (Math.max(h.x, h.z) > 60) return true // 땅 판
        if (Math.max(h.x, h.z) > 40 && h.y >= 4) return true // 맵 경계벽
        const top = c.translation().y + h.y
        if (top < -0.2) return true // 물 밑 깊은 바닥 조각
        if (h.y <= 0.2 && top <= 0.05 && Math.max(h.x, h.z) >= 20) return true // 넓은 물 밑 바닥(jm_sea_walk_w) — 바닥 끝 판단은 onRoute가 함
      }
      found = true
      return false // 하나 찾으면 그만
    })
    return found
  }

  // 둘레에서 가장 가까운 얕은 곳(물가 또는 구조물 둘레) 찾기: 4m씩 100m까지 넓혀 가며 24방향 (못 찾으면 null → 안내만)
  function nearestShore(W, g, p) {
    const v = new THREE.Vector3()
    for (let r = 4; r <= 100; r += 4) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        v.set(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r)
        const w = v.clone()
        g.worldToLocal(w)
        const land = waterHeight(W, w.x, w.z) === null
        if (land || structureNear(v, -1)) {
          // 물가·구조물에서 조금 바다 쪽(얕은 곳 안쪽)에 멈추게
          const back = Math.max(0, r - (land ? LAND_R - 2 : STRUCT_R - 2))
          return { x: p.x + Math.cos(a) * back, y: p.y, z: p.z + Math.sin(a) * back }
        }
      }
    }
    return null
  }

  useFrame((_, dt) => {
    const player = playerRef?.current
    const body = player?.body
    const W = seaWater.water
    const g = seaWater.group
    if (!body || !W || !g) return
    const step = Math.min(dt, 0.05)
    st.t += step
    const p = body.translation()
    g.updateWorldMatrix(true, false)
    st.local.set(p.x, p.y, p.z)
    g.worldToLocal(st.local)
    const onWater = waterHeight(W, st.local.x, st.local.z) !== null && p.y < 2.5

    if (st.t >= st.next) {
      st.next = st.t + CHECK
      const isDeep = onWater && !onRoute(p.x, p.z) && !landNear(W, st.local.x, st.local.z) && !structureNear(p, body.handle)
      if (!isDeep && !st.deep) st.safe = { x: p.x, y: p.y, z: p.z } // 마지막으로 서 있던 얕은 곳
      if (isDeep && !st.deep) {
        // 순간 이동(워프·엘리베이터 등) 뒤라 마지막 얕은 곳이 멀면, 둘레에서 가장 가까운 물가를 찾아 그쪽으로
        if (!st.safe || Math.hypot(st.safe.x - p.x, st.safe.z - p.z) > 12) st.safe = nearestShore(W, g, p)
      }
      if (isDeep !== st.deep) {
        st.deep = isDeep
        if (deepRef.current !== isDeep) {
          deepRef.current = isDeep
          setDeep(isDeep)
        }
      }
    }
    // 깊은 곳: 마지막 얕은 곳 쪽으로 천천히 밀어냄 (가로로만, 높이·떨어지는 속도는 그대로)
    if (st.deep && st.safe) {
      const dx = st.safe.x - p.x
      const dz = st.safe.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > 0.05) {
        const m = Math.min(d, PUSH * step)
        body.setTranslation({ x: p.x + (dx / d) * m, y: p.y, z: p.z + (dz / d) * m }, true)
        const v = body.linvel()
        // 더 깊은 쪽으로 가려는 힘은 없앰 (밀어내는 방향 반대쪽 속도만 지움)
        const away = -(v.x * dx + v.z * dz) / d
        if (away > 0) body.setLinvel({ x: v.x + (dx / d) * away, y: v.y, z: v.z + (dz / d) * away }, true)
      } else {
        // 얕은 곳에 닿았으면 다음 확인에서 풀림
        st.next = 0
      }
    }
  })

  return deep ? <DeepHud /> : null
}

function DeepHud() {
  const size = useThree((s) => s.size)
  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 110, boxSizing: 'border-box', pointerEvents: 'none' }}>
        <div style={{ padding: '7px 14px', borderRadius: 999, background: 'rgba(20,52,78,0.78)', color: '#eaf6ff', fontSize: 13, boxShadow: '0 2px 10px rgba(0,0,0,0.25)' }}>
          🌊 물이 깊어서 더 갈 수 없어요
        </div>
      </div>
    </Html>
  )
}

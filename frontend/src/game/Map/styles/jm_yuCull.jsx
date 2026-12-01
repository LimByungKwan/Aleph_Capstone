import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// ── (12/01 지민: 여관 전체 렉 점검) 여관 밖·땅 위에서는 보일 길이 없는 안쪽 묶음을 그리지 않음 ──
// 재 보니 앞마당에서 한 프레임 639회를 그렸는데, 그중 땅속 보일러실 122회 · 2층 연회장 74회 · 소원 패 41회 · 승강기 칸 33회는
//   바깥벽(막힌 그림 창)과 땅에 가려 화면에 한 점도 안 나옴(숨기기 전후 픽셀 비교 0%, 앞마당·현관 안쪽·남쪽/절벽/로비 계단 위 6곳).
//   → 카메라가 여관 건물 밖이면 2층 연회장·소원 패·탕 김·승강기 칸을, 카메라가 땅보다 위면 보일러실 본체(jm_boiler)를 숨김
//   보일러 남쪽 통로·절벽 통로(jm_boiler_south·jm_boiler_tunnel)는 계단 위에서 내려다보이므로 그대로 둠
//   그림만 숨기고 충돌·움직임(useFrame)은 그대로. 맵 전체 보기(showFullMap)에서는 모두 보임
//   다른 코드(3층 jm_yuTop.jsx의 아래층 숨기기)와 겹치지 않게, 내가 숨긴 것만 내가 되돌림
const INNER = ['JM/jm_yutoya_banquet2', 'JM/jm_yutoya_wish', 'JM/jm_yutoya_bath_fx']
const UNDER = ['JM/jm_boiler']
const LIFT_PREFIX = 'jm-lift-' // jm_guestLift.jsx 칸·문 (물리 몸 이름)

export function YuOutsideCull({ W, D }) {
  const ref = useRef(null)
  const s = useRef({ objs: null, next: 0, outside: null, above: null, mine: new Set(), v: new THREE.Vector3() })
  useFrame(({ camera, scene, clock }) => {
    const S = s.current
    const g = ref.current
    if (!g) return
    if (!S.objs || (clock.elapsedTime > S.next && (S.objs.inner.length < INNER.length || !S.objs.under.length))) {
      // 구역 소품은 차례로 붙으므로 다 찾을 때까지 2초마다 다시 찾음
      const inner = []
      const under = []
      scene.traverse((o) => {
        if (INNER.includes(o.name) || o.name?.startsWith(LIFT_PREFIX)) inner.push(o)
        else if (UNDER.includes(o.name)) under.push(o)
      })
      S.objs = { inner, under }
      S.next = clock.elapsedTime + 2
      S.outside = null // 새로 찾은 것에도 바로 적용
      S.above = null
    }
    S.v.copy(camera.position)
    g.worldToLocal(S.v)
    const full = camera.userData.showFullMap
    const outside = !full && (Math.abs(S.v.x) > W / 2 + 0.4 || Math.abs(S.v.z) > D / 2 + 0.1)
    const above = !full && S.v.y > 0.4 // 이 묶음의 0 = 여관 바닥판(땅) 높이
    const apply = (list, hideIt) => {
      for (const o of list) {
        if (hideIt) {
          if (o.visible) {
            o.visible = false
            S.mine.add(o)
          }
        } else if (S.mine.has(o)) {
          o.visible = true
          S.mine.delete(o)
        }
      }
    }
    if (outside !== S.outside) {
      S.outside = outside
      apply(S.objs.inner, outside)
    }
    if (above !== S.above) {
      S.above = above
      apply(S.objs.under, above)
    }
  })
  return <group ref={ref} />
}

import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// [3. 개발 > 렌더링 최적화] 멀리서 작은 부품 생략 (혜진 영화·드라마 구역, 11/30)
// 공용 맵(MapLayout)은 크기 16m 넘는 물체를 거리와 상관없이 늘 그려요. 경복궁(부품 1,100여 개)·드림파크·북악산·
// 기차·전차 같은 큰 덩어리는 멀리 떨어진 곳에서도 처마 장식·실내 가구까지 다 그려 화면 그리기(draw call)가
// 경성거리에서 2,300번, 북악산 정상에서 5,500번까지 늘었어요 (그중 영화·드라마 구역이 절반 넘게).
// → 부품을 20m 칸으로 나눠, 카메라가 그 칸에서 멀어지면 작은 부품만 안 그려요.
//  - 숨기기는 visible 대신 "그리지 않는 레이어"로 옮겨요 → 게임이 켜고 끄는 visible(문·광장 등)과 부딪치지 않아요
//  - 반지름 1.5m 이하: near 밖 · 4m 이하: near × 2.2 밖에서 생략 (그 거리에선 몇 픽셀이라 티가 안 나요)
//  - 경복궁처럼 넓은 물체도 칸마다 재서, 가까운 쪽은 그대로 · 먼 쪽 전각의 작은 부품만 생략돼요
//  - 부품은 늦게 붙기도 해서(나눠 그리기) 몇 초마다 다시 모아요. 움직이는 것(기차·전차)은 통째로 지금 자리 기준
export const HIDDEN_LAYER = 7
const SMALL = 1.5
const MEDIUM = 4
const CELL = 20
const HYST = 6 // 경계에서 깜빡이지 않게
const sphere = new THREE.Sphere()
const box = new THREE.Box3()

function collect(root, moving) {
  const cells = new Map()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
    sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld)
    if (sphere.radius > MEDIUM) return
    const key = moving ? 'all' : `${Math.floor(sphere.center.x / CELL)},${Math.floor(sphere.center.z / CELL)}`
    let c = cells.get(key)
    if (!c) cells.set(key, (c = { small: [], medium: [], box: new THREE.Box3(), hideS: false, hideM: false }))
    ;(sphere.radius <= SMALL ? c.small : c.medium).push(o)
    c.box.expandByPoint(sphere.center.clone().addScalar(sphere.radius)).expandByPoint(sphere.center.clone().addScalar(-sphere.radius))
  })
  return [...cells.values()]
}

function setTier(list, hide) {
  for (const o of list) {
    if (hide) {
      if (o.userData.__farMask === undefined) o.userData.__farMask = o.layers.mask
      o.layers.set(HIDDEN_LAYER)
    } else if (o.userData.__farMask !== undefined) {
      o.layers.mask = o.userData.__farMask
      delete o.userData.__farMask
    }
  }
}
function showAll(cells) {
  for (const c of cells) {
    setTier(c.small, false)
    setTier(c.medium, false)
    c.hideS = false
    c.hideM = false
  }
}

export function FarCull({ near = 35, moving = false, children }) {
  const ref = useRef(null)
  const cells = useRef(null)
  const frame = useRef(0)
  // 부품 모으기: 1·3·6·12초 뒤, 그다음엔 15초마다
  useEffect(() => {
    let alive = true
    const timers = []
    const run = () => {
      if (!alive || !ref.current) return
      if (cells.current) showAll(cells.current)
      cells.current = collect(ref.current, moving)
    }
    for (const ms of [1000, 3000, 6000, 12000]) timers.push(setTimeout(run, ms))
    const id = setInterval(run, 15000)
    return () => {
      alive = false
      timers.forEach(clearTimeout)
      clearInterval(id)
      if (cells.current) showAll(cells.current)
    }
  }, [moving])
  useFrame(({ camera }) => {
    const list = cells.current
    if (!list || (frame.current++ & 7) !== 0) return // 8프레임마다 확인
    if (camera.userData.showFullMap) {
      // 맵 전체 보기는 공용 규칙(위에서 작은 것 생략)을 따르고, 여기서는 건드리지 않아요
      if (list.some((c) => c.hideS || c.hideM)) showAll(list)
      return
    }
    for (const c of list) {
      if (moving && ref.current) box.setFromObject(ref.current)
      else box.copy(c.box)
      const dist = box.distanceToPoint(camera.position)
      const hs = c.hideS ? dist > near - HYST : dist > near + HYST
      const hm = c.hideM ? dist > near * 2.2 - HYST : dist > near * 2.2 + HYST
      if (hs !== c.hideS) setTier(c.small, (c.hideS = hs))
      if (hm !== c.hideM) setTier(c.medium, (c.hideM = hm))
    }
  })
  return <group ref={ref}>{children}</group>
}

/** 스타일 컴포넌트를 FarCull로 감싸요 */
export function withFarCull(Component, near, moving = false) {
  function Culled(props) {
    return (
      <FarCull near={near} moving={moving}>
        <Component {...props} />
      </FarCull>
    )
  }
  Culled.displayName = `FarCull(${Component.displayName || Component.name || 'Style'})`
  return Culled
}

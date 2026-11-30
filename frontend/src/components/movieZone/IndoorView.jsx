import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CAMERA_MAX_DISTANCE } from '../../game/config.js'
import { indoorAt } from './palaceGuide.js'
import { usePalaceSeatStore } from './palaceSeating.js'
import { useViewMode } from './viewMode.js'
import { findPlayer } from '../../game/Player/findPlayer.js'

// [3. 개발 > 프론트엔드] 실내에 들어가면 1인칭 (혜진 영화·드라마 구역 · 경복궁)
// 3인칭 카메라가 벽·지붕을 뚫고 지나가 보이지 않게, 전각 안에서는 카메라를 머리 바로 뒤로 당기고
// 캐릭터 모습을 숨겨 1인칭처럼 보여요. 밖으로 나오면 원래 거리·모습으로 돌아가요.
// 안에서 의자에 앉으면 앉은 모습(다리)이 보이게 잠깐 3인칭(가까운 거리)으로 바꿔요.
const SEATED_DISTANCE = 2.2
// (공용 FollowCamera는 건드리지 않고, 기본 카메라 컨트롤의 최대 거리만 잠깐 바꿔요)
const FIRST_PERSON_DISTANCE = 0.3
const FEET_OFFSET = 1.0 // 몸통 중심 → 발
const LOOK_HEIGHT = 0.6 // FollowCamera와 같은 바라보는 높이 (몸통 중심 위)

export default function IndoorView({ playerRef }) {
  const controls = useThree((s) => s.controls)
  const scene = useThree((s) => s.scene)
  const inside = useRef(null)
  const savedDistance = useRef(CAMERA_MAX_DISTANCE)
  const playerObject = useRef(null)
  const lowered = useRef(false)

  // 화면을 떠날 때(컴포넌트가 사라질 때) 원래대로
  useEffect(
    () => () => {
      if (controls && inside.current) controls.maxDistance = CAMERA_MAX_DISTANCE
      if (playerObject.current) playerObject.current.visible = true
    },
    [controls],
  )

  useFrame(() => {
    const player = playerRef.current
    if (!player?.body || !controls?.dollyTo) return
    const { x, y, z } = player.body.translation()
    const seated = Boolean(usePalaceSeatStore.getState().seated)
    const area = indoorAt(x, y - FEET_OFFSET, z)
    // 인력거에 타면 1인칭 (내리면 다시 3인칭) — 인력거꾼 뒷모습과 거리를 손님 눈높이로 봐요
    const onRickshaw = /인력거/.test(usePalaceSeatStore.getState().seated?.vehicle?.label ?? '')
    // 모드: fp(1인칭, 몸 숨김) · ride(탈것 1인칭, 몸 숨김) · seat(앉은 모습 보기) · null(바깥, 원래대로)
    // [11/29] 인력거·기차·전차·놀이기구·열기구 등 탈것에 타면 모두 1인칭 (탄 사람 눈높이로 풍경·야경을 봐요)
    // 'ride' = 탈것 1인칭 (내 몸은 숨겨요 — 카메라가 머리 안에 있어 얼굴이 화면을 가려요). 다른 사람에겐 앉은·선 모습이 보여요
    const onVehicle = Boolean(usePalaceSeatStore.getState().seated?.vehicle)
    const userFp = useViewMode.getState().fp // V 키 · [👁 1인칭] 버튼으로 바깥에서도 1인칭
    const standView = usePalaceSeatStore.getState().seated?.pose === 'stand' // 정자에서 서서 풍경 보기
    const mode = onRickshaw || onVehicle || standView ? 'ride' : area ? (seated ? 'seat' : 'fp') : userFp && !seated ? 'fp' : null
    if (!playerObject.current?.parent) playerObject.current = findPlayer(scene)
    // [11/30] 몸 숨기기는 매 프레임 확인해요 (캐릭터를 늦게 찾으면 1인칭에서 내 얼굴이 화면 가득 보였어요)
    if (playerObject.current && (mode === 'fp' || mode === 'ride')) playerObject.current.visible = false
    // [11/30] 앉아서 타는 탈것(기차·전차·관람차…)은 눈높이를 45cm 낮춰요 — 머리 높이가 지붕에 닿아 바깥 풍경이 비쳐 보였어요
    const seatedRide = mode === 'ride' && usePalaceSeatStore.getState().seated?.pose !== 'stand'
    if (seatedRide !== lowered.current) {
      controls.setFocalOffset?.(0, seatedRide ? -0.45 : 0, 0, true)
      lowered.current = seatedRide
    }
    // [11/30] 탈것이 움직이면 카메라가 부드럽게 따라오느라(0.12초) 0.4~1m 뒤처져 곤돌라·객차 밖으로 빠졌어요
    // (관람차가 출렁이고 기차 안에서 바깥 풍경이 보이던 원인) → 타는 동안은 매 프레임 바로 붙여요
    if (mode === 'ride' && player.currPos) {
      const p = player.currPos
      controls.moveTo(p.x, p.y + LOOK_HEIGHT, p.z, false)
    }
    if (mode === inside.current) return
    if (!inside.current) savedDistance.current = Math.max(3, controls.distance)
    if (mode === 'fp' || mode === 'ride') {
      controls.minDistance = FIRST_PERSON_DISTANCE // 공용 카메라가 최소 거리를 3m로 잡고 있어 같이 낮춰요
      controls.maxDistance = FIRST_PERSON_DISTANCE
      controls.dollyTo(FIRST_PERSON_DISTANCE, true)
    } else if (mode === 'seat') {
      controls.minDistance = SEATED_DISTANCE
      controls.maxDistance = SEATED_DISTANCE
      controls.dollyTo(SEATED_DISTANCE, true)
    } else {
      controls.maxDistance = CAMERA_MAX_DISTANCE
      controls.dollyTo(savedDistance.current, true)
    }
    if (playerObject.current && mode !== 'fp' && mode !== 'ride') playerObject.current.visible = true
    inside.current = mode
  })
  return null
}

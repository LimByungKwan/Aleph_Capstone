import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { USE_SERVER, useSessionStore } from '../../api/session.js'
import { usePalaceSeatStore } from '../../components/movieZone/palaceSeating.js'
import { liftRideY } from '../Map/styles/bk_liftSync.js'

// [지민] 재접속 위치 이어가기: 서버 모드에서 새로고침·재접속해도 광장이 아니라 마지막에 서 있던 자리에서 시작
// - 이 브라우저(localStorage)에 계정별로 저장. 다른 기기에서 들어오면 광장에서 시작
// - 땅을 딛고 서 있을 때만 저장 (점프·낙하 중, 탈것·엘리베이터·좌석에 탄 자리는 저장 안 함 → 허공·탈것 안에서 시작하는 일 방지)
// - 오래 비웠다 오면(RESUME_TTL) 광장에서 다시 시작

const KEY_PREFIX = 'jm-resume-pos-v1:'
const SAVE_EVERY = 1 // 초
const RESUME_TTL = 30 * 60 * 1000 // 30분
const LIFT = 0.3 // 땅에 묻히지 않게 살짝 위에서 내려놓음

const storageKey = () => KEY_PREFIX + (useSessionStore.getState().user?.id ?? 'guest')

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey()) || 'null')
    if (!value || Date.now() - value.t > RESUME_TTL) return null
    const pos = value.p
    return Array.isArray(pos) && pos.length === 3 && pos.every(Number.isFinite) ? pos : null
  } catch {
    return null
  }
}

function write(pos) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify({ p: pos.map((n) => Math.round(n * 100) / 100), t: Date.now() }))
  } catch {
    // 저장 못 하면(사생활 보호 창 등) 다음 접속은 광장에서 시작할 뿐
  }
}

export function useResumePosition(playerRef) {
  const controls = useThree((state) => state.controls) // FollowCamera의 CameraControls (makeDefault)
  const pending = useRef(USE_SERVER ? readSaved() : null) // 아직 옮기지 않은 저장 위치
  const lastGood = useRef(null) // 마지막으로 땅을 딛고 서 있던 자리
  const elapsed = useRef(0)

  // 창을 닫거나 새로고침하는 순간에도 한 번 저장
  useEffect(() => {
    if (!USE_SERVER) return
    const flush = () => lastGood.current && write(lastGood.current)
    window.addEventListener('pagehide', flush)
    return () => {
      flush()
      window.removeEventListener('pagehide', flush)
    }
  }, [])

  useFrame((_, delta) => {
    if (!USE_SERVER) return
    const player = playerRef.current
    if (!player?.body || !player.currPos) return

    // 처음 한 번: 저장된 자리로 옮기고 카메라도 같은 각도 그대로 따라 붙임
    if (pending.current) {
      const [x, y, z] = pending.current
      pending.current = null
      player.body.setTranslation({ x, y: y + LIFT, z }, true)
      player.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      if (controls?.getTarget) {
        const target = controls.getTarget(new Vector3())
        const offset = controls.getPosition(new Vector3()).sub(target)
        const nextTarget = new Vector3(x, y + LIFT + (target.y - player.currPos.y), z)
        const next = nextTarget.clone().add(offset)
        controls.setLookAt(next.x, next.y, next.z, nextTarget.x, nextTarget.y, nextTarget.z, false)
      }
      return
    }

    const { x, y, z } = player.currPos
    // 전망대 엘리베이터 운행 중(liftRideY)도 저장 안 함 → 다시 들어왔을 때 엘리베이터 없는 공중에서 시작하지 않게
    const riding = player.body.isKinematic() || Boolean(usePalaceSeatStore.getState().seated) || liftRideY(x, y, z) != null
    if (player.isOnGround && !riding) {
      lastGood.current = [x, y, z]
    }

    elapsed.current += delta
    if (elapsed.current < SAVE_EVERY) return
    elapsed.current = 0
    if (lastGood.current) write(lastGood.current)
  })
}

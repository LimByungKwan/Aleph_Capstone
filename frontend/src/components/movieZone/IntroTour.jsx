import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera } from '@react-three/drei'
import { INTRO_SEC, SHOTS, TOUR_SEC, cameraAt, dimAt, shotAt, useIntroTour } from './introTour.js'
import { labelLayer } from '../../game/labelLayer.js'
import { useGameStore } from '../../store/gameStore.js'
import './rickshaw.css'

// [3. 개발 > 프론트엔드] 영화·드라마 구역 미리보기 (시연 영상) — 3D 카메라 + 브랜드 필름 화면
// 재생하는 동안만 따로 만든 카메라를 "기본 카메라"로 써요 → 캐릭터를 따라다니는 카메라(FollowCamera)는 건드리지 않고,
// 끝나면 그 카메라가 원래대로 다시 기본 카메라가 돼요.

// Canvas 안에 놓아요 (PalaceTourPresence)
export function IntroTourCamera() {
  const active = useIntroTour((s) => s.active)
  return active ? <TourCamera /> : null
}

function TourCamera() {
  const cam = useRef(null)
  const gl = useThree((s) => s.gl)
  const setDpr = useThree((s) => s.setDpr)
  const out = useMemo(() => ({ pos: [0, 0, 0], look: [0, 0, 0] }), [])
  const warm = useRef(0) // 미리 들른 장면 수
  // [7. 유지보수 > 성능] 영상 동안은 화질(픽셀 밀도)을 조금 낮춰 프레임이 끊기지 않게 · 끝나면 원래대로
  useEffect(() => {
    const prev = gl.getPixelRatio()
    setDpr(Math.min(prev, 1))
    return () => setDpr(prev)
  }, [gl, setDpr])

  // 카메라 자리 계산
  const place = (c, sec) => {
    if (warm.current < SHOTS.length) {
      // [7. 유지보수 > 성능] 미리 들르기 (11/28): 검은 타이틀 동안 장면 자리마다 "한 장면씩" 실제로 한 번 그려요.
      // 각 장면의 건물·무늬를 처음 그릴 때 생기는 멈춤이 타이틀 뒤에서 끝나고, 영상 시계는 다 들른 뒤에 시작해요.
      // (시간이 아니라 그린 장면 수로 세서, 컴퓨터가 느려도 빠짐없이 들러요)
      const s = SHOTS[warm.current]
      c.position.set((s.from[0] + s.to[0]) / 2, (s.from[1] + s.to[1]) / 2, (s.from[2] + s.to[2]) / 2)
      c.lookAt(s.look[0], s.look[1], s.look[2])
      return
    }
    if (sec < INTRO_SEC) {
      // 남은 타이틀 시간에는 첫 장면 자리에서 기다려요
      const s = SHOTS[0]
      c.position.fromArray(s.from)
      c.lookAt(s.look[0], s.look[1], s.look[2])
      return
    }
    cameraAt(sec, out)
    c.position.fromArray(out.pos)
    c.lookAt(out.look[0], out.look[1], out.look[2])
  }
  // [7. 유지보수] 프레임 맨 앞에서 한 번 더 자리 잡기 (11/28)
  // 캐릭터를 따라다니는 카메라 조종기(FollowCamera)가 "기본 카메라"인 이 카메라까지 캐릭터 쪽으로 끌어가요.
  // 맵의 "멀리 있는 건물 숨기기"(MapLayout)는 그 사이에 거리를 재서, 영상에서 경성거리 건물이 다 사라져 보였어요.
  // → 프레임 맨 앞(-1 순서)에서 먼저 영상 자리로 옮겨 두면, 건물 숨기기가 영상 카메라 기준으로 재요.
  useFrame(() => {
    const c = cam.current
    if (c) place(c, (performance.now() - useIntroTour.getState().startedAt) / 1000)
  }, -1)
  useFrame(() => {
    const c = cam.current
    if (!c) return
    const { startedAt, stop, setShot } = useIntroTour.getState()
    if (warm.current < SHOTS.length) {
      setShot(-1) // 타이틀을 띄운 채로
      place(c, 0) // 이번 프레임은 이 장면 자리를 그려요
      warm.current += 1
      // 다 들렀으면 영상 시계를 지금부터 시작 (타이틀이 처음부터 다시 2.8초)
      if (warm.current === SHOTS.length) useIntroTour.setState({ startedAt: performance.now() })
      return
    }
    const sec = (performance.now() - startedAt) / 1000
    if (sec >= TOUR_SEC) {
      stop()
      return
    }
    setShot(shotAt(sec))
    place(c, sec) // 그리기 직전 마지막으로 다시 (조종기가 끌어간 걸 되돌려요)
  })
  return <PerspectiveCamera ref={cam} makeDefault fov={50} near={0.3} far={900} position={SHOTS[0].from} />
}

// ── 화면 연출 (기업 브랜드 필름 「The Specialist」 형식) ──
// 화면 가득 3D 장면 + 장면 사이 부드러운 어둡게·밝게. 모든 움직임은 시계(requestAnimationFrame)로 계산해서
// 느린 컴퓨터에서도 화면이 가려진 채 멈추지 않아요. 무거운 전체 화면 효과는 쓰지 않아요.
function Dim() {
  const ref = useRef(null)
  useEffect(() => {
    let id = 0
    const tick = () => {
      const el = ref.current
      if (el) el.style.opacity = String(dimAt((performance.now() - useIntroTour.getState().startedAt) / 1000))
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [])
  return <div ref={ref} className="hj-film__dim" aria-hidden="true" />
}

// 화면 위 연출·자막·건너뛰기 (EntranceWelcome에서 그려요)
export function IntroTourOverlay() {
  const active = useIntroTour((s) => s.active)
  const shot = useIntroTour((s) => s.shot)
  const stop = useIntroTour((s) => s.stop)
  useEffect(() => {
    if (!active) return undefined
    document.body.classList.add('hj-intro-on') // 영상 동안 다른 화면 UI(조작 안내·버튼)는 숨겨요
    // 머리 위 이름표(플레이어·NPC)도 잠깐 숨겨요. 이름표 층은 3D 캔버스를 감싼 칸이라 칸 자체가 아니라 이름표만 (CSS)
    const labels = labelLayer.current
    if (labels) labels.dataset.hjLabels = '1'
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopImmediatePropagation()
        stop()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.classList.remove('hj-intro-on')
      if (labels) delete labels.dataset.hjLabels
      window.removeEventListener('keydown', onKey, true)
    }
  }, [active, stop])
  if (!active) return null
  const intro = shot < 0
  const outro = shot >= SHOTS.length
  const s = SHOTS[shot]
  return (
    <div className="hj-film" role="dialog" aria-label="영화·드라마 구역 미리보기 영상">
      <Dim />
      {shot === 0 && (
        <p className="hj-film__sky" aria-hidden="true">
          FILM &amp; DRAMA
        </p>
      )}
      {s && (
        <div key={shot} className="hj-film__stat" aria-hidden="true">
          <strong>{s.stat}</strong>
          <span>{s.statNote}</span>
        </div>
      )}
      {s && (
        <div key={`cap${shot}`} className="hj-film__caption">
          <strong>{s.label}</strong>
          <span>{s.desc}</span>
        </div>
      )}
      {s && (
        <p key={`line${shot}`} className="hj-film__line" aria-live="polite">
          {s.line}
        </p>
      )}
      {intro && (
        <div className="hj-film__title">
          <p>
            Specialized in <b>[ 영화·드라마 ]</b>
          </p>
        </div>
      )}
      {outro && (
        <div className="hj-film__title hj-film__title--end">
          <p>
            <b>SCENE WALK</b>
            <small>영화·드라마 구역에 입장합니다</small>
          </p>
        </div>
      )}
      <div className="hj-film__logo" aria-hidden="true">
        Scene<b>Walk</b>
      </div>
      <button type="button" className="hj-film__skip ui-interactive" onClick={stop}>
        건너뛰고 들어가기 <kbd>Esc</kbd>
      </button>
    </div>
  )
}

// [3. 개발 > 프론트엔드] 시연영상 다시 보기 버튼 (11/28) — 구역 입장 카드에 넣어요 (안내판에도 [🎬 미리보기])
// 처음 입장 때 한 번만 저절로 나오니까, 언제든 다시 볼 수 있게 눈에 잘 띄는 곳에 둬요.
export function IntroTourReplay({ label = '🎬 영화·드라마 영상 다시 보기', onBefore }) {
  const playing = useIntroTour((s) => s.active)
  const busy = useGameStore((s) => Boolean(s.openPanel))
  return (
    <button
      type="button"
      className="ui-btn"
      disabled={playing || busy}
      onClick={(e) => {
        e.currentTarget.blur()
        onBefore?.()
        useIntroTour.getState().start()
      }}
    >
      {label}
    </button>
  )
}

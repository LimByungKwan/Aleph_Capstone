import { useEffect } from 'react'
import { mapPlaces } from '../../game/data/mapData.js'
import { listMyStamps } from '../../api/client.js'
import { useUiStore } from './uiStore.js'
import { useAsync } from './common.jsx'
import { useZoneEntryStore } from './zoneEntryStore.js'
import { areaById } from './hjAreas.js'
import { usePalaceGuide } from './palaceGuide.js'
import TimeTunnel from './TimeTunnel.jsx'
import TicketBoothPanel from './TicketBooth.jsx'
import PullPanel from './PullPanel.jsx'
import { GovBanner } from './GovProject.jsx'
import { ScrollQuizPanel } from './ScrollQuiz.jsx'
import { IntroTourOverlay, IntroTourReplay } from './IntroTour.jsx'

// [3. 개발 > 프론트엔드] 영화·드라마 구역 입장 환영 (혜진 구역 전용)
// 게이트 통과/클릭 → 따뜻한 종이색(#F9F6EE) 페이드 + "🎬 영화·드라마 세트장에 입장하셨습니다!" 배너
// + 이 구역 스탬프 현황 체크 + 짧은 입장 효과음(브라우저 소리 합성, 파일 없음). 4.5초 뒤 자동으로 닫혀요.
const SHOW_MS = 4500
const HJ_SPOTS = mapPlaces.filter((p) => p.zone === 'HJ' && p.type === 'spot')
// [11/30] 구역 카드에는 그 구역 것만: 촬영지는 id 앞자리로 나눠요 (경복궁 spot_hj_ · 경성거리 spot_gs_)
const AREA_SPOT_PREFIX = { palace: 'spot_hj_', gyeongseong: 'spot_gs_' }
const spotsFor = (area) => (area ? HJ_SPOTS.filter((p) => AREA_SPOT_PREFIX[area.id] && p.id.startsWith(AREA_SPOT_PREFIX[area.id])) : HJ_SPOTS)
const GUIDE_AREA_IDS = new Set(['palace', 'gyeongseong']) // 안내판이 있는 구역
const TOUR_AREA_IDS = new Set(['palace']) // 시연영상은 경복궁 카드에만

// 시간 터널 화면(시간 열차)도 여기서 함께 그려요
export default function EntranceWelcome() {
  return (
    <>
      <TimeTunnel />
      <WelcomeCards />
      {/* 매표소 · 끄는 인력거 · 광복 프로젝트 배너 (혜진) */}
      <TicketBoothPanel />
      <PullPanel />
      <GovBanner />
      <ScrollQuizPanel />
      <IntroTourOverlay />
    </>
  )
}

function WelcomeCards() {
  const welcomeAt = useZoneEntryStore((s) => s.welcomeAt)
  const dismiss = useZoneEntryStore((s) => s.dismissWelcome)
  const areaWelcome = useZoneEntryStore((s) => s.areaWelcome)
  const dismissArea = useZoneEntryStore((s) => s.dismissArea)
  if (welcomeAt) return <Welcome key={welcomeAt} onClose={dismiss} />
  const area = areaWelcome && areaById(areaWelcome.id)
  if (area) return <Welcome key={areaWelcome.at} area={area} onClose={dismissArea} />
  return null
}

// area가 있으면 세트장 안 작은 구역(경복궁·경성거리) 입장 카드, 없으면 세트장 전체 입장 배너
function Welcome({ area = null, onClose }) {
  const showGuide = usePalaceGuide((s) => s.show)
  const userId = useUiStore((s) => s.userId)
  const openModal = useUiStore((s) => s.openModal)
  const { data } = useAsync(() => listMyStamps({ userId }), [userId])
  const spots = spotsFor(area)
  const got = spots.filter((p) => data?.stamps.some((s) => s.placeId === p.id)).length
  const hasSpots = spots.length > 0

  useEffect(() => {
    playChime()
    const id = setTimeout(onClose, SHOW_MS)
    return () => clearTimeout(id)
  }, [onClose])

  return (
    <div className="hj-enter" role="status" aria-live="polite">
      {!area && <div className="hj-enter__fade" />}
      <div className="hj-enter__banner ui-interactive">
        <span className="ui-eyebrow">{area ? area.eyebrow : 'Movie · Drama Set'}</span>
        <h2>{area ? `${area.emoji} ${area.name}에 입장하셨습니다!` : '🎬 영화·드라마 세트장에 입장하셨습니다!'}</h2>
        {area && <p className="hj-enter__tagline">{area.tagline}</p>}
        {hasSpots && (
          <>
            <p>
              이 구역 촬영지 스탬프 <strong>{data ? `${got} / ${spots.length}` : '…'}</strong>
              {data && got < spots.length ? ' · 남은 촬영지를 찾아보세요' : data ? ' · 모두 모았어요! 🎉' : ''}
            </p>
            <p className="hj-enter__howto">📍 촬영지 표시 근처에서 <kbd>E</kbd> → 이야기를 듣고 <strong>[스탬프 찍기]</strong></p>
          </>
        )}
        <div className="hj-enter__actions">
          {hasSpots && (
            <button type="button" className="ui-btn" onClick={() => (openModal('stampbook'), onClose())}>
              📖 스탬프북
            </button>
          )}
          {area && GUIDE_AREA_IDS.has(area.id) && (
            <button type="button" className="ui-btn" onClick={() => (showGuide(area.id), onClose())}>
              🪧 안내판
            </button>
          )}
          {area && TOUR_AREA_IDS.has(area.id) && <IntroTourReplay label="🎬 시연영상" onBefore={onClose} />}
          <button type="button" className="ui-btn ui-btn--ink" onClick={onClose}>
            둘러보기
          </button>
        </div>
      </div>
    </div>
  )
}

// 입장 효과음: 짧은 3음 차임 (Web Audio로 합성 — 오디오 파일·외부 요청 없음)
function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t0 = ctx.currentTime + i * 0.14
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t0)
      gain.gain.linearRampToValueAtTime(0.12, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.65)
    })
    setTimeout(() => ctx.close(), 1200)
  } catch {
    // 소리를 못 내는 환경이면 조용히 넘어감
  }
}

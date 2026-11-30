import { create } from 'zustand'
import { GUIDE_STOPS, GYEONGSEONG_STOPS } from './palaceGuide.js'
import { DOCENT_SCRIPTS } from './docentScripts.js'

// [3. 개발 > 프론트엔드] AI 해설사 등장 해설 (혜진 영화·드라마 구역)
// 경복궁 건물 앞·경성거리 장소 앞(안내판 바로가기 자리)에 가까이 가면 해설사가 내 앞에 나타나
// 말풍선과 목소리로 차례로 해설해요. 끝나면 [💬 더 물어보기]로 채팅창(TimeDocentChat)을 열어요.
// 멀어지거나 ✕를 누르면 인사하고 사라져요. 같은 자리는 5분 동안 다시 나타나지 않아요.

export const TRIGGER_RADIUS = 5 // 이 거리 안에 들어오면 나타나요 (m)
export const LEAVE_RADIUS = 14 // 해설사에게서 이만큼 멀어지면 사라져요
const REPEAT_MS = 5 * 60 * 1000
const FADE_MS = 700
const MUTE_KEY = 'hj.docent.muted'

export const DOCENT_STOPS = [
  ...GUIDE_STOPS.map((s) => ({ ...s, area: 'palace' })),
  ...GYEONGSEONG_STOPS.map((s) => ({ ...s, area: 'gyeongseong' })),
].filter((s) => s.pos && DOCENT_SCRIPTS[s.id])

const loadMuted = () => {
  try {
    return globalThis.localStorage?.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

const lastShown = {} // 자리 id → 마지막으로 해설한 시각
let endTimer = null

export const useDocentTour = create((set, get) => ({
  // active: { stop, lines, idx, pos:[x, 발 y, z], yaw, startedAt, leavingAt }
  active: null,
  muted: loadMuted(),
  chatOpen: false,
  start(stop, pos, yaw) {
    clearTimeout(endTimer)
    lastShown[stop.id] = Date.now()
    set({ active: { stop, lines: DOCENT_SCRIPTS[stop.id], idx: 0, pos, yaw, startedAt: performance.now(), leavingAt: 0 } })
  },
  next() {
    const a = get().active
    if (!a || a.leavingAt) return
    set({ active: { ...a, idx: Math.min(a.idx + 1, a.lines.length) } }) // idx === lines.length → 끝 (더 물어보기)
  },
  end() {
    const a = get().active
    if (!a || a.leavingAt) return
    globalThis.speechSynthesis?.cancel()
    set({ active: { ...a, leavingAt: performance.now() } })
    clearTimeout(endTimer)
    endTimer = setTimeout(() => {
      if (get().active?.leavingAt) set({ active: null })
    }, FADE_MS)
  },
  setMuted(muted) {
    if (muted) globalThis.speechSynthesis?.cancel()
    set({ muted })
    try {
      globalThis.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0')
    } catch {
      // 저장 못 해도 이번 접속 동안은 그대로
    }
  },
  openChat() {
    set({ chatOpen: true })
    get().end()
  },
  closeChat: () => set({ chatOpen: false }),
}))

export const DOCENT_FADE_MS = FADE_MS

/** 지금 위치에서 해설을 시작할 자리 (가장 가까운 것, 최근에 해설한 자리는 빼요) */
export function stopToStart(x, z, areaId) {
  let best = null
  let bestD = TRIGGER_RADIUS
  const now = Date.now()
  for (const s of DOCENT_STOPS) {
    if (areaId && s.area !== areaId) continue
    const d = Math.hypot(x - s.pos[0], z - s.pos[2])
    if (d < bestD && now - (lastShown[s.id] ?? 0) > REPEAT_MS) {
      best = s
      bestD = d
    }
  }
  return best
}

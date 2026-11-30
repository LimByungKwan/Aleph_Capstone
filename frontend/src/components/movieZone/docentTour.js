import { create } from 'zustand'
import { GUIDE_STOPS, GYEONGSEONG_STOPS } from './palaceGuide.js'
import { DOCENT_SCRIPTS } from './docentScripts.js'
import { DOCENT_SCRIPTS_I18N } from './docentScriptsI18n.js'

// [3. 개발 > 프론트엔드] AI 해설사 등장 해설 (혜진 영화·드라마 구역)
// 경복궁 건물 앞·경성거리 장소 앞(안내판 바로가기 자리)에 가까이 가면 화면에 [AI 해설사] 캡슐이 떠요.
// [11/30] 캡슐을 누르면 해설사가 나타나
// 말풍선과 목소리로 차례로 해설해요. 끝나면 [💬 더 물어보기]로 채팅창(TimeDocentChat)을 열어요.
// 멀어지거나 ✕를 누르면 인사하고 사라져요. 캡슐을 다시 누르면 다시 해설해요.

export const TRIGGER_RADIUS = 3 // 이 거리 안에 들어오면 나타나요 (m) — 11/30: 건물 바로 앞에 와야 (걸어가는 길에 미리 나타나지 않게)
export const LEAVE_RADIUS = 14 // 해설사에게서 이만큼 멀어지면 사라져요
const FADE_MS = 700
const MUTE_KEY = 'hj.docent.muted'
const LANG_KEY = 'hj.docent.lang'
const LANG_IDS = ['easy', 'en', 'zh', 'ja']

/** 자리 해설을 고른 언어로 → { name, lines } (없으면 한국어) */
export function localizedStop(stop, lang) {
  const t = lang !== 'easy' && DOCENT_SCRIPTS_I18N[lang]?.[stop.id]
  return t ? { name: t.name, lines: t.lines } : { name: stop.name, lines: DOCENT_SCRIPTS[stop.id] }
}

// 카드 문구 (언어별)
export const GUIDE_UI = {
  easy: { call: 'AI 해설사 부르기', end: '해설 끝', more: '💬 더 물어보기', next: '다음 해설', stop: '그만 듣기 (Esc)', muteOn: '목소리 켜기', muteOff: '목소리 끄기', lang: '해설 언어', done: (n) => `${n} 이야기는 여기까지예요. 더 궁금하면 [💬 더 물어보기]를 눌러 보세요!`, bubbleDone: (n) => `${n} 이야기는 여기까지예요. 더 궁금하면 물어보세요!` },
  en: { call: 'Call AI Docent', end: 'Done', more: '💬 Ask more', next: 'Next', stop: 'Stop (Esc)', muteOn: 'Turn voice on', muteOff: 'Turn voice off', lang: 'Language', done: (n) => `That's all about ${n}. Tap [💬 Ask more] if you're curious!`, bubbleDone: (n) => `That's all about ${n}. Ask me anything!` },
  zh: { call: '呼叫AI讲解员', end: '讲解结束', more: '💬 继续提问', next: '下一句', stop: '停止 (Esc)', muteOn: '打开语音', muteOff: '关闭语音', lang: '讲解语言', done: (n) => `${n}的介绍就到这里。想了解更多请点[💬 继续提问]！`, bubbleDone: (n) => `${n}的介绍就到这里，欢迎提问！` },
  ja: { call: 'AIガイドを呼ぶ', end: '解説終了', more: '💬 もっと聞く', next: '次へ', stop: 'やめる (Esc)', muteOn: '音声オン', muteOff: '音声オフ', lang: '解説の言語', done: (n) => `${n}のお話はここまでです。もっと知りたいときは[💬 もっと聞く]を押してください！`, bubbleDone: (n) => `${n}のお話はここまでです。気軽に聞いてください！` },
}
const loadLang = () => {
  try {
    const v = globalThis.localStorage?.getItem(LANG_KEY)
    return LANG_IDS.includes(v) ? v : 'easy'
  } catch {
    return 'easy'
  }
}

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

let endTimer = null

export const useDocentTour = create((set, get) => ({
  // active: { stop, lines, idx, pos:[x, 발 y, z], yaw, startedAt, leavingAt }
  active: null,
  muted: loadMuted(),
  lang: loadLang(), // 해설·채팅 공용 언어 ('easy' = 한국어 쉬운 설명 · en · zh · ja)
  setLang(lang) {
    if (!LANG_IDS.includes(lang) || lang === get().lang) return
    globalThis.speechSynthesis?.cancel()
    set({ lang })
    try {
      globalThis.localStorage?.setItem(LANG_KEY, lang)
    } catch {
      // 저장 못 해도 이번 접속 동안은 그대로
    }
  },
  chatOpen: false,
  near: null, // 지금 가까이 있는 해설 자리 (캡슐 버튼을 보여 줘요)
  callRequested: false, // 캡슐을 눌렀어요 → 3D 장면이 해설사를 세우고 start()
  setNear(stop) {
    if (get().near !== stop) set({ near: stop })
  },
  call() {
    if (get().near && !get().active) set({ callRequested: true })
  },
  start(stop, pos, yaw) {
    clearTimeout(endTimer)
    set({ callRequested: false, active: { stop, lines: DOCENT_SCRIPTS[stop.id], idx: 0, pos, yaw, startedAt: performance.now(), leavingAt: 0 } })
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

/** 지금 위치에서 가장 가까운 해설 자리 (TRIGGER_RADIUS 안) — 캡슐을 눌러 부르니 다시 부르는 시간 제한은 없어요 */
export function stopToStart(x, z, areaId) {
  let best = null
  let bestD = TRIGGER_RADIUS
  for (const s of DOCENT_STOPS) {
    if (areaId && s.area !== areaId) continue
    const d = Math.hypot(x - s.pos[0], z - s.pos[2])
    if (d < bestD) {
      best = s
      bestD = d
    }
  }
  return best
}

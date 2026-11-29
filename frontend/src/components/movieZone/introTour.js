import { create } from 'zustand'
import { useGameStore } from '../../store/gameStore.js'

// [3. 개발 > 프론트엔드] 영화·드라마 구역 미리보기 (시연 영상) — 혜진 구역 전용
// 처음 입구를 지날 때 한 번 보여 주는 "브랜드 필름" 형식 영상 (11/27, 기업 소개 영상 「The Specialist」 연출 참고):
//   ① 검은 화면 타이틀 "Specialized in [ 영화·드라마 ]"
//   ② 화면 가득 드론처럼 천천히 미끄러지는 장면들 (경복궁 5곳 + 경성거리 2곳) — 첫 장면 하늘에 큰 제목, 장면마다 큰 숫자(연도·높이 등),
//      오른쪽 아래 장소 이름표, 가운데 아래 자막, 오른쪽 아래 로고. 장면 사이는 부드럽게 어두워졌다 밝아져요
//   ③ 흰 화면 마무리 타이틀 → 입장 배너
// 파일 없는 "게임 안 영상"이라 맵이 바뀌어도 그대로 따라가요. 안내판의 [🎬 미리보기]로 다시 볼 수 있어요.
// 좌표는 월드 기준: from → to 로 카메라가 움직이고 look 을 바라봐요.

export const INTRO_SEC = 2.8 // 첫 타이틀
export const SHOT_SEC = 5 // 장면 하나
export const OUTRO_SEC = 2.6 // 마지막 타이틀

export const SHOTS = [
  {
    label: '경복궁 광화문',
    stat: '1395',
    statNote: '경복궁을 세운 해',
    desc: '조선의 정궁으로 들어가는 문',
    line: '1395년 조선의 법궁 경복궁, 그 첫 문 광화문에서 여정이 시작돼요',
    from: [-6, 10, 20],
    to: [4, 8, 30],
    look: [0, 5, 55],
  },
  {
    label: '근정전',
    stat: '13',
    statNote: '두루마리 퀴즈 전각 수',
    desc: '사극 「슈룹」 스탬프 · 📜 두루마리 퀴즈',
    line: '전각 문 앞 두루마리를 열어 역사 퀴즈를 풀고 코인을 모아요',
    from: [-11, 10, 64],
    to: [10, 9, 65],
    look: [0, 4, 80],
  },
  {
    label: '경회루',
    stat: '48',
    statNote: '누각을 받친 돌기둥',
    desc: '사극 「홍천기」 스탬프',
    line: '연못 위 돌기둥 누각, 2층 마루까지 직접 올라가 볼 수 있어요',
    from: [-4, 8, 88],
    to: [-5, 7, 113],
    look: [-22, 4, 101],
  },
  {
    label: '향원정 · 건청궁',
    stat: '1887',
    statNote: '궁궐에 전깃불이 켜진 해',
    desc: '궁궐에 처음 전깃불을 밝힌 곳',
    line: '연못 한가운데 육각 정자와, 고종이 전등을 밝힌 건청궁',
    from: [26, 10, 122],
    to: [0, 9, 124],
    look: [12, 3, 137],
  },
  {
    label: '북악산 · 숙정문',
    stat: '342m',
    statNote: '북악산 높이',
    desc: '고갯길 터널 · 정상 전망대',
    line: '성곽 고갯길을 지나 등산로를 오르면 정상 전망대가 기다려요',
    from: [22, 24, 168],
    to: [-8, 20, 171],
    look: [4.5, 5, 195],
  },
  {
    label: '1930 경성거리 · 종로',
    stat: '1930',
    statNote: '경성거리의 시대',
    desc: '「미스터 션샤인」 종로 전차 정류장 스탬프',
    line: '전차와 인력거가 오가는 종로, 은행과 양화점·사진관이 늘어선 거리를 걸어요',
    from: [-14, 5, 250],
    to: [10, 5, 250],
    look: [16, 5, 231],
  },
  {
    label: '극장·호텔 거리',
    stat: '1938',
    statNote: '「구미호뎐1938」의 경성',
    desc: '「구미호뎐1938」 스탬프 · 광복 프로젝트',
    line: '극장과 호텔, 활동사진관이 늘어선 거리 끝에서 조선총독부 광복 프로젝트가 기다려요',
    from: [-12, 7, 246],
    to: [-12, 7, 262],
    look: [-31, 6, 282],
  },
]

export const TOUR_SEC = INTRO_SEC + SHOTS.length * SHOT_SEC + OUTRO_SEC
export const TRANS_SEC = 0.8 // 장면 끝에서 다음 장면으로 넘어가는 시간 (화면이 어두워진 동안)

/** 장면 사이 어둡게 하기 정도 0~1: 넘어가기 0.35초 전부터 어두워지고, 다음 장면 처음 0.45초 동안 밝아져요 */
export function dimAt(sec) {
  const local = sec - INTRO_SEC
  if (local < 0) return 1
  if (local < 0.45) return 1 - local / 0.45
  const t = local % SHOT_SEC
  const i = Math.floor(local / SHOT_SEC)
  if (i >= SHOTS.length) return 0
  const glide = SHOT_SEC - TRANS_SEC
  // 다음 장면으로 넘어가기 직전·넘어가는 동안은 어둡게 (마지막 장면은 바로 마무리 화면이라 제외)
  if (i < SHOTS.length - 1 && t > glide - 0.35) return Math.min(1, (t - (glide - 0.35)) / 0.35)
  // 장면 처음은 어둠에서 밝아져요
  if (t < 0.45) return 1 - t / 0.45
  return 0
}

// [7. 유지보수 > 성능·부드러움] 카메라 움직임 (11/27)
// 예전엔 장면마다 빨라졌다 멈추는(가감속) 움직임이라 "멈칫멈칫" 끊겨 보였어요.
// → 장면 안에서는 일정한 속도로 미끄러지듯 움직이고, 다음 장면으로 넘어가는 순간(모자이크가 창을 다 덮은 동안)에만
//   다음 장면 처음 자리로 부드럽게 옮겨 가요. 바라보는 곳도 그때 함께 돌아요.
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)

/** sec초일 때 카메라 자리·바라보는 곳 (out: { pos: [x,y,z], look: [x,y,z] }) */
export function cameraAt(sec, out) {
  const local = sec - INTRO_SEC
  const i = Math.max(0, Math.min(SHOTS.length - 1, Math.floor(local / SHOT_SEC)))
  const s = SHOTS[i]
  const t = local - i * SHOT_SEC
  const glide = SHOT_SEC - TRANS_SEC
  if (t <= glide || i === SHOTS.length - 1) {
    const u = Math.max(0, Math.min(1, t / glide))
    for (let k = 0; k < 3; k++) {
      out.pos[k] = lerp(s.from[k], s.to[k], u)
      out.look[k] = s.look[k]
    }
    return out
  }
  const n = SHOTS[i + 1]
  const u = smooth((t - glide) / TRANS_SEC)
  for (let k = 0; k < 3; k++) {
    out.pos[k] = lerp(s.to[k], n.from[k], u)
    out.look[k] = lerp(s.look[k], n.look[k], u)
  }
  return out
}

const SEEN_KEY = 'hj.introTour.seen.v1'

export function tourSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

// 지금 몇 초째인지 → 장면 번호 (-1: 첫 타이틀, SHOTS.length: 마지막 타이틀)
export function shotAt(sec) {
  if (sec < INTRO_SEC) return -1
  const i = Math.floor((sec - INTRO_SEC) / SHOT_SEC)
  return i >= SHOTS.length ? SHOTS.length : i
}

// active: 재생 중 · shot: 지금 장면 번호 · onEnd: 끝나면 부를 일(입장 배너 띄우기 등)
export const useIntroTour = create((set, get) => ({
  active: false,
  shot: -1,
  startedAt: 0,
  onEnd: null,
  start: (onEnd = null) => {
    if (get().active) return
    useGameStore.setState({ inputLocked: true }) // 영상 동안 캐릭터는 멈춰 있어요
    set({ active: true, shot: -1, startedAt: performance.now(), onEnd })
  },
  setShot: (shot) => {
    if (get().shot !== shot) set({ shot })
  },
  stop: () => {
    const { active, onEnd } = get()
    if (!active) return
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      // 저장이 막힌 브라우저(사생활 모드)에서는 다음에도 한 번 더 보여요
    }
    if (!useGameStore.getState().openPanel) useGameStore.setState({ inputLocked: false })
    set({ active: false, shot: -1, onEnd: null })
    onEnd?.()
  },
}))

import { create } from 'zustand'

// [3. 개발 > 프론트엔드] 1인칭 / 3인칭 바꾸기 (11/29 · 혜진 영화·드라마 구역)
// 언제든 V 키나 화면 위 [👁 1인칭] 버튼으로 내 눈높이(1인칭) ↔ 뒤에서 보기(3인칭)를 바꿔요.
// 실내(전각·총독부·경성역)와 탈것(인력거·기차·전차·놀이기구·열기구)은 이 설정과 상관없이 1인칭이에요 (IndoorView).
const KEY = 'hj.view.fp'
const load = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
export const useViewMode = create((set, get) => ({
  fp: load(),
  toggle: () => {
    const fp = !get().fp
    try {
      localStorage.setItem(KEY, fp ? '1' : '0')
    } catch {
      // 저장 못 해도 이번 화면에서는 바뀌어요
    }
    set({ fp })
  },
}))

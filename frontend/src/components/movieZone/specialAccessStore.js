import { create } from 'zustand'
import { useGameStore } from '../../store/gameStore.js'
import { usePalaceTour } from './palaceTourStore.js'
import { usePortalStore } from './portalStore.js'
import { SPECIAL_LOCATIONS, getSpecialLocation } from './specialLocations.js'
import { useUiStore } from './uiStore.js'

const EMPTY = { restored: {} }

export const selectTimePass = (state, userId) => state.accounts[userId] ?? EMPTY

export const TIME_STAMP_COUNT = SPECIAL_LOCATIONS.length
export const ACCESS_TOAST = '현실 출입통제 구역에 특별 입장했습니다!'

export function timeRestoredCount({ restored }) {
  return SPECIAL_LOCATIONS.filter(({ id }) => restored[id]).length
}

// [7. 유지보수] 시간 탐정 스탬프·쿠폰은 없앴어요 (혜진 요청 11/27).
// 복원(둘러보기) 진행만 이번 접속 동안 기억하고 브라우저에 저장하지 않아요.
// 예전에 브라우저에 저장된 시간 탐정 기록(스탬프·쿠폰)은 여기서 지워요.
try {
  localStorage.removeItem('scenewalk.time-detective')
} catch {
  // 저장소가 막힌 브라우저(사생활 모드)는 지울 것도 없어요
}

export const useTimePass = create((set, get) => ({
  accounts: {},
  restore(userId, id) {
    if (!getSpecialLocation(id)) return
    const pass = selectTimePass(get(), userId)
    if (pass.restored[id]) return
    const restored = { ...pass.restored, [id]: new Date().toISOString() }
    set((s) => ({ accounts: { ...s.accounts, [userId]: { ...pass, restored } } }))
  },
}))

export function specialAccessAvailable() {
  const tour = usePalaceTour.getState()
  const portal = usePortalStore.getState()
  return !useUiStore.getState().modal && !useGameStore.getState().inputLocked
    && !tour.open && !tour.activeActivity && !(portal.active && portal.dismissedId !== portal.active.id)
}

export const useSpecialAccess = create((set, get) => ({
  era: null,
  nearby: null,
  openedNearby: false,
  panel: null,
  pending: null,
  viewYaw: 0,
  requestedYaw: null,
  aim: (yaw) => set({ requestedYaw:yaw }),
  setViewYaw: (yaw) => { if (get().viewYaw !== yaw) set({ viewYaw:yaw }) },
  close: () => set({ panel: null, requestedYaw:null }),
  reset: () => set({ era: null, nearby: null, panel: null, pending: null, openedNearby: false, requestedYaw:null }),
  warp(id) {
    if (get().era && getSpecialLocation(id) && !get().panel && specialAccessAvailable()) set({ pending: id })
  },
  openDocent(id, announce = false) {
    const { era, panel, nearby } = get()
    if (!era || panel || !getSpecialLocation(id) || !specialAccessAvailable()) return
    set({ panel: id, openedNearby: id === nearby })
    if (announce) useUiStore.getState().toast(ACCESS_TOAST, 'ok')
  },
  sync(era, nearby) {
    const state = get()
    if (!era) {
      if (state.era || state.panel || state.pending) state.reset()
      return
    }
    if (state.era !== era || state.nearby !== nearby) {
      set({ era, nearby, openedNearby: state.nearby === nearby && state.openedNearby })
    }
    if (nearby && !get().openedNearby) state.openDocent(nearby, true)
  },
  arrived(id, era) {
    set({ pending: null, nearby: id, era, openedNearby: false })
    get().openDocent(id, true)
  },
}))

import { useEffect } from 'react'
import { useViewMode } from './viewMode.js'

// [3. 개발 > 프론트엔드] 1인칭 ↔ 3인칭 V 키 (11/29) — 3인칭·1인칭 둘 다로 플레이
export default function ViewToggle() {
  const toggle = useViewMode((s) => s.toggle)
  useEffect(() => {
    const onKey = (e) => {
      if (e.code !== 'KeyV' || e.repeat) return
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
  // 11/29: 화면 버튼은 없앴어요 (V 키로만 1인칭 ↔ 3인칭)
  return null
}

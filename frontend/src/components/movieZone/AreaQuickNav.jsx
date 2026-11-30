import { useEffect, useState } from 'react'
import { GUIDE_AREAS } from './palaceGuide.js'
import { requestPalaceWarp, usePalaceSeatStore } from './palaceSeating.js'
import { useCurrentHjArea } from './hjAreas.js'

// [3. 개발 > 프론트엔드] 건물 바로가기 (11/30 · 혜진 영화·드라마 구역)
// 경복궁·경성거리 안에 들어오면 화면 위에 [🏯 경복궁 바로가기 ▾] 버튼 하나만 떠요.
// 누르면 그 구역 건물이 여러 줄 칸으로 한눈에 펼쳐지고(옆으로 밀 필요 없음), 하나를 고르면 그 건물 바로 앞으로 옮겨 주고 접혀요.
// Esc나 바깥 클릭으로도 접혀요. 앉아 있거나 탈것에 타고 있으면 먼저 내려야 해요.
export default function AreaQuickNav() {
  const areaId = useCurrentHjArea((s) => s.id)
  const seated = usePalaceSeatStore((s) => s.seated)
  const [open, setOpen] = useState(false)
  const area = GUIDE_AREAS.find((a) => a.id === areaId)
  useEffect(() => setOpen(false), [areaId])
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!area || !area.stops.length) return null
  return (
    <nav className={`hj-quicknav ui-interactive${open ? ' is-open' : ''}`} aria-label={`${area.name} 건물 바로가기`}>
      <button type="button" className="hj-quicknav__title" aria-expanded={open} onClick={(e) => (e.currentTarget.blur(), setOpen((v) => !v))}>
        {area.name} 바로가기 {open ? '▴' : '▾'}
      </button>
      {open && (
        <>
          <p className="hj-quicknav__hint">{seated ? '내린 뒤에 이동할 수 있어요' : '가고 싶은 곳을 누르면 그 앞으로 옮겨 줘요'}</p>
          <div className="hj-quicknav__grid">
            {area.stops.map((s) => (
              <button
                key={s.id}
                type="button"
                className="hj-quicknav__chip"
                disabled={Boolean(seated)}
                title={s.note}
                onClick={(e) => {
                  e.currentTarget.blur()
                  requestPalaceWarp(s.pos)
                  setOpen(false)
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        </>
      )}
    </nav>
  )
}

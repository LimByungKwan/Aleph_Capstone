import { useState } from 'react'
import { GUIDE_AREAS } from './palaceGuide.js'
import { requestPalaceWarp, usePalaceSeatStore } from './palaceSeating.js'
import { useCurrentHjArea } from './hjAreas.js'

// [3. 개발 > 프론트엔드] 건물 바로가기 줄 (11/30 · 혜진 영화·드라마 구역)
// 경복궁·경성거리 안에 들어오면 화면 위에 그 구역 건물 이름이 나란히 떠요 → 누르면 그 건물 바로 앞으로 옮겨 줘요.
// (안내판과 같은 목록 · 앉아 있거나 탈것에 타고 있으면 먼저 내려야 해요)
export default function AreaQuickNav() {
  const areaId = useCurrentHjArea((s) => s.id)
  const seated = usePalaceSeatStore((s) => s.seated)
  const [open, setOpen] = useState(true)
  const area = GUIDE_AREAS.find((a) => a.id === areaId)
  if (!area || !area.stops.length) return null
  return (
    <nav className="hj-quicknav ui-interactive" aria-label={`${area.name} 건물 바로가기`}>
      <button type="button" className="hj-quicknav__title" aria-expanded={open} onClick={(e) => (e.currentTarget.blur(), setOpen((v) => !v))}>
        {area.name} {open ? '▴' : '▾'}
      </button>
      {open &&
        area.stops.map((s) => (
          <button
            key={s.id}
            type="button"
            className="hj-quicknav__chip"
            disabled={Boolean(seated)}
            title={seated ? '내린 뒤에 이동할 수 있어요' : s.note}
            onClick={(e) => {
              e.currentTarget.blur()
              requestPalaceWarp(s.pos)
            }}
          >
            {s.name}
          </button>
        ))}
    </nav>
  )
}

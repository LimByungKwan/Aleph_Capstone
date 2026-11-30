import { mapPlaces } from '../../data/mapData.js'
import { useGameStore } from '../../../store/gameStore.js'
import { useWarps } from './bk_warpStore.js'
import { JM_REAL_PLACES } from './jm_zoneMap.jsx'

// 애니메이션 구역(JM) 가게 창 아래 「관련 가게」 — 담당: 지민 (11/30)
// 가게(E·클릭)에서 뜨는 공용 대화창(movieZone/DialogBox.jsx)에 한 줄로 끼워 넣음
//   위: 맵 안에서 같은 작품 장소(명장면) → 「바로가기」 (구역 지도 창과 같은 병관 님 워프 요청)
//   아래: 실제로 가 볼 수 있는 가게 1곳 → 구글 지도 새 창 (JM_REAL_PLACES, places.json 설명과 같은 내용)
// 6곳 모두 위·아래 최소 1곳씩 있게 데이터를 맞춰 둠 (빈 목록 없음)

const CSS = `
.jm-rel{margin-top:10px;display:grid;gap:8px}
.jm-rel h4{margin:0 0 4px;font-size:13px;font-weight:700;color:#8a6a4a;letter-spacing:.02em}
.jm-rel ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.jm-rel li{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:rgba(255,248,238,.9);border:1px solid rgba(160,110,70,.18)}
.jm-rel li .t{flex:1;min-width:0;display:grid;gap:1px}
.jm-rel li b{font-size:14px;color:#3b2a1e}
.jm-rel li small{font-size:12px;color:#7a6656;line-height:1.35}
.jm-rel li button,.jm-rel li a{flex:none;font:inherit;font-size:13px;font-weight:700;padding:6px 12px;border-radius:999px;border:0;cursor:pointer;text-decoration:none;white-space:nowrap}
.jm-rel li button{background:#c4553a;color:#fff}
.jm-rel li a{background:#fff;color:#c4553a;border:1px solid #c4553a}
`

const mapsUrl = (query) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`

export function JmShopRelated({ place }) {
  if (place.zone !== 'JM' || place.type !== 'cafe') return null
  const inMap = mapPlaces.filter((p) => p.zone === 'JM' && p.id !== place.id && p.work && p.work === place.work)
  const real = JM_REAL_PLACES[place.id]

  const travel = (p) => {
    useGameStore.getState().close() // 창을 닫고(캐릭터 다시 움직이게) 그 자리로
    useWarps.setState({ request: { center: [p.position[0], p.position[2]], label: p.name } })
  }

  return (
    <div className="jm-rel">
      <style>{CSS}</style>
      {inMap.length > 0 && (
        <div>
          <h4>맵 안 같은 작품 장소</h4>
          <ul>
            {inMap.map((p) => (
              <li key={p.id}>
                <span className="t"><b>{p.name}</b><small>{p.type === 'spot' ? '스탬프를 찍으면 이 가게 쿠폰이 나와요' : '같은 작품 가게'}</small></span>
                <button type="button" onClick={() => travel(p)}>바로가기 →</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {real && (
        <div>
          <h4>실제로 가 볼 수 있는 가게</h4>
          <ul>
            <li>
              <span className="t"><b>{real.name}</b>{real.note && <small>{real.note}</small>}</span>
              <a href={mapsUrl(real.query)} target="_blank" rel="noopener noreferrer">지도 열기 ↗</a>
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}

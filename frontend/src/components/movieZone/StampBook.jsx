import places from '@shared/places.json'
import { formatTime, listMyStamps } from '../../api/client.js'
import { useUiStore } from './uiStore.js'
import { LoadingBlock, Modal, TYPE_LABEL, errorText, useAsync } from './common.jsx'

// [3. 개발 > 프론트엔드] 스탬프북: 스탬프를 찍을 수 있는 모든 장소 + 내가 받은 것 표시
// [7. 유지보수] 스탬프북에서 뺀 장소 (혜진 요청 11/27). 장소 목록(shared/places.json)과 맵의 스탬프 찍기는 그대로 두고
// 스탬프북 화면에서만 안 보이게 해요. 시간 탐정 스탬프 칸도 스탬프북에서 뺐어요.
const HIDDEN = new Set([
  'spot_busstop', // 여름 정류장
  'shop_hj_snack', // 정류장 분식
  'spot_hj_vintage', // 빈티지 골목
  'spot_hj_breakwater', // 방파제 & 등대
  'spot_mural', // 날개 벽화 골목
  'spot_wall', // 골목길 고백 담벼락
  'spot_hj_hyangwonjeong', // 향원정 달밤 다리
])
const STAMPABLE = places.filter((p) => p.type !== 'npc' && !HIDDEN.has(p.id))

// [3. 개발 > 프론트엔드] 스탬프 찍는 법 (11/27) — 아직 하나도 없으면 펼쳐 두고, 모으기 시작하면 접어 둬요
export function StampHowTo({ open = false }) {
  return (
    <details className="stamp-howto" open={open}>
      <summary>📍 스탬프는 이렇게 찍어요</summary>
      <ol>
        <li>맵에서 <strong>촬영지</strong> 표시가 있는 곳을 찾아가요. 안내판·미니맵을 누르면 바로 갈 수 있어요.</li>
        <li>가까이 가면 화면 위에 <strong>「촬영지 · 장소 이름」</strong>이 떠요. 이때 <kbd>E</kbd>를 눌러요.</li>
        <li>장소 이야기가 끝나면(<strong>건너뛰기</strong>도 돼요) <strong>[스탬프 찍기]</strong>를 눌러요.</li>
        <li>로그인해야 스탬프가 저장돼요. 한 장소에서 한 번만 받을 수 있어요.</li>
        <li>연결된 가게가 있는 촬영지는 가게 쿠폰이 쿠폰함으로 들어와요. (예: 종로 전차 정류장 → 정류장 분식)</li>
      </ol>
    </details>
  )
}

export default function StampBook({ onClose }) {
  const userId = useUiStore((s) => s.userId)
  const { data, loading, error, reload } = useAsync(() => listMyStamps({ userId }), [userId])
  const byPlace = new Map((data?.stamps ?? []).map((s) => [s.placeId, s]))
  const done = STAMPABLE.filter((p) => byPlace.has(p.id)).length

  return (
    <Modal title="📖 스탬프북" onClose={onClose} labelledBy="ui-stampbook-title">
      {loading && !data ? (
        <LoadingBlock rows={2} />
      ) : error ? (
        <div className="ui-alert ui-alert--error">
          {errorText(error)}{' '}
          <button type="button" className="ui-btn" onClick={reload}>
            다시 불러오기
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <strong>
              {done} / {STAMPABLE.length} 수집
            </strong>
            <span style={{ color: 'var(--ui-muted)' }}>{done === STAMPABLE.length ? '모든 스탬프 완성! 🎉' : '촬영지에서 E를 눌러 스탬프를 찍어요'}</span>
          </div>
          <div className="ui-progress" role="progressbar" aria-valuemin={0} aria-valuemax={STAMPABLE.length} aria-valuenow={done}>
            <span style={{ width: `${(done / STAMPABLE.length) * 100}%` }} />
          </div>
          <StampHowTo open={done === 0} />

          <div className="ui-stamps">
            {STAMPABLE.map((place) => {
              const stamp = byPlace.get(place.id)
              return (
                <article key={place.id} className={`ui-stamp ${stamp ? 'ui-stamp--done' : ''}`}>
                  <div className="ui-stamp__seal" aria-hidden="true">
                    {stamp ? '방문\n인증' : '?'}
                  </div>
                  <div className="ui-stamp__name">{place.name}</div>
                  <div className="ui-stamp__meta">
                    <span className={`ui-badge ui-badge--${place.type}`}>{TYPE_LABEL[place.type]}</span>
                  </div>
                  <div className="ui-stamp__meta">{stamp ? `${formatTime(stamp.createdAt)} 획득` : '아직 못 받았어요'}</div>
                </article>
              )
            })}
          </div>
        </>
      )}
    </Modal>
  )
}

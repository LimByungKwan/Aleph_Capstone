// [3. 개발 > 프론트엔드] 구역 쿠폰: 쿠폰함에 처음부터 들어 있는 쿠폰 (혜진 · 쿠폰함 담당, 11/27)
// 네 구역(애니메이션 · 데이트 코스 · K-POP · 영화·드라마) + 별빛 전망대 + 해월 드림파크에 하나씩.
// 스탬프로 발급되는 가게 쿠폰(서버 DB, 사장님이 코드로 사용 처리)과 달리, 모두에게 같은 가상 체험 쿠폰이라
// 화면에 보여 주는 쿠폰이에요 (사장님 화면의 코드 사용 처리 대상이 아님).

const VALID_UNTIL = '2026-12-31'

export const ZONE_COUPONS = [
  {
    id: 'zone_jm',
    zone: '애니메이션 구역',
    shopName: '도토리 찻집',
    title: '애니메이션 구역 찻집 음료 1+1 쿠폰',
    discount: '1+1',
    color: '#5f8f6b',
  },
  {
    id: 'zone_bk',
    zone: '데이트 코스 구역',
    shopName: '소란 커피',
    title: '데이트 코스 커플 음료 20% 할인 쿠폰',
    discount: '20% OFF',
    color: '#d0698f',
  },
  {
    id: 'zone_sg',
    zone: 'K-POP 구역',
    shopName: 'SUNGRAY 공식 팝업스토어',
    title: 'K-POP 구역 굿즈 10% 할인 쿠폰',
    discount: '10% OFF',
    color: '#7a63c9',
  },
  {
    id: 'zone_hj',
    zone: '영화·드라마 구역',
    shopName: '경성 의상실',
    title: '한복·개화기 의상 대여 20% 할인 쿠폰',
    discount: '20% OFF',
    color: '#b4573a',
  },
  {
    id: 'spot_tower',
    zone: '별빛 전망대',
    shopName: '별빛 전망대',
    title: '별빛 전망대 야경 망원경 무료 이용권',
    discount: 'FREE',
    color: '#3c5a99',
  },
  {
    id: 'spot_dreampark',
    zone: '해월 드림파크',
    shopName: '해월 드림파크',
    title: '해월 드림파크 놀이기구 1회 무료 이용권',
    discount: 'FREE RIDE',
    color: '#e0913a',
  },
].map((c) => ({ ...c, validUntil: VALID_UNTIL }))

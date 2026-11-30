export const KPOP_PLACES_PANEL = 'sg_kpop_places'

// README의 K-POP 구역 연동 장소 순서.
export const kpopPlaces = [
  ['SUNGRAY 공연 돔', 'KSPO DOME', '서울 송파구 올림픽로 424'],
  ['SUNSET WAVE 야외무대', '노들섬', '서울 용산구 양녕로 445', 'ChIJ0bUOvQehfDURl2bPSamUqaE'],
  ['뮤직비디오 촬영 골목', '용마랜드', '서울 중랑구 망우로70길 118'],
  ['오디션·레코딩 스튜디오', '하이커 그라운드', '서울 중구 청계천로 40'],
  ['SUNGRAY 공식 팝업스토어', '케이팝 스퀘어 홍대', '서울 마포구 양화로 141'],
].map(([scene, name, address, placeId]) => {
  const params = new URLSearchParams({ api: '1', query: `${name} ${address}` })
  // 노들섬 주소에는 여러 시설이 있어 Google 장소 ID로 목적지를 지정합니다.
  if (placeId) params.set('query_place_id', placeId)
  return { scene, name, address, href: `https://www.google.com/maps/search/?${params}` }
})

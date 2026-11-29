-- 스탬프 장소 정리 (11/27, 혜진 · 스탬프북 담당)
-- ① 영화·드라마 구역 스탬프 장소를 실제 사극·경성 드라마로
-- 경복궁: 「슈룹」 근정전 앞마당 · 「홍천기」 경회루 · 「철인왕후」 교태전 · 「동궁」 자선당
-- 경성거리: 「100일의 거짓말」 총독부 앞 · 「구미호뎐1938」 극장·호텔 거리 · 「경성크리처」 백화점 거리 · 「미스터 션샤인」 종로 전차 정류장
-- 근정전·경회루는 id를 그대로 두고 이름·작품명만 바꿔요 → 이미 받은 스탬프 기록은 그대로
-- 시연 4번(드라마 구역 스탬프 → 쿠폰 → 사장님 사용 처리): 정류장 분식(shop_hj_snack)을 「미스터 션샤인」 종로 전차 정류장과 같은 작품으로 묶어요
--   → 정류장 스탬프를 찍으면 정류장 분식 쿠폰 발급 (stamp 함수의 "같은 구역 + 같은 작품" 규칙 그대로) · 나머지 7곳은 같은 작품 가게가 없어 쿠폰 없음
-- ② 다른 구역에 새로 생긴 장소 중 스탬프가 없던 곳 6곳 추가 (작품명 없음 → 쿠폰 규칙에 영향 없음)
--   데이트: 하얀 갤러리 · 별빛 루프탑 영화관 / 애니: 터널 앞 두 얼굴 석상 · 등롱 골목 입구 / K-POP: 뮤비 촬영 골목 · SUNGRAY 엔터테인먼트
-- 여러 번 실행해도 결과가 같음
-- 원본: shared/places.json (supabase/seed.sql 도 같은 내용으로 다시 만듦)

insert into public.places (id, type, zone, name, work) values
  ('spot_hj_geunjeongjeon', 'spot', 'HJ', '근정전 앞마당', '드라마 「슈룹」'),
  ('spot_hj_gyeonghoeru', 'spot', 'HJ', '경회루', '드라마 「홍천기」'),
  ('spot_hj_gyotaejeon', 'spot', 'HJ', '교태전 (중전의 침전)', '드라마 「철인왕후」'),
  ('spot_hj_donggung', 'spot', 'HJ', '자선당 (동궁)', '드라마 「동궁」'),
  ('spot_gs_gov', 'spot', 'HJ', '조선총독부 앞', '드라마 「100일의 거짓말」'),
  ('spot_gs_theater', 'spot', 'HJ', '극장·호텔 거리', '드라마 「구미호뎐1938」'),
  ('spot_gs_department', 'spot', 'HJ', '백화점 거리', '드라마 「경성크리처」'),
  ('spot_gs_tram', 'spot', 'HJ', '종로 전차 정류장', '드라마 「미스터 션샤인」'),
  ('shop_hj_snack', 'cafe', 'HJ', '정류장 분식', '드라마 「미스터 션샤인」'),
  ('spot_bk_gallery', 'spot', 'BK', '하얀 갤러리', null),
  ('spot_bk_cinema', 'spot', 'BK', '별빛 루프탑 영화관', null),
  ('spot_jm_tunnel', 'spot', 'JM', '터널 앞 두 얼굴 석상', null),
  ('spot_jm_town_gate', 'spot', 'JM', '등롱 골목 입구 「灯籠横丁」', null),
  ('spot_sg_alley', 'spot', 'SG', '뮤비 촬영 골목', null),
  ('spot_sg_agency', 'spot', 'SG', 'SUNGRAY 엔터테인먼트', null)
on conflict (id) do update set type = excluded.type, zone = excluded.zone, name = excluded.name, work = excluded.work;

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { create } from 'zustand'
import { useGameStore } from '../../../store/gameStore.js'
import { layout, mapPlaces } from '../../data/mapData.js'
import { useWarps } from './bk_warpStore.js'
import { findPlayer } from '../../Player/findPlayer.js'

// 애니메이션 구역(JM) 지도 창 — 담당: 지민 (11/27)
// 터널 나와서 강 건너기 전 「구역 지도 팻말」(jmZoneBoard)을 누르면 열림 (경복궁 「관람길」 안내판처럼): 구역 평면도 + 명장면·가게·마을 시설 핀 → 누르면 그 자리로 이동
// 이동은 병관 님 워프 요청(bk_warpStore.js의 center 요청)을 빌려 씀 → 공용 파일을 고치지 않음
// 창은 <dialog>.showModal()이라 3D 화면 위 최상단 층에 뜸 (Html 안에 있어도 위치가 틀어지지 않음)
// 지도 좌표 = 월드 좌표 (x 오른쪽, z 아래쪽 = 남쪽). 위쪽이 북쪽(온천장)

export const JM_MAP_PANEL = 'jm_zone_map'

export function openJmZoneMap(signId) {
  const game = useGameStore.getState()
  if (!game.openPanel) game.open({ type: JM_MAP_PANEL, placeId: signId })
}
function closeJmZoneMap() {
  const game = useGameStore.getState()
  if (game.openPanel?.type === JM_MAP_PANEL) game.close()
}

// 보이는 범위 (월드 좌표): 입구 숲(남) ~ 온천장 섬(북)
const VIEW = { x0: -96, x1: 96, z0: -288, z1: -38 }
const ORIGIN_Z = -85 // 구역 origin z (구역 좌표 → 월드: z - 85)
const w2 = ([x, z]) => [x, z + ORIGIN_Z]

// 실제로 가 볼 수 있는 곳 (현지 성지·가게) 조사 기록. (11/27) 구역 지도 창은 「바로가기」만 두기로 해서 지금 화면에서는 안 씀
// (11/30) 가게 창 「실제로 가 볼 수 있는 가게」(jm_shopRelated.jsx)에서 가게 6곳을 씀 — note = 창에 나오는 한 줄 설명
// query는 구글 지도 검색어 그대로. 11/27 조사 결과로 채움 (가게 6곳은 places.json 설명에도 같은 내용을 적어 둠 — 바꿀 땐 둘 다)
// kind: 'shop' = 실제로 그 메뉴·체험을 하는 가게 / 'spot' = 가게는 없고 근처 성지·명소로 안내
// ⚠ 작품 공식 콜라보 가게는 하나도 없음 (팬·관광 매체가 꼽는 모델지 기준). 기간 한정 팝업은 넣지 않음
export const JM_REAL_PLACES = {
  // 명장면
  spot_jm_crossing: { kind: 'spot', name: '토토로의 숲 1호지 (사이타마 도코로자와)', query: 'トトロの森1号地' }, // jm_realSpotData.js crossing과 같게 (11/27 리뷰)
  spot_jm_stairs: { kind: 'spot', name: '케타와카미야 신사 (기후 히다후루카와)', query: '気多若宮神社' },
  spot_jm_shrine: { kind: 'spot', name: '호만구 가마도 신사 (후쿠오카 다자이후)', query: '宝満宮竈門神社' },
  spot_jm_sakura_river: { kind: 'spot', name: '시라타니운스이쿄 이끼 숲 (가고시마 야쿠시마)', query: '白谷雲水峡 苔むす森' },
  spot_jm_onsen: { kind: 'spot', name: '에도도쿄 건축물원 고다카라유 (도쿄 고가네이)', query: '江戸東京たてもの園' },
  spot_jm_hill: { kind: 'spot', name: '아마미야 신사 (구마모토 사가라무라)', query: '雨宮神社 相良村' },
  // 가게
  shop_jm_donguri: { kind: 'shop', name: '시로히게 슈크림 공방 (도쿄 세타가야)', note: '토토로 모양 슈크림을 파는 디저트 공방', query: '白髭のシュークリーム工房' },
  shop_jm_kumihimo: { kind: 'shop', name: '히다후루카와 사쿠라 물산관 (기후 히다)', note: '성지 마을에서 매듭끈(쿠미히모) 만들기 체험 · 예약제', query: '飛騨古川さくら物産館' },
  shop_jm_manju: { kind: 'shop', name: '가스리야 본점 (에히메 도고 온천)', note: '도고 온천 본관 앞 상점가 · 온천 상징을 본뜬 「유다마 만주」', query: '絣屋 道後' },
  shop_jm_fuji: { kind: 'shop', name: '후나바시야 가메이도텐진 앞 본점 (도쿄)', note: '등꽃 명소 가메이도텐진 앞 노포 · 칡떡과 차', query: '船橋屋 亀戸天神前本店' },
  // (11/30) 실제 가게가 없던 2곳 채움 — 근거: rurubu 기사(2026-01 갱신) / 국토교통성 관광 다국어 해설(鍛冶屋町通り) + 구마모토일일신문(나츠메 그림자 영상)
  shop_jm_sakura: { kind: 'shop', name: 'Plant-based Cafe＆Act【ne-】 (가고시마 야쿠시마 안보)', note: '이끼 숲의 섬 야쿠시마, 숲 근처 식물성 식사 카페 · 일~수 휴무', query: '鹿児島県熊毛郡屋久島町安房2739-343' },
  shop_jm_antique: { kind: 'shop', name: '釜田醸造所 (구마모토 히토요시)', note: '나츠메 그림자 영상이 비치는 鍛冶屋町通り의 된장·간장 양조장 · 견학 무료', query: '釜田醸造所 人吉' },
}

// 마을 시설 (구역 좌표로 적고 월드로 바꿈). go = 이동할 자리(평평한 바닥 근처)
const FACILITIES = [
  { id: 'tunnel', name: '붉은 탑 터널 (입구)', go: [0, 30] },
  { id: 'field', name: '풀밭 언덕 · 마른 강 징검돌', go: [0, -8] },
  // 12/01: 무대 계단이 서쪽(옛 언덕 자리)으로 옮겨짐 → 계단 밑 바로 옆 풀밭. x를 20 이상으로 둬야 노선도에서 동쪽 갈래로 그려짐
  { id: 'stage', name: '전망 무대', go: [20.5, -4.6] },
  { id: 'gate', name: '마을 문 「灯籠横丁」', go: [0, -56] },
  { id: 'cross', name: '음식점 거리 사거리', go: [0, -77] },
  { id: 'garden', name: '배추밭 정원', go: [62, -112] },
  { id: 'bridge', name: '온천장 붉은 다리', go: [0, -128] },
  { id: 'yard', name: '온천장 「湯灯屋」 앞마당', go: [0, -153] },
  { id: 'pier', name: '바다 역 「湯灯駅」 선착장', go: [-76, -133.7] },
].map((f) => ({ ...f, go: w2(f.go) }))

// 평면도에 그릴 소품 (layout.props 중 JM 것만, 종류별 색)
const DRAW = {
  land: ['jmLandFill'],
  hill: ['jmGrassHill', 'jmFloor', 'jmMossPath'],
  forest: ['jmForest', 'jmForestPath'],
  dirt: ['jmDirtFloor', 'jmSlopeRoad'],
  river: ['jmBoulderRiver'],
  water: ['jmCanal'],
  house: ['jmEatery', 'jmVerandaShop', 'jmPinkHouse', 'jmShed', 'jmFieldHut', 'jmBoilerBasement'],
  big: ['jmYutoya', 'jmTunnelGate'],
  bridge: ['jmGrandBridge', 'jmPipeBridge'],
}
const COLORS = {
  sea: '#9cc6d6', land: '#cfe0b4', hill: '#b9d39a', forest: '#7fa86a', dirt: '#dcc9a3', river: '#c9d6d2',
  water: '#8cbfd2', house: '#b46a4c', big: '#8a2f2a', bridge: '#c0392b', scene: '#f4d9a8',
}

function rectOf(item) {
  const [x, z] = item.position
  const [w, , d] = item.size ?? [1, 1, 1]
  return { x, z, w, d, rot: -(item.rotationDeg ?? 0) } // three.js y회전(반시계) → SVG 회전(시계)
}

// 평면도 자료: 맵 자료는 실행 중 안 바뀌므로 처음 한 번만 계산해서 팻말 그림·지도 창이 같이 씀 (11/27 최적화)
let planCache = null
function getPlan() {
  if (planCache) return planCache
  const jm = layout.props.filter((p) => p.zone === 'JM')
  const layers = Object.fromEntries(Object.entries(DRAW).map(([k, styles]) => [k, jm.filter((p) => styles.includes(p.style)).map(rectOf)]))
  const scenes = jm.filter((p) => p.style === 'jmSceneRoom').map((p) => {
    const r = rectOf(p)
    const turned = Math.abs(p.rotationDeg ?? 0) === 90
    return { ...r, w: turned ? p.room.d : p.room.w, d: turned ? p.room.w : p.room.d, rot: 0 }
  })
  const roads = layout.roads.filter((r) => r.zone === 'JM').map(rectOf)
  planCache = { layers, scenes, roads }
  return planCache
}

const SCENE_NO = { spot_jm_crossing: '①', spot_jm_stairs: '②', spot_jm_shrine: '③', spot_jm_sakura_river: '④', spot_jm_onsen: '⑤', spot_jm_hill: '⑥' }
const WORK_OF = (p) => (p.work ?? '').replace(/^애니메이션\s*/, '')

// ── 노선도 (12/01, C안) ─────────
// 실제 평면도는 작은 사각형뿐이라 이름이 안 읽혀서, 남(터널)→북(온천장) 한 줄 노선으로 바꿈
// 줄기 = 마을 큰길 위 시설(x가 가운데), 가지 = 왼쪽·오른쪽 명장면(+ 같은 작품 가게)·시설. 세로 순서는 실제 z 순서 그대로
const R = { W: 400, H: 580, top: 64, bottom: 520, z0: -50, z1: -245, trunk: 200, gap: 50 }
const rz = (z) => R.bottom - ((R.z0 - z) / (R.z0 - R.z1)) * (R.bottom - R.top) // z0(남)→아래, z1(북)→위
const NO = (id) => '①②③④⑤⑥'.indexOf(SCENE_NO[id]) + 1
const SHORT_WORK = (p) => WORK_OF(p).replace(/[「」]/g, '').replace('센과 치히로의 행방불명', '센과 치히로')

// 줄기 역 이름표는 짧게 (긴 이름은 오른쪽 목록·마우스 올렸을 때 나옴)
const TRUNK_LABEL = { tunnel: '붉은 탑 터널 · 입구', field: '풀밭 언덕 · 징검돌', gate: '마을 문 「灯籠横丁」', cross: '음식점 거리 사거리', bridge: '온천장 붉은 다리', yard: '온천장 앞마당' }
const trunkW = (label) => Math.max(96, label.length * 12.5 + 26)

let routeCache = null
function getRoute() {
  if (routeCache) return routeCache
  const places = mapPlaces.filter((p) => p.zone === 'JM')
  const spots = places.filter((p) => p.type === 'spot' && SCENE_NO[p.id])
  const shops = places.filter((p) => p.type === 'cafe')
  const trunk = FACILITIES.filter((f) => Math.abs(f.go[0]) < 20).map((f) => ({ ...f, y: rz(f.go[1]) }))
  const branches = []
  for (const s of spots) {
    const [x, , z] = s.position
    const shop = shops.find((c) => c.work === s.work)
    branches.push({ kind: 'spot', id: s.id, place: s, shop, side: x < -20 ? -1 : 1, y0: rz(z) }) // 가운데(⑤)는 오른쪽 가지로
  }
  for (const f of FACILITIES.filter((f) => Math.abs(f.go[0]) >= 20)) {
    branches.push({ kind: 'facility', id: f.id, fac: f, side: Math.sign(f.go[0]), y0: rz(f.go[1]) })
  }
  // 같은 쪽 가지끼리 겹치지 않게 위에서부터 아래로 밀어냄 (줄은 실제 높이 y0에서 비스듬히 나감)
  for (const side of [-1, 1]) {
    const list = branches.filter((b) => b.side === side).sort((a, b) => a.y0 - b.y0)
    let last = -Infinity
    for (const b of list) { b.y = Math.max(b.y0, last + R.gap); last = b.y }
  }
  routeCache = { trunk, branches }
  return routeCache
}

function RouteMap({ hover, setHover, travel, here }) {
  const { trunk, branches } = getRoute()
  const ev = (id, go, name) => ({
    onClick: () => travel(go, name), onPointerEnter: () => setHover(id), onPointerLeave: () => setHover(null), style: { cursor: 'pointer' },
  })
  const placeGo = (p) => [p.position[0], p.position[2]]
  const yTop = Math.min(...trunk.map((t) => t.y))
  const yBot = Math.max(...trunk.map((t) => t.y))
  const hereY = here ? rz(here[1]) : null
  // 팻말이 줄기 역 바로 옆이면 그 역 이름표를 분홍 테두리로 + 이름표 왼쪽에 「지금 여기」 (겹치지 않게)
  const hereStation = hereY == null ? null : trunk.find((t) => Math.abs(t.y - hereY) < 24) ?? null
  const tagY = hereStation ? hereStation.y : hereY
  const tagRight = hereStation ? R.trunk - trunkW(TRUNK_LABEL[hereStation.id] ?? hereStation.name) / 2 - 6 : R.trunk - 16
  return (
    <svg viewBox={`0 0 ${R.W} ${R.H}`} style={{ width: '100%', height: '100%', display: 'block' }} role="img" aria-label="애니메이션 구역 노선도">
      <rect width={R.W} height={R.H} fill="#f6efdf" />
      <text x={R.trunk} y={26} fontSize={14} textAnchor="middle" fill="#7a6250">↑ 북쪽 (온천장 섬)</text>
      {/* 가지 줄 */}
      {branches.map((b) => {
        const x = R.trunk + b.side * 112
        const sea = b.id === 'pier'
        return (
          <path key={`l-${b.id}`} d={`M${R.trunk} ${b.y0} L${R.trunk + b.side * 70} ${b.y} L${x} ${b.y}`} fill="none"
            stroke={sea ? '#5b9db8' : '#b98a5e'} strokeWidth={4} strokeDasharray={sea ? '8 6' : undefined} strokeLinejoin="round" />
        )
      })}
      {/* 줄기 (마을 큰길) */}
      <line x1={R.trunk} y1={yTop} x2={R.trunk} y2={yBot} stroke="#a0522d" strokeWidth={8} strokeLinecap="round" />
      {/* 줄기 역 (마을 시설) */}
      {trunk.map((t) => {
        const on = hover === t.id
        const label = TRUNK_LABEL[t.id] ?? t.name
        const w = trunkW(label)
        const isHere = hereStation?.id === t.id
        return (
          <g key={t.id} {...ev(t.id, t.go, t.name)}>
            <rect x={R.trunk - w / 2} y={t.y - 15} width={w} height={30} rx={15} fill={on ? '#fff2dc' : '#fffaf0'} stroke={isHere ? '#d6336c' : '#a0522d'} strokeWidth={on || isHere ? 4 : 3} />
            <text x={R.trunk} y={t.y + 5} fontSize={14} textAnchor="middle" fill="#3a2a20" fontWeight={700}>{label}</text>
            <title>{t.name}</title>
          </g>
        )
      })}
      {/* 가지 끝: 명장면(주황 원 + 번호, 작품 이름) · 같은 작품 가게(갈색 사각) · 시설(흰 원) */}
      {branches.map((b) => {
        const x = R.trunk + b.side * 112
        if (b.kind === 'facility') {
          const on = hover === b.id
          return (
            <g key={b.id} {...ev(b.id, b.fac.go, b.fac.name)}>
              <circle cx={x} cy={b.y} r={on ? 11 : 9} fill="#fffaf0" stroke="#5b3a29" strokeWidth={3} />
              <text x={x} y={b.y + 27} fontSize={13} textAnchor="middle" fill="#3a2a20" fontWeight={700}>{b.fac.name.split(/\s*[·「(]/)[0]}</text>
              <title>{b.fac.name}</title>
            </g>
          )
        }
        const p = b.place
        const sx = x
        const on = hover === p.id
        const shopX = x + b.side * 40
        return (
          <g key={b.id}>
            {b.shop && (
              <g {...ev(b.shop.id, placeGo(b.shop), b.shop.name)}>
                <line x1={sx} y1={b.y} x2={shopX} y2={b.y} stroke="#b98a5e" strokeWidth={3} />
                <rect x={shopX - (hover === b.shop.id ? 10 : 8)} y={b.y - (hover === b.shop.id ? 10 : 8)} width={hover === b.shop.id ? 20 : 16} height={hover === b.shop.id ? 20 : 16} rx={3} fill="#7a4a24" stroke="#fff" strokeWidth={2} />
                <title>{b.shop.name}</title>
              </g>
            )}
            <g {...ev(p.id, placeGo(p), p.name)}>
              <circle cx={sx} cy={b.y} r={on ? 16 : 14} fill="#e8792a" stroke="#fff" strokeWidth={3} />
              <text x={sx} y={b.y + 6} fontSize={16} textAnchor="middle" fill="#fff" fontWeight={700}>{NO(p.id)}</text>
              <text x={sx + b.side * 14} y={b.y + 32} fontSize={13} textAnchor="middle" fill="#5b1a12" fontWeight={700}>{SHORT_WORK(p)}</text>
              <title>{p.name}</title>
            </g>
          </g>
        )
      })}
      {/* 지금 여기 (팻말 자리) */}
      {hereY != null && (
        <g style={{ pointerEvents: 'none' }}>
          {!hereStation && <circle cx={R.trunk} cy={hereY} r={9} fill="#d6336c" stroke="#fff" strokeWidth={3} />}
          <path d={`M${tagRight} ${tagY} l-12 -8 v16 z`} fill="#d6336c" />
          <rect x={tagRight - 96} y={tagY - 14} width={86} height={28} rx={14} fill="#d6336c" />
          <text x={tagRight - 53} y={tagY + 5} fontSize={14} textAnchor="middle" fill="#fff" fontWeight={700}>지금 여기</text>
        </g>
      )}
      {/* 범례 */}
      <g fontSize={13} fill="#5b4636">
        <circle cx={40} cy={R.H - 24} r={9} fill="#e8792a" /><text x={55} y={R.H - 19}>명장면</text>
        <rect x={120} y={R.H - 32} width={16} height={16} rx={3} fill="#7a4a24" /><text x={142} y={R.H - 19}>같은 작품 가게</text>
        <circle cx={262} cy={R.H - 24} r={8} fill="#fffaf0" stroke="#5b3a29" strokeWidth={3} /><text x={276} y={R.H - 19}>마을 시설</text>
      </g>
    </svg>
  )
}

const CSS = `
.jm-map{border:none;padding:0;border-radius:18px;background:#fbf6ea;color:#3a2a20;width:min(980px,calc(100vw - 32px));max-height:calc(100dvh - 32px);box-shadow:0 20px 60px #0006;font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif}
.jm-map::backdrop{background:#1d1a2a99}
.jm-map header{display:flex;justify-content:space-between;align-items:flex-start;padding:18px 22px 8px}
.jm-map h2{margin:0;font-size:22px}
.jm-map header p{margin:4px 0 0;font-size:13px;color:#7a6250}
.jm-map .x{border:none;background:#efe4cf;border-radius:10px;width:34px;height:34px;font-size:20px;cursor:pointer;color:#3a2a20}
.jm-map .grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:16px;padding:8px 22px 20px}
.jm-map .plan{aspect-ratio:400/580;max-height:calc(100dvh - 150px);border-radius:12px;overflow:hidden;border:2px solid #8a6a4a;justify-self:center;width:100%}
.jm-map nav{overflow:auto;max-height:calc(100dvh - 150px);padding-right:4px}
.jm-map h3{font-size:14px;margin:10px 0 6px;color:#5b3a29}
.jm-map .note{font-size:12px;color:#8a7260;margin:-2px 0 6px}
.jm-map ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.jm-map li{display:flex;align-items:center;gap:6px;border:1px solid #e3d5bc;border-radius:10px;background:#fff;padding:6px 8px}
.jm-map li[data-on]{border-color:#e8792a;box-shadow:0 0 0 2px #e8792a33}
.jm-map li .go{flex:1;text-align:left;border:none;background:none;cursor:pointer;color:inherit;font:inherit;font-size:13px;padding:2px}
.jm-map li .go b{display:block;font-size:14.5px}
.jm-map li .go small{color:#7a6250;font-size:12.5px}
.jm-map li .jump{font-size:12px;white-space:nowrap;color:#fff;border:none;border-radius:999px;padding:5px 11px;background:#a0522d;cursor:pointer;font-family:inherit;font-weight:700}
.jm-map li .jump:hover{background:#7f3f22}
.jm-map .dot{width:18px;height:18px;border-radius:50%;background:#e8792a;color:#fff;font-size:11px;display:grid;place-items:center;flex:none;font-weight:700}
.jm-map .sq{width:14px;height:14px;border-radius:3px;background:#7a4a24;flex:none}
.jm-map .pin{width:12px;height:12px;border-radius:50%;background:#fffaf0;border:2px solid #5b3a29;flex:none}
@media (max-width:720px){.jm-map .grid{grid-template-columns:1fr}.jm-map .plan{max-height:46dvh;width:auto}}
`

function JmZoneMapDialog() {
  const dialog = useRef(null)
  const [hover, setHover] = useState(null)
  const places = mapPlaces.filter((p) => p.zone === 'JM')
  const spots = places.filter((p) => p.type === 'spot').sort((a, b) => (SCENE_NO[a.id] ?? '').localeCompare(SCENE_NO[b.id] ?? ''))
  const shops = places.filter((p) => p.type === 'cafe')
  const signId = useGameStore((s) => s.openPanel?.placeId)
  const here = useMemo(() => layout.props.find((p) => p.id === signId)?.position ?? null, [signId]) // 창을 연 팻말 자리 = 「지금 여기」

  useEffect(() => {
    const node = dialog.current
    if (!node) return undefined
    node.showModal()
    node.querySelector('.x')?.focus() // 처음 포커스는 닫기 버튼 (링크에 있으면 키 입력으로 새 탭이 열릴 수 있음)
    return () => node.close()
  }, [])

  const travel = ([x, z], label) => {
    closeJmZoneMap()
    useWarps.setState({ request: { center: [x, z], label } })
  }

  const row = (p, mark) => (
    <li key={p.id} data-on={hover === p.id ? '' : undefined} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)}>
      {mark}
      <button type="button" className="go" onClick={() => travel([p.position[0], p.position[2]], p.name)}>
        <b>{p.name.replace(/^명장면 [①-⑥]\s*/, '')}</b><small>{WORK_OF(p)}</small>
      </button>
      <button type="button" className="jump" onClick={() => travel([p.position[0], p.position[2]], p.name)}>바로가기 →</button>
    </li>
  )

  return (
    <dialog ref={dialog} className="jm-map ui-interactive" aria-labelledby="jm-map-title"
      onCancel={(e) => { e.preventDefault(); closeJmZoneMap() }} onKeyDown={(e) => e.stopPropagation()}>
      <style>{CSS}</style>
      <header>
        <div>
          <h2 id="jm-map-title">애니메이션 구역 지도</h2>
          <p>「바로가기」나 지도의 점을 누르면 그 구역으로 바로 이동해요. 실제 성지 정보는 각 명장면 팻말에서 볼 수 있어요.</p>
        </div>
        <button type="button" className="x" aria-label="지도 닫기" onClick={closeJmZoneMap}>×</button>
      </header>
      <div className="grid">
        <div className="plan"><RouteMap hover={hover} setHover={setHover} travel={travel} here={here} /></div>
        <nav aria-label="이동할 곳">
          <h3>명장면 (스탬프)</h3>
          <ul>{spots.map((p) => row(p, <span className="dot">{'①②③④⑤⑥'.indexOf(SCENE_NO[p.id]) + 1 || '★'}</span>))}</ul>
          <h3>같은 작품 가게 (쿠폰)</h3>
          <ul>{shops.map((p) => row(p, <span className="sq" />))}</ul>
          <h3>마을 둘러보기</h3>
          <ul>
            {FACILITIES.map((f) => (
              <li key={f.id} data-on={hover === f.id ? '' : undefined} onPointerEnter={() => setHover(f.id)} onPointerLeave={() => setHover(null)}>
                <span className="pin" />
                <button type="button" className="go" onClick={() => travel(f.go, f.name)}><b>{f.name}</b></button>
                <button type="button" className="jump" onClick={() => travel(f.go, f.name)}>바로가기 →</button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </dialog>
  )
}

// ── 구역 지도 팻말 (터널 나와서 강 건너기 전, 11/27) ─────────
// size [가로, 높이, 두께]. 판에 평면도 그림 + 「누르면 크게 보기」. 누르거나 가까이서 버튼·E → 지도 창
const NEAR = 3.4
const useNearBoard = create((set) => ({ near: false, set: (near) => set({ near }) }))

function drawBoardTexture(plan, here) { // here = 팻말 자리 [x, z] (월드) → 판 그림의 「지금 여기」
  const W = 512
  const H = 700
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  g.fillStyle = '#f3e6c8'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#5b1a12'
  g.font = 'bold 40px "Malgun Gothic", sans-serif'
  g.textAlign = 'center'
  g.fillText('애니메이션 구역 지도', W / 2, 52)
  const box = { x: 24, y: 72, w: W - 48, h: H - 150 }
  const sx = box.w / (VIEW.x1 - VIEW.x0)
  const sz = box.h / (VIEW.z1 - VIEW.z0)
  const tx = (x) => box.x + (x - VIEW.x0) * sx
  const tz = (z) => box.y + (z - VIEW.z0) * sz
  g.save()
  g.beginPath()
  g.rect(box.x, box.y, box.w, box.h)
  g.clip()
  g.fillStyle = COLORS.sea
  g.fillRect(box.x, box.y, box.w, box.h)
  const rect = (r, fill) => {
    g.save()
    g.translate(tx(r.x), tz(r.z))
    g.rotate((r.rot * Math.PI) / 180)
    g.fillStyle = fill
    g.fillRect((-r.w / 2) * sx, (-r.d / 2) * sz, r.w * sx, r.d * sz)
    g.restore()
  }
  for (const k of ['land', 'hill', 'forest', 'river', 'dirt', 'water']) plan.layers[k].forEach((r) => rect(r, COLORS[k]))
  plan.roads.forEach((r) => rect(r, COLORS.dirt))
  plan.scenes.forEach((r) => rect(r, COLORS.scene))
  for (const k of ['bridge', 'house', 'big']) plan.layers[k].forEach((r) => rect(r, COLORS[k]))
  mapPlaces.filter((p) => p.zone === 'JM' && p.type === 'spot').forEach((p) => {
    g.fillStyle = '#e8792a'
    g.beginPath()
    g.arc(tx(p.position[0]), tz(p.position[2]), 11, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fff'
    g.font = 'bold 14px sans-serif'
    g.fillText(String('①②③④⑤⑥'.indexOf(SCENE_NO[p.id]) + 1), tx(p.position[0]), tz(p.position[2]) + 5)
  })
  g.fillStyle = '#d6336c'
  g.beginPath()
  g.arc(tx(here[0]), tz(here[1]), 10, 0, Math.PI * 2)
  g.fill()
  g.restore()
  g.strokeStyle = '#8a6a4a'
  g.lineWidth = 4
  g.strokeRect(box.x, box.y, box.w, box.h)
  g.fillStyle = '#3d2a1e'
  g.font = 'bold 24px "Malgun Gothic", sans-serif'
  g.fillText('주황 = 명장면   분홍 = 지금 여기', W / 2, H - 46)
  g.fillStyle = '#a0522d'
  g.font = 'bold 28px "Malgun Gothic", sans-serif'
  g.fillText('누르면 크게 보기 · 바로 이동', W / 2, H - 12)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function BoardHud({ id }) {
  const near = useNearBoard((s) => s.near)
  const panelOpen = useGameStore((s) => Boolean(s.openPanel))
  const size = useThree((s) => s.size)
  if (!near || panelOpen) return null
  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 118, boxSizing: 'border-box' }}>
        <button type="button" className="ui-interactive" onClick={() => openJmZoneMap(id)}
          style={{ pointerEvents: 'auto', padding: '8px 16px', borderRadius: 999, border: '2px solid #ffd77a', background: 'rgba(43,29,20,0.88)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          🗺 구역 지도 보기 <span style={{ opacity: 0.7, fontWeight: 400, fontSize: 12 }}>(E 또는 팻말 누르기)</span>
        </button>
      </div>
    </Html>
  )
}

export function JmZoneBoard({ item }) {
  const [w, h] = item.size
  const tex = useMemo(() => drawBoardTexture(getPlan(), item.position), [item.position])
  const boardW = w - 0.2
  const boardH = Math.min(h - 0.5, boardW * (700 / 512))
  const boardY = h - boardH / 2
  const group = useRef()
  const scene = useThree((s) => s.scene)
  const chk = useRef({ next: 0, player: null })
  const me = useMemo(() => new THREE.Vector3(), [])
  const at = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock }) => {
    const c = chk.current
    if (clock.elapsedTime < c.next || !group.current) return
    c.next = clock.elapsedTime + 0.25
    if (!c.player?.parent) c.player = findPlayer(scene)
    if (!c.player) return
    c.player.getWorldPosition(me)
    group.current.getWorldPosition(at)
    const near = Math.hypot(me.x - at.x, me.z - at.z) < NEAR && Math.abs(me.y - at.y) < 3
    if (near !== useNearBoard.getState().near) useNearBoard.getState().set(near)
  })
  useEffect(() => {
    const down = (e) => {
      if (e.code !== 'KeyE' || e.repeat || !useNearBoard.getState().near) return
      const game = useGameStore.getState()
      if (!game.openPanel && !game.nearbyPlaceId) openJmZoneMap(item.id)
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [item.id])
  useEffect(() => () => tex.dispose(), [tex])
  const bw = boardH / (700 / 512)
  return (
    <group ref={group}>
      <group {...signClickProps(item.id)}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[(side * (bw + 0.02)) / 2, (h - boardH) / 2, -0.02]}>
            <boxGeometry args={[0.12, h - boardH + 0.2, 0.12]} />
            <meshStandardMaterial color="#4a3424" />
          </mesh>
        ))}
        <mesh position={[0, boardY, -0.02]}>
          <boxGeometry args={[bw + 0.14, boardH + 0.14, 0.08]} />
          <meshStandardMaterial color="#4a3424" />
        </mesh>
        <mesh position={[0, boardY, 0.025]}>
          <planeGeometry args={[bw, boardH]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
        <mesh position={[0, h + 0.1, -0.02]}>
          <boxGeometry args={[bw + 0.5, 0.12, 0.5]} />
          <meshStandardMaterial color="#33373d" />
        </mesh>
      </group>
      <BoardHud id={item.id} />
      <JmZoneMapLayer signId={item.id} />
    </group>
  )
}

export const JM_ZONEMAP_STYLES = { jmZoneBoard: JmZoneBoard }

// 안내판(3D)에 붙이는 지도 창 층: 이 안내판이 연 창일 때만 그림 (안내판이 여러 개라 한 번만 뜨게)
export function JmZoneMapLayer({ signId }) {
  const mine = useGameStore((s) => s.openPanel?.type === JM_MAP_PANEL && s.openPanel?.placeId === signId)
  if (!mine) return null
  return (
    <Html calculatePosition={() => [0, 0]} zIndexRange={[30, 0]}>
      <JmZoneMapDialog />
    </Html>
  )
}

// 안내판 판자에 걸 이벤트 (누르면 지도, 손가락 커서)
export function signClickProps(signId) {
  return {
    onClick: (e) => { e.stopPropagation(); openJmZoneMap(signId) },
    onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' },
    onPointerOut: () => { document.body.style.cursor = '' },
  }
}

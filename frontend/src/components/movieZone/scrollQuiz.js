import { create } from 'zustand'
import { GWANGHWAMUN, HALLS } from '../../game/Map/styles/hj/gyeongbokLayout.js'
import { GUIDE_STOPS, palaceToWorld } from './palaceGuide.js'
import { palaceQuestions } from './palaceQuestions.js'
import { registerWarpSpot } from './palaceSeating.js'

// [3. 개발 > 프론트엔드] 경복궁 두루마리 퀴즈 (혜진 영화·드라마 구역)
// 중요한 전각 앞에 두루마리(엇갈린 두루마리 + 붉은 매듭 장식)가 떠 있어요.
// 클릭하거나 가까이에서 E → 양피지 두루마리가 펼쳐지며 그 건물 퀴즈가 나와요 (ScrollQuiz.jsx).
// 처음 맞히면 🪙 코인 1개 (매표소에서 전차표·기차표로 바꿔요). 푼 기록은 이 브라우저에 저장해요.

const Q = (question, choices, answer, hint, explanation) => ({ question, choices, answer, hint, explanation })

// 문제: 건물 id → 문제 (경회루·건청궁·수정전·소주방은 기존 현장 퀴즈 문제를 그대로 써요)
const QUESTIONS = {
  gwanghwamun: Q(
    '광화문 앞을 지키는 이 상상의 동물은, 옳고 그름을 가리고 불을 막아 준다고 여겨졌어요. 이름이 무엇일까요?',
    ['기린', '해치(해태)', '봉황'],
    1,
    '서울시의 상징 캐릭터이기도 해요.',
    '해치는 시비선악을 가린다는 상상의 동물이에요. 궁궐을 화재에서 지켜 준다는 이야기도 전해져요.',
  ),
  court: Q(
    '근정전 앞마당에 두 줄로 늘어선 작은 돌 표지(품계석)는 무엇을 알려 줄까요?',
    ['왕이 세운 업적', '관리들이 벼슬 등급에 따라 서는 자리', '궁궐까지의 거리'],
    1,
    '돌마다 "정일품", "종이품"처럼 글자가 새겨져 있어요.',
    '조회 같은 큰 행사 때 문관은 동쪽, 무관은 서쪽에 품계석을 따라 섰어요.',
  ),
  throne: Q(
    '근정전 어좌 뒤 병풍에는 해와 달, 다섯 봉우리가 그려져 있어요. 이 그림의 이름은?',
    ['일월오봉도', '십장생도', '몽유도원도'],
    0,
    '그림 이름에 해(日)·달(月)·다섯(五)·봉우리(峯)가 들어 있어요.',
    '일월오봉도는 왕이 앉는 자리 뒤에 두던 그림으로, 왕의 권위를 나타내요.',
  ),
  sajeongjeon: Q(
    '사정전은 임금이 무엇을 하던 곳일까요?',
    ['신하들과 나랏일을 의논하던 곳', '잠을 자던 곳', '활쏘기를 하던 곳'],
    0,
    '"사정(思政)"은 "깊이 생각하며 정치하라"는 뜻이에요.',
    '사정전은 임금이 평소 일하던 편전이에요. 신하들과 회의하고 공부(경연)도 했어요.',
  ),
  gangnyeongjeon: Q(
    '임금의 침전인 강녕전 지붕에는 다른 전각 지붕에 있는 것이 없어요. 무엇일까요?',
    ['기와', '처마', '용마루'],
    2,
    '지붕 맨 꼭대기를 가로지르는 줄을 살펴보세요.',
    '강녕전과 교태전은 지붕 꼭대기의 용마루가 없는 "무량각" 지붕이에요.',
  ),
  gyotaejeon: Q(
    '왕비의 침전 교태전 뒤뜰 동산은 경회루 연못을 팔 때 나온 흙으로 쌓았어요. 이 동산의 이름은?',
    ['아미산', '인왕산', '남산'],
    0,
    '육각 굴뚝 네 개가 서 있는 꽃동산이에요.',
    '아미산에는 꽃과 십장생 무늬로 꾸민 굴뚝이 있어 왕비의 정원을 아름답게 꾸며 줘요.',
  ),
  hyangwon: Q(
    '연못 가운데 정자 향원정으로 건너가는 다리의 이름은?',
    ['영제교', '취향교', '금천교'],
    1,
    '"향기에 취한다"는 뜻을 담은 이름이에요.',
    '취향교는 향원정으로 건너가는 나무다리예요. 영제교는 흥례문 안쪽 금천에 놓인 돌다리예요.',
  ),
  jagyeongjeon: Q(
    '꽃담과 십장생 굴뚝으로 꾸민 자경전은 누가 살던 곳일까요?',
    ['세자', '대비', '왕'],
    1,
    '왕의 어머니처럼 웃어른을 모시던 곳이에요.',
    '자경전은 흥선대원군 때 대비(신정왕후)를 위해 지은 침전이에요.',
  ),
  donggung: Q(
    '궁궐 동쪽의 동궁(자선당)은 누가 살며 공부하던 곳일까요?',
    ['세자', '상궁', '대비'],
    0,
    '해가 뜨는 동쪽은 앞으로 떠오를 다음 임금을 뜻했어요.',
    '동궁은 왕위를 이을 세자가 머물던 곳이라 세자를 "동궁"이라고 부르기도 했어요.',
  ),
  gyeonghoeru: palaceQuestions.gyeonghoeru,
  sujeongjeon: palaceQuestions.sujeongjeon,
  geoncheonggung: palaceQuestions.geoncheonggung,
  sojubang: palaceQuestions.sojubang,
}

// 두루마리 자리: 전각은 문 바로 앞 기단(월대) 위, 가운데 문 한 칸 옆 (계단·길을 막지 않게)
// 문이 없는 곳(광화문 안·근정전 어좌·경회루·향원정 연못가)은 안내판 정류장 옆 2m
const SIDE = 2
const BODY = 1.4 // 캐릭터 몸통 높이 (안내판 좌표와 같은 기준)
function doorSide(id) {
  const h = HALLS.find((x) => x.id === id)
  if (!h) return null
  const base = h.base ?? 0.45
  const x = h.ax + Math.min((h.w / (h.bays ?? 5)) * 1.1, h.w / 2 - 1)
  const z = h.az - h.d / 2 - (h.woldae ? 0.7 : 0.32) // 기단 끝 0.6m 안쪽 / 월대가 있으면 월대 위
  const pos = palaceToWorld(x, z, base + BODY)
  return pos && Object.assign(pos, { lift: base })
}
// 근정전: 윗단 월대(높이 0.935) 위, 정면 창호(구역 기준 z 9.72) 바로 앞 · 가운데 계단 오른쪽
const GEUNJEONG_DOOR = palaceToWorld(3.2, 9.0 - 14, 0.935 + BODY)
if (GEUNJEONG_DOOR) GEUNJEONG_DOOR.lift = 0.935
const DOOR_SPOTS = { court: GEUNJEONG_DOOR }
for (const id of ['sajeongjeon', 'gangnyeongjeon', 'gyotaejeon', 'sujeongjeon', 'donggung', 'jagyeongjeon', 'geoncheonggung', 'sojubang']) DOOR_SPOTS[id] = doorSide(id)
const stopById = new Map(GUIDE_STOPS.map((s) => [s.id, s]))
const place = (id) => {
  const s = stopById.get(id)
  if (!s?.pos) return null
  const door = DOOR_SPOTS[id]
  return { name: id === 'court' ? '근정전' : s.name, pos: door ?? [s.pos[0] + SIDE, s.pos[1], s.pos[2]], lift: door?.lift ?? 0 }
}
const gate = palaceToWorld(4, GWANGHWAMUN.az + 4.5)

export const SCROLLS = [
  gate && { id: 'gwanghwamun', name: '광화문', pos: gate },
  ...['court', 'throne', 'sajeongjeon', 'gangnyeongjeon', 'gyotaejeon', 'gyeonghoeru', 'hyangwon', 'sujeongjeon', 'donggung', 'jagyeongjeon', 'geoncheonggung', 'sojubang']
    .map((id) => (place(id) ? { id, ...place(id) } : null)),
]
  .filter(Boolean)
  .map((s) => ({ ...s, quiz: QUESTIONS[s.id] }))
  .filter((s) => s.quiz)

const KEY = 'hj.scrollQuiz.v1'
function readSolved() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

// openId: 펼친 두루마리 · solved: 맞힌 건물 id 목록
export const useScrollQuiz = create((set, get) => ({
  openId: null,
  solved: readSolved(),
  open: (openId) => set({ openId }),
  close: () => set({ openId: null }),
  markSolved: (id) => {
    if (get().solved.includes(id)) return false
    const solved = [...get().solved, id]
    set({ solved })
    try {
      localStorage.setItem(KEY, JSON.stringify(solved))
    } catch {
      // 저장이 막힌 브라우저(사생활 모드)에서는 이번 접속 동안만 기억해요
    }
    return true
  },
}))

// 가까이에서 E로도 펼쳐요
for (const s of SCROLLS) {
  registerWarpSpot({
    id: 'scroll_' + s.id,
    // 기단 위·아래(마당) 어디서든 E가 되게, 높이는 기단의 반쯤 (palaceSeating은 높이 차 0.9m까지 봐요)
    position: [s.pos[0], s.pos[1] - s.lift / 2, s.pos[2]],
    radius: s.lift > 0.7 ? 2.4 : 1.9,
    dy: 0.9 + s.lift, // 마당에서도 기단 위에서도
    get prompt() {
      return `📜 ${s.name} 두루마리 퀴즈${useScrollQuiz.getState().solved.includes(s.id) ? ' (풀었어요)' : ''}`
    },
    action: () => useScrollQuiz.getState().open(s.id),
  })
}

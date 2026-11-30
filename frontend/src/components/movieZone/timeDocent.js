import { SPECIAL_LOCATIONS, getSpecialLocation } from './specialLocations.js'
import rawData from '../../data/specialLocations.json' with { type: 'json' }

// [3. 개발 > 프론트엔드 · API 연동] AI 시간 해설사 답변 (혜진 영화·드라마 구역)
// askTimeDocent({ question, history, spotId, era, lang })
//  · VITE_DOCENT_API_URL 이 있으면 그 주소로 POST { question, history, spotId, era, lang } → { answer, mapUrl? }
//  · 없거나 실패하면 specialLocations.json 공식 기록(해설 guides · 출입 제한 restriction_fact · 실제 장소 real_location ·
//    역사 단서 clues(grounding_facts) · 해설 문답 docent_qa)에서 찾아 근거 있는 2~3문장으로 답해요.
//  · 기록에 없는 질문은 추측하지 않고 정해진 안내 문장으로 답해요.
// 화면 문구에는 기술 용어를 쓰지 않아요.

const API_URL = (import.meta.env?.VITE_DOCENT_API_URL || '').replace(/\/$/, '')
const TIMEOUT_MS = 12000

export const DOCENT_LANGS = [
  { id: 'easy', label: '👧 쉬운 설명', speech: 'ko-KR' },
  { id: 'en', label: '🇺🇸 English', speech: 'en-US' },
  { id: 'zh', label: '🇨🇳 中文', speech: 'zh-CN' },
  { id: 'ja', label: '🇯🇵 日本語', speech: 'ja-JP' },
]

// 구역별 해설사 (헤더 프로필)
export const DOCENT_PERSONAS = {
  palace: { icon: '👑', name: { easy: '궁궐 해설사', en: 'Palace Docent', zh: '宫殿讲解员', ja: '宮殿ガイド' } },
  gyeongseong: { icon: '🎩', name: { easy: '경성 안내원', en: 'Gyeongseong Guide', zh: '京城向导', ja: '京城案内人' } },
  default: { icon: '🧭', name: { easy: '시간 해설사', en: 'Time Docent', zh: '时光讲解员', ja: 'タイムガイド' } },
}
export const personaFor = (areaId) => DOCENT_PERSONAS[areaId] ?? DOCENT_PERSONAS.default

// 화면 문구 (언어별)
export const DOCENT_TEXT = {
  easy: {
    greeting: (p) => `안녕하세요! 저는 ${p.name.easy}예요. 지금 보고 있는 건물이나 역사 이야기를 편하게 물어보세요.`,
    chips: ['여기는 어떤 곳이에요?', '왜 실제로는 못 들어가나요?', '실제로 가볼 수 있는 곳 알려줘!'],
    placeholder: '궁금한 점을 채팅으로 물어보세요...',
    send: '전송', clear: '🗑️ 대화 비우기', listen: '🔊 듣기', map: '🗺️ 카카오맵 보기', online: '대화 가능',
    searching: '기록을 찾아보는 중...',
    source: '📚 국가유산청 · 한국관광공사 공식 자료',
    fallback: '이 내용은 공식 기록에 아직 없어요. 지금 보고 계신 건물이나 역사 이야기를 물어봐 주세요!',
    open: '💬 AI 해설사와 대화하기', close: '접기',
    enterArea: { palace: '👑 경복궁에 들어오셨어요! 평소 들어갈 수 없는 특별 장소 4곳을 이 안에서 만나 볼 수 있어요.', gyeongseong: '🎩 1930 경성거리에 오셨어요! 지금은 사라졌거나 출입이 제한된 장소 4곳을 둘러볼 수 있어요.' },
    nearSpot: (s) => `🧭 ${s.short ?? s.title} 근처예요. "여기는 어떤 곳이에요?"를 눌러 보세요.`,
    areaAbout: { palace: (list) => `경복궁에는 실제로는 들어가기 어려운 특별 장소 4곳이 있어요: ${list}. 가까이 가시면 그곳 이야기를 자세히 들려 드릴게요.`, gyeongseong: (list) => `경성거리에는 지금은 사라졌거나 출입이 제한된 장소 4곳이 있어요: ${list}. 가까이 가시면 그곳 이야기를 자세히 들려 드릴게요.` },
    pickSpot: '어느 건물 이야기인지 알려 주시거나, 건물 가까이 가서 다시 물어봐 주세요!',
  },
  en: {
    greeting: (p) => `Hello! I'm your ${p.name.en}. Ask me anything about the building in front of you or its history.`,
    chips: ['What is this place?', "Why can't I go in for real?", 'Where can I really visit?'],
    placeholder: 'Ask your question here...',
    send: 'Send', clear: '🗑️ Clear chat', listen: '🔊 Listen', map: '🗺️ Open Kakao Map', online: 'Online',
    searching: 'Looking through the records...',
    source: '📚 Korea Heritage Service · Korea Tourism Organization',
    fallback: "This isn't in the official records yet. Please ask about the building you're looking at or its history!",
    open: '💬 Chat with the AI Docent', close: 'Hide',
    enterArea: { palace: '👑 Welcome to Gyeongbokgung! You can explore 4 special places that are normally closed to visitors.', gyeongseong: '🎩 Welcome to 1930s Gyeongseong! Explore 4 places that are now gone or restricted.' },
    nearSpot: (s) => `🧭 You're near ${s.titleEn ?? s.short ?? s.title}. Try "What is this place?"`,
    areaAbout: { palace: (list) => `Gyeongbokgung has 4 special places that are hard to enter in real life: ${list}. Walk closer and I'll tell you more.`, gyeongseong: (list) => `Gyeongseong has 4 places that are now gone or restricted: ${list}. Walk closer and I'll tell you more.` },
    pickSpot: 'Tell me which building you mean, or walk closer to it and ask again!',
  },
  zh: {
    greeting: (p) => `您好！我是${p.name.zh}。欢迎询问眼前的建筑或相关历史。`,
    chips: ['这里是什么地方？', '为什么现实中不能进去？', '告诉我可以实际参观的地方！'],
    placeholder: '请在这里输入您的问题...',
    send: '发送', clear: '🗑️ 清空对话', listen: '🔊 朗读', map: '🗺️ 查看 Kakao 地图', online: '在线',
    searching: '正在查找记录...',
    source: '📚 韩国国家遗产厅 · 韩国观光公社 官方资料',
    fallback: '官方记录中还没有这部分内容。请询问您正在看的建筑或相关历史！',
    open: '💬 与AI讲解员聊天', close: '收起',
    enterArea: { palace: '👑 欢迎来到景福宫！这里可以参观4处平时不对外开放的特别场所。', gyeongseong: '🎩 欢迎来到1930年代的京城！可以参观4处如今已消失或限制进入的场所。' },
    nearSpot: (s) => `🧭 您在${s.short ?? s.title}附近。试着点“这里是什么地方？”`,
    areaAbout: { palace: (list) => `景福宫有4处现实中难以进入的特别场所：${list}。走近后我会为您详细介绍。`, gyeongseong: (list) => `京城有4处如今已消失或限制进入的场所：${list}。走近后我会为您详细介绍。` },
    pickSpot: '请告诉我是哪座建筑，或走近后再问一次！',
  },
  ja: {
    greeting: (p) => `こんにちは！${p.name.ja}です。目の前の建物や歴史について気軽に聞いてください。`,
    chips: ['ここはどんな場所ですか？', 'なぜ実際には入れないのですか？', '実際に行ける場所を教えて！'],
    placeholder: '質問をここに入力してください...',
    send: '送信', clear: '🗑️ 会話を消す', listen: '🔊 聞く', map: '🗺️ カカオマップを見る', online: 'オンライン',
    searching: '記録を探しています...',
    source: '📚 韓国国家遺産庁・韓国観光公社 公式資料',
    fallback: 'この内容はまだ公式記録にありません。今見ている建物や歴史について聞いてください！',
    open: '💬 AIガイドと話す', close: '閉じる',
    enterArea: { palace: '👑 景福宮へようこそ！普段は入れない特別な場所4か所を見て回れます。', gyeongseong: '🎩 1930年代の京城へようこそ！今はなくなったり立ち入りが制限された場所4か所を見て回れます。' },
    nearSpot: (s) => `🧭 ${s.short ?? s.title}の近くです。「ここはどんな場所ですか？」を押してみてください。`,
    areaAbout: { palace: (list) => `景福宮には実際には入りにくい特別な場所が4か所あります：${list}。近づくと詳しくご案内します。`, gyeongseong: (list) => `京城には今はなくなったり立ち入りが制限された場所が4か所あります：${list}。近づくと詳しくご案内します。` },
    pickSpot: 'どの建物のことか教えていただくか、近づいてからもう一度聞いてください！',
  },
}

// 질문 종류 알아보기 (언어별 단서 낱말)
const INTENTS = {
  about: { easy: ['어떤 곳', '어떤곳', '뭐야', '뭐예요', '무엇', '무슨 곳', '소개', '설명해', '여기는', '여긴'], en: ['what is', 'what\'s this', 'about', 'tell me', 'where am'], zh: ['什么地方', '这是', '介绍', '这里是'], ja: ['どんな', '何ですか', '紹介', 'ここは'] },
  why: { easy: ['왜', '못 들어', '못들어', '출입', '제한', '통제', '금지', '막혀', '못 가'], en: ['why', 'can\'t', 'cannot', 'closed', 'restricted', 'not allowed', 'go in', 'enter'], zh: ['为什么', '不能', '禁止', '限制', '进去'], ja: ['なぜ', 'どうして', '入れない', '禁止', '制限'] },
  visit: { easy: ['가볼', '가 볼', '실제로 가', '방문', '어디서', '어디 가', '촬영지', '위치', '지도', '가는 곳'], en: ['visit', 'where can', 'real place', 'really visit', 'go to', 'location', 'map', 'filming'], zh: ['参观', '去哪', '哪里', '实际', '地图'], ja: ['行ける', '行き', '訪', 'どこ', '本物', '地図'] },
}
function detectIntent(q, lang) {
  const text = q.toLowerCase()
  // 왜 → 가볼 → 어떤 곳 순서 ("왜 못 들어가요? 여기는..." 처럼 섞여도 앞의 것이 우선)
  for (const key of ['why', 'visit', 'about']) {
    const words = [...INTENTS[key][lang], ...(lang === 'easy' ? [] : INTENTS[key].easy)]
    if (words.some((w) => text.includes(w.toLowerCase()))) return key
  }
  return null
}

// 건물 이름으로 장소 찾기 (한국어 짧은 이름·제목 + 영어·중국어·일본어 이름)
const NAME_HINTS = {
  geunjeongjeon_throne: ['근정전', '어좌', 'geunjeongjeon', 'throne', '勤政殿', '御座', '玉座'],
  gyeonghoeru_2f: ['경회루', 'gyeonghoeru', 'pavilion', '庆会楼', '慶会楼'],
  geoncheonggung_inner: ['건청궁', '곤녕합', 'geoncheonggung', '乾清宫', '乾清宮'],
  gwanghwamun_axis: ['광화문', '월대', '육조', 'gwanghwamun', 'woldae', '光化门', '光化門', '月台'],
  former_governor_hall: ['총독부', '중앙청', 'government-general', 'government general', '总督府', '総督府'],
  gyeongseong_station_vip: ['경성역', '서울역', '귀빈실', 'station', '京城站', '京城駅', 'ソウル駅', '首尔站'],
  gyeongseong_press_salon: ['다방', '신문사', '인쇄실', 'coffee', 'newspaper', 'press', '茶房', '报社', '喫茶', '新聞社'],
  seodaemun_prison_wall: ['서대문', '형무소', '격벽', 'seodaemun', 'prison', '西大门', '西大門', '刑务所', '刑務所'],
}
function spotFromText(q) {
  const text = q.toLowerCase()
  for (const [id, words] of Object.entries(NAME_HINTS)) if (words.some((w) => text.includes(w.toLowerCase()))) return id
  return null
}

const AREA_ERA = { palace: 'joseon', gyeongseong: 'colonial' }
const spotsOfEra = (era) => SPECIAL_LOCATIONS.filter((s) => s.era === era)

// 한국어 자유 질문: 공식 기록 문장에서 질문 낱말이 가장 많이 겹치는 문장 2~3개
const PARTICLES = /(은|는|이|가|을|를|에|에서|의|도|로|으로|와|과|랑|이랑|요|예요|이에요|인가요|나요|까요|했나요|했어요|있나요|있어요|해요|해줘|알려줘|궁금해|궁금해요)$/
function tokens(q) {
  return (q.match(/[가-힣A-Za-z0-9]{2,}/g) ?? [])
    .map((w) => w.replace(PARTICLES, ''))
    .filter((w) => w.length >= 2 && !['여기', '거기', '이곳', '그곳', '어떻게', '무엇', '언제', '누가', '정말', '혹시'].includes(w))
}
const sentences = (text) => (text ?? '').split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean)
function recordSentences(spot) {
  const raw = getRawSpot(spot.id)
  return [
    ...(raw?.grounding_facts ?? []), // 역사 단서
    ...sentences(spot.restrictionFact),
    ...sentences(spot.filmingBehind),
    ...sentences(spot.personaGuides?.history_explorer),
    ...Object.values(raw?.docent_qa?.easy ?? {}).flatMap(sentences),
  ]
}
function searchKorean(question, preferId) {
  const words = tokens(question)
  if (!words.length) return null
  let best = null
  for (const spot of SPECIAL_LOCATIONS) {
    for (const s of recordSentences(spot)) {
      const hits = words.filter((w) => s.includes(w))
      if (!hits.length) continue
      const score = hits.reduce((n, w) => n + Math.min(4, w.length), 0) + (spot.id === preferId ? 2 : 0)
      if (!best || score > best.score) best = { score, spot, sentence: s, hits: hits.length }
    }
  }
  // 낱말 하나만 살짝 겹친 건 근거로 보지 않아요 (추측 방지)
  if (!best || (best.hits < 2 && best.score < 6)) return null
  // 같은 장소에서 함께 겹치는 문장 하나 더 (2~3문장)
  const extra = recordSentences(best.spot).find((s) => s !== best.sentence && words.some((w) => s.includes(w)))
  return { spot: best.spot, text: [best.sentence, extra].filter(Boolean).slice(0, 2).join(' ') }
}

// 다른 언어 자유 질문: 그 언어 해설 문답에서 낱말이 겹치는 답
function searchOther(question, lang, preferId) {
  const words = (question.toLowerCase().match(/[a-z]{4,}/g) ?? []).concat(lang === 'en' ? [] : [...question].filter((ch) => /[一-鿿぀-ヿ]/.test(ch)).join('').match(/.{2}/g) ?? [])
  if (!words.length) return null
  let best = null
  for (const spot of SPECIAL_LOCATIONS) {
    const qa = getRawSpot(spot.id)?.docent_qa?.[lang] ?? {}
    for (const [key, text] of Object.entries(qa)) {
      const t = text.toLowerCase()
      const hits = words.filter((w) => t.includes(w)).length
      const score = hits + (spot.id === preferId ? 1 : 0)
      if (hits >= 2 && (!best || score > best.score)) best = { score, spot, key, text }
    }
  }
  return best && { spot: best.spot, text: best.text, key: best.key }
}

const rawById = new Map(rawData.spots.map((s) => [s.id, s]))
const getRawSpot = (id) => rawById.get(id)

/** 공식 기록만으로 답하기 → { text, mapUrl?, spotId? } */
export function answerFromRecords({ question, spotId, era, lang = 'easy', areaId = null }) {
  const L = DOCENT_TEXT[lang] ?? DOCENT_TEXT.easy
  const intent = detectIntent(question, lang)
  const named = spotFromText(question)
  const spot = getSpecialLocation(named ?? spotId) ?? null
  if (intent) {
    if (spot) {
      const text = getRawSpot(spot.id)?.docent_qa?.[lang]?.[intent]
      if (text) return { text, mapUrl: intent === 'visit' ? spot.kakaoMapUrl : undefined, spotId: spot.id }
    }
    // 건물 앞이 아니면: 구역 소개 / 건물을 골라 달라고
    const areaEra = era ?? AREA_ERA[areaId]
    if (intent === 'about' && areaEra) {
      const list = spotsOfEra(areaEra).map((s) => s.short ?? s.title).join(', ')
      const fn = L.areaAbout[areaEra === 'joseon' ? 'palace' : 'gyeongseong']
      return { text: fn(list) }
    }
    return { text: L.pickSpot }
  }
  if (lang === 'easy') {
    const found = searchKorean(question, spot?.id ?? spotId)
    if (found) return { text: found.text, spotId: found.spot.id }
  } else {
    const found = searchOther(question, lang, spot?.id ?? spotId)
    if (found) return { text: found.text, spotId: found.spot.id, mapUrl: found.key === 'visit' ? found.spot.kakaoMapUrl : undefined }
  }
  return { text: L.fallback, fallback: true }
}

/** 해설사에게 묻기: 서버가 있으면 서버, 없거나 실패하면 공식 기록 */
export async function askTimeDocent({ question, history = [], spotId = null, era = null, lang = 'easy', areaId = null }) {
  if (API_URL) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, history: history.slice(-8), spotId, era, lang }),
        signal: controller.signal,
      })
      if (res.ok) {
        const data = await res.json()
        const text = typeof data?.answer === 'string' ? data.answer.trim() : ''
        if (text) return { text, mapUrl: data.mapUrl ?? data.kakaoMapUrl ?? undefined, spotId }
      }
    } catch {
      // 서버가 쉬는 중이면 공식 기록으로 답해요
    } finally {
      clearTimeout(timer)
    }
  }
  return answerFromRecords({ question, spotId, era, lang, areaId })
}

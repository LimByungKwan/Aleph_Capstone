import { useCallback, useEffect, useRef, useState } from 'react'
import { useCurrentHjArea } from './hjAreas.js'
import { useSpecialAccess } from './specialAccessStore.js'
import { getSpecialLocation } from './specialLocations.js'
import { DOCENT_LANGS, DOCENT_TEXT, askTimeDocent, personaFor } from './timeDocent.js'
import { useDocentTour } from './docentTour.js'

// [3. 개발 > 프론트엔드] AI 시간 해설사 — 메신저처럼 대화하기 (혜진 영화·드라마 구역 · 경복궁 / 경성거리)
// - 오른쪽 아래 [💬 AI 해설사와 대화하기] 버튼 → 아이보리 카드 채팅창
// - 헤더: 구역별 해설사(👑 궁궐 해설사 / 🎩 경성 안내원 / 🧭 시간 해설사) + 대화 가능 표시
// - 탭 4개(쉬운 설명 · English · 中文 · 日本語)로 인사말·추천 질문·답 언어가 바뀌어요
// - 해설사 말풍선(왼쪽): [🔊 듣기] · 출처 표시 · [🗺️ 카카오맵 보기] / 내 말풍선(오른쪽)
// - 구역에 들어오거나 특별 장소 8곳 가까이 가면 자동 안내 말풍선
// - 답은 askTimeDocent (서버가 있으면 서버, 없으면 공식 기록에서만 찾아요)
const SHOWN_AREAS = new Set(['palace', 'gyeongseong'])
let nextId = 1
const uid = () => nextId++

// 읽어 줄 때 이모지는 빼요
const speakable = (text) => text.replace(/[\p{Extended_Pictographic}️]/gu, '').trim()

function greetingMsg(lang, areaId) {
  const L = DOCENT_TEXT[lang] ?? DOCENT_TEXT.easy
  return { id: uid(), role: 'ai', text: L.greeting(personaFor(areaId)), lang, greeting: true }
}

export default function TimeDocentChat({ enabled = true }) {
  const areaId = useCurrentHjArea((s) => s.id)
  const nearby = useSpecialAccess((s) => s.nearby)
  const era = useSpecialAccess((s) => s.era)
  // [11/30] 채팅창은 해설사 등장 해설의 [💬 더 물어보기]로만 열려요 (평소 떠 있는 버튼은 없어요)
  const open = useDocentTour((s) => s.chatOpen)
  const setOpen = (on) => (on ? useDocentTour.setState({ chatOpen: true }) : useDocentTour.getState().closeChat())
  // [11/30] 언어는 해설사 등장 해설과 같이 써요 (한쪽에서 바꾸면 둘 다 바뀌어요)
  const lang = useDocentTour((s) => s.lang)
  const setLang = (id) => useDocentTour.getState().setLang(id)
  const [messages, setMessages] = useState(() => [greetingMsg(useDocentTour.getState().lang, null)])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const alive = useRef(true)
  const epoch = useRef(0) // [대화 비우기]를 누르면 늘어요
  const shown = enabled && (SHOWN_AREAS.has(areaId) || open)
  const L = DOCENT_TEXT[lang] ?? DOCENT_TEXT.easy
  const persona = personaFor(areaId)

  useEffect(() => {
    alive.current = true // (개발 모드에선 한 번 껐다 켜져요 — 다시 켜 줘야 답이 화면에 와요)
    return () => {
      alive.current = false
      globalThis.speechSynthesis?.cancel()
    }
  }, [])

  // 새 말풍선이 오면 맨 아래로
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, open])

  const push = useCallback((msg) => {
    setMessages((list) => [...list, { id: uid(), ...msg }].slice(-60))
  }, [])

  // 구역에 들어오면 안내 말풍선 (닫혀 있으면 버튼에 새 소식 점)
  useEffect(() => {
    if (!SHOWN_AREAS.has(areaId)) return
    const text = (DOCENT_TEXT[lang] ?? DOCENT_TEXT.easy).enterArea?.[areaId]
    if (!text) return
    // 아직 대화 전이면 인사말도 이 구역 해설사로 바꿔요
    setMessages((list) => (list.length === 1 && list[0].greeting ? [greetingMsg(lang, areaId)] : list))
    push({ role: 'notice', text })
    // 언어를 바꿀 때는 다시 알리지 않아요 (구역이 바뀔 때만)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaId, push])

  // 특별 장소(8곳) 가까이 가면 안내 말풍선
  useEffect(() => {
    const spot = nearby && getSpecialLocation(nearby)
    if (!spot) return
    push({ role: 'notice', text: (DOCENT_TEXT[lang] ?? DOCENT_TEXT.easy).nearSpot(spot) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearby, push])

  useEffect(() => {
    if (open) {
      // 해설을 듣다가 [더 물어보기]로 열면, 그 장소 이야기를 이어서 물어보게 알려 줘요
      const stop = useDocentTour.getState().active?.stop
      if (stop) push({ role: 'notice', text: `🧭 ${stop.name} 이야기를 더 물어보세요. 아래 질문을 누르거나 직접 써 주세요.` })
      inputRef.current?.focus()
    }
  }, [open, push])

  // Esc로 접기
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, push])

  const switchLang = (id) => {
    if (id === lang) return
    globalThis.speechSynthesis?.cancel()
    setLang(id)
    push(greetingMsg(id, areaId))
  }

  const clear = () => {
    globalThis.speechSynthesis?.cancel()
    epoch.current += 1 // 기다리던 답은 버려요
    setBusy(false)
    setMessages([greetingMsg(lang, areaId)])
  }

  const send = async (raw) => {
    const question = raw.trim()
    if (!question || busy) return
    setDraft('')
    const history = messages
      .filter((m) => (m.role === 'ai' || m.role === 'user') && !m.greeting)
      .map((m) => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text }))
    push({ role: 'user', text: question })
    const pendingId = uid()
    setMessages((list) => [...list, { id: pendingId, role: 'pending', text: L.searching }])
    setBusy(true)
    const myEpoch = epoch.current
    let answer
    try {
      answer = await askTimeDocent({ question, history, spotId: nearby ?? null, era: era ?? null, lang, areaId })
    } catch {
      answer = { text: L.fallback, fallback: true }
    }
    if (!alive.current || myEpoch !== epoch.current) return
    setMessages((list) => [
      ...list.filter((m) => m.id !== pendingId),
      { id: uid(), role: 'ai', text: answer?.text || L.fallback, mapUrl: answer?.mapUrl, lang, sourced: !answer?.fallback },
    ])
    setBusy(false)
  }

  const listen = (msg) => {
    const synth = globalThis.speechSynthesis
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return
    synth.cancel()
    const u = new SpeechSynthesisUtterance(speakable(msg.text))
    u.lang = DOCENT_LANGS.find((l) => l.id === (msg.lang ?? lang))?.speech ?? 'ko-KR'
    u.rate = 1
    synth.speak(u)
  }

  if (!shown) return null

  // 게임 키(WASD·E·V)가 입력창 타이핑에 반응하지 않게
  const stopKeys = (event) => {
    event.stopPropagation()
    if (event.type === 'keydown' && event.key === 'Escape') setOpen(false)
  }

  if (!open) return null

  return (
    <section className="hj-docent ui-interactive" aria-label={persona.name[lang] ?? persona.name.easy} onKeyDown={stopKeys} onKeyUp={stopKeys}>
      <header className="hj-docent__head">
        <span className="hj-docent__avatar" aria-hidden="true">{persona.icon}</span>
        <div className="hj-docent__who">
          <strong>{persona.name[lang] ?? persona.name.easy}</strong>
          <span className="hj-docent__status"><i aria-hidden="true" />{L.online}</span>
        </div>
        <button type="button" className="hj-docent__clear" onClick={clear}>{L.clear}</button>
        <button type="button" className="hj-docent__close" onClick={() => setOpen(false)} aria-label={L.close} title={L.close}>✕</button>
      </header>
      <div className="hj-docent__tabs" role="tablist">
        {DOCENT_LANGS.map((l) => (
          <button key={l.id} type="button" role="tab" aria-selected={lang === l.id} className={lang === l.id ? 'is-on' : ''} onClick={() => switchLang(l.id)}>
            {l.label}
          </button>
        ))}
      </div>
      <div className="hj-docent__list" ref={listRef} aria-live="polite">
        {messages.map((m) => {
          if (m.role === 'notice') return <p key={m.id} className="hj-docent__notice">{m.text}</p>
          if (m.role === 'user') return <div key={m.id} className="hj-docent__msg is-user"><p>{m.text}</p></div>
          if (m.role === 'pending') {
            return (
              <div key={m.id} className="hj-docent__msg is-ai is-pending">
                <p><span className="hj-docent__dots" aria-hidden="true"><i /><i /><i /></span>{m.text}</p>
              </div>
            )
          }
          const ML = DOCENT_TEXT[m.lang] ?? L
          return (
            <div key={m.id} className="hj-docent__msg is-ai">
              <span className="hj-docent__msg-avatar" aria-hidden="true">{persona.icon}</span>
              <div>
                <p>{m.text}</p>
                {m.sourced && <small className="hj-docent__source">{ML.source}</small>}
                <div className="hj-docent__actions">
                  <button type="button" onClick={() => listen(m)}>{ML.listen}</button>
                  {m.mapUrl && (
                    <a href={m.mapUrl} target="_blank" rel="noopener noreferrer">{ML.map}</a>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="hj-docent__chips">
        {L.chips.map((c) => (
          <button key={c} type="button" disabled={busy} onClick={() => send(c)}>{c}</button>
        ))}
      </div>
      <form
        className="hj-docent__input"
        onSubmit={(event) => {
          event.preventDefault()
          send(draft)
        }}
      >
        <input
          ref={inputRef}
          value={draft}
          maxLength={300}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={L.placeholder}
          aria-label={L.placeholder}
        />
        <button type="submit" disabled={busy || !draft.trim()}>{L.send}</button>
      </form>
    </section>
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { USE_SERVER, openLogin, useSessionStore } from '../../api/session.js'
import { CHAT_LOGIN, sendChat, useRealtimeStore } from './realtimeStore.js'
import { useGameStore } from '../../store/gameStore.js'

// [지민] 말풍선 채팅 입력창 (맵 어디서나) — 화면 아래 가운데
// - Enter: 입력창 열기 / 다시 Enter: 보내기 / Esc: 닫기
// - 보낸 글은 서버가 모두에게 돌려주고, 머리 위 말풍선(ChatBubble)과 왼쪽 아래 최근 글 목록에 뜸
// - 입력 중 키(WASD·Space 등)는 캐릭터 조작으로 넘어가지 않게 막음
// - 손님(비로그인)은 글을 읽기만 하고, 채팅 버튼·Enter는 로그인 창을 띄움 (서버도 손님 채팅을 버림)
const MAX = 80
const LOG_SHOW_MS = 12_000 // 최근 글 목록은 12초 지나면 흐려져 사라짐

export default function ChatBox() {
  const status = useRealtimeStore((s) => s.status)
  const maxPeers = useRealtimeStore((s) => s.maxPeers)
  const chats = useRealtimeStore((s) => s.chats)
  const loggedIn = useSessionStore((s) => Boolean(s.session))
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [, setNow] = useState(0)
  const [narrowBox, setNarrowBox] = useState(null)
  const input = useRef(null)
  const bar = useRef(null)

  // Enter로 열기 (다른 입력칸에 쓰는 중이면 무시)
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Enter' || open || event.repeat) return
      if (useGameStore.getState().inputLocked) return // 다른 패널·미니게임이 열려 있으면 그쪽 Enter
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (useSessionStore.getState().loginPrompt) return // 로그인 창의 Enter
      event.preventDefault()
      if (!useSessionStore.getState().session) return openLogin(CHAT_LOGIN)
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // 채팅 중에 로그아웃하면 입력창을 닫음
  useEffect(() => {
    if (!loggedIn) setOpen(false)
  }, [loggedIn])

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  // 좁은 창(창 반쪽 등)에서 연 입력창은 아래 가운데에 두면 왼쪽 이름 배지·오른쪽 미니맵(공용 HUD, 더 위층)에 가려짐
  // → 이름 배지 바로 위, 미니맵 왼쪽 끝까지만 쓰도록 자리를 재서 옮김 (넓은 창은 그대로 아래 가운데)
  useLayoutEffect(() => {
    if (!open) return setNarrowBox(null)
    const measure = () => setNarrowBox(measureNarrowBox(bar.current))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [open])

  // 오래된 글을 목록에서 빼려고 2초마다 다시 그림
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000)
    return () => clearInterval(timer)
  }, [])

  if (!USE_SERVER) return null
  const online = status === 'online'
  const recent = chats.filter((c) => Date.now() - c.at < LOG_SHOW_MS).slice(-5)

  const submit = () => {
    if (text.trim()) sendChat(text)
    setText('')
    setOpen(false)
    input.current?.blur()
  }

  return (
    <>
      {recent.length > 0 && (
        <div style={narrowBox ? { ...styles.log, bottom: Math.max(100, narrowBox.bottom + 48) } : styles.log} aria-live="polite">
          {recent.map((c) => (
            <div key={c.key} style={styles.line}>
              <b>{c.name}</b> {c.text}
            </div>
          ))}
        </div>
      )}
      <div
        ref={bar}
        style={narrowBox ? { ...styles.bar, left: narrowBox.left, bottom: narrowBox.bottom, width: narrowBox.width, transform: 'none' } : styles.bar}
      >
        {status === 'full' ? (
          // 정원이 차서 멀티 접속을 못 함 → 혼자 둘러보기로 계속 (30초마다 자동으로 다시 시도)
          <div style={styles.full} role="status">
            지금 접속자가 많아요{maxPeers ? ` (정원 ${maxPeers}명)` : ''} · 혼자 둘러보는 중이고, 자리가 나면 자동으로 들어가요
          </div>
        ) : open ? (
          <form
            style={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <input
              ref={input}
              value={text}
              maxLength={MAX}
              placeholder={online ? '말풍선으로 보낼 말 (Enter 보내기 · Esc 닫기)' : '서버에 연결 중이에요…'}
              disabled={!online}
              onChange={(event) => setText(event.target.value)}
              // 입력 중 키가 캐릭터 조작(창 전체 키 입력)으로 넘어가지 않게
              onKeyDown={(event) => {
                event.stopPropagation()
                // 한글 조합 중 Enter는 글자 확정용 → 보내지 않음 (맥·사파리에서 두 번 보내지던 문제 방지)
                if (event.key === 'Enter') {
                  event.preventDefault()
                  if (!event.nativeEvent.isComposing && event.keyCode !== 229) submit()
                  return
                }
                if (event.key === 'Escape') {
                  setText('')
                  setOpen(false)
                  event.currentTarget.blur()
                }
              }}
              onKeyUp={(event) => event.stopPropagation()}
              onBlur={() => !text.trim() && setOpen(false)}
              style={styles.input}
              aria-label="채팅 입력"
            />
            <button type="submit" style={styles.send} disabled={!online || !text.trim()}>
              보내기
            </button>
          </form>
        ) : (
          <button
            type="button"
            style={styles.open}
            onClick={(event) => {
              event.currentTarget.blur()
              if (!loggedIn) return openLogin(CHAT_LOGIN)
              setOpen(true)
            }}
            title={loggedIn ? '채팅 (Enter)' : '채팅은 로그인한 순례객만 쓸 수 있어요'}
            aria-label={loggedIn ? '채팅 열기' : '로그인하고 채팅하기'}
          >
            {loggedIn ? (
              <>
                💬 채팅 <span style={styles.key}>Enter</span>
              </>
            ) : (
              '💬 로그인하고 채팅하기'
            )}
          </button>
        )}
      </div>
    </>
  )
}

// 좁은 창일 때 입력창 자리: 이름 배지(.auth-account) 바로 위, 미니맵(.mm / 접었을 땐 .mm-toggle) 왼쪽까지
// 좌표는 입력창이 붙는 상자(offsetParent) 기준. 넓은 창이면 null → 원래 아래 가운데
const NARROW_MAX = 900
function measureNarrowBox(el) {
  const host = el?.offsetParent?.getBoundingClientRect()
  if (!host || host.width > NARROW_MAX) return null
  const badge = document.querySelector('.auth-account')?.getBoundingClientRect()
  const mm = (document.querySelector('.mm') ?? document.querySelector('.mm-toggle'))?.getBoundingClientRect()
  const left = 12
  const bottom = badge?.height ? Math.round(host.bottom - badge.top + 8) : 60
  const right = mm?.width ? mm.left - host.left - 10 : host.width - 12
  return { left, bottom, width: Math.round(Math.max(220, Math.min(420, right - left))) }
}

const styles = {
  // z-index: 3D 이름표·말풍선(drei Html, 최대 16777271)보다 위, 공용 HUD·모달(.ui-root 16777280)보다 아래
  bar: { position: 'absolute', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: 16777275, width: 'min(420px, calc(100vw - 32px))', display: 'flex', justifyContent: 'center', pointerEvents: 'none' },
  form: { display: 'flex', gap: 6, width: '100%', pointerEvents: 'auto' },
  input: { flex: 1, minWidth: 0, padding: '9px 12px', border: 'none', borderRadius: 999, background: 'rgba(255,255,255,0.95)', boxShadow: '0 2px 10px rgba(0,0,0,0.18)', fontSize: 14, color: '#1f2937', outline: 'none' },
  send: { padding: '0 14px', border: 'none', borderRadius: 999, background: '#f472b6', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  open: { pointerEvents: 'auto', padding: '7px 14px', border: 'none', borderRadius: 999, background: 'rgba(255,255,255,0.9)', boxShadow: '0 2px 8px rgba(0,0,0,0.15)', fontSize: 13, fontWeight: 700, color: '#374151', cursor: 'pointer' },
  full: { pointerEvents: 'auto', padding: '7px 14px', borderRadius: 999, background: 'rgba(255,255,255,0.92)', boxShadow: '0 2px 8px rgba(0,0,0,0.15)', fontSize: 12, fontWeight: 600, color: '#6b4a1f', textAlign: 'center' },
  key: { marginLeft: 4, padding: '1px 5px', borderRadius: 4, background: '#f3f4f6', fontSize: 11, color: '#6b7280' },
  log: { position: 'absolute', left: 12, bottom: 100, zIndex: 16777274, maxWidth: 'min(360px, calc(100vw - 24px))', display: 'flex', flexDirection: 'column', gap: 4, pointerEvents: 'none' },
  line: { padding: '4px 10px', borderRadius: 10, background: 'rgba(17,24,39,0.55)', color: '#fff', fontSize: 13, lineHeight: 1.35, wordBreak: 'break-all' },
}

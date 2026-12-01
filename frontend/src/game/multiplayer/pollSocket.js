// [지민 12/01] 멀티 접속 HTTP 폴링 — WebSocket과 같은 모양(onopen·onmessage·onclose·send·close·readyState)이라
// realtimeStore.js가 소켓 종류만 바꿔 끼움
//
// 왜: 11/30·12/01 배포 환경에서 WebSocket 연결은 되는데 서버 → 화면 방향 메시지(welcome 등)가
//     Render/Cloudflare 앞단에서 사라짐 (서버는 받은 메시지를 처리함, 로컬은 정상, 서버 재시작해도 같음)
//     → 이미 잘 되는 HTTP로 같은 메시지를 주고받음. 서버 쪽은 server/src/realtime.js 「HTTP 폴링 접속」
// 방식: 0.12초마다 POST /realtime/poll/:sid { in: [보낼 메시지] } → { out: [받을 메시지], close? }

const POLL_MS = 120
const HIDDEN_POLL_MS = 1000 // 탭이 가려지면 천천히 (브라우저도 어차피 타이머를 늦춤)
const MAX_FAILS = 5

export class PollSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  constructor(apiUrl) {
    this.url = `${apiUrl}/realtime/poll`
    this.readyState = PollSocket.CONNECTING
    this.sid = null
    this.queue = []
    this.onopen = null
    this.onmessage = null
    this.onclose = null
    this.start()
  }

  async post(path, body, keepalive = false) {
    return fetch(this.url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive,
    })
  }

  async start() {
    try {
      const res = await this.post('', {})
      if (!res.ok) return this.finish(1006, '')
      const { sid } = await res.json()
      if (this.readyState !== PollSocket.CONNECTING) return // 그사이 close()
      this.sid = sid
      this.readyState = PollSocket.OPEN
      this.onopen?.()
      this.loop()
    } catch {
      this.finish(1006, '')
    }
  }

  send(text) {
    if (this.readyState === PollSocket.OPEN) this.queue.push(String(text))
  }

  close() {
    if (this.readyState >= PollSocket.CLOSING) return
    const sid = this.sid
    const rest = this.queue.splice(0)
    // 창을 닫을 때도 서버에 바로 알림 (pagehide에서 bye 뒤에 부름)
    // sendBeacon + 문자열 본문(text/plain) = 사전 확인(preflight) 없는 요청 → 창·시크릿 창이 닫히는 중에도 잘 나감
    // (JSON keepalive fetch는 사전 확인이 필요해 닫히는 중에 사라질 수 있었음, 12/01 시크릿 창 닫은 캐릭터가 남던 문제)
    if (sid) {
      const payload = JSON.stringify({ in: rest, close: true })
      let sent = false
      try {
        sent = typeof navigator !== 'undefined' && navigator.sendBeacon?.(`${this.url}/${sid}`, payload) === true
      } catch {
        sent = false
      }
      if (!sent) this.post(`/${sid}`, { in: rest, close: true }, true).catch(() => {})
    }
    this.finish(1000, '')
  }

  finish(code, reason) {
    if (this.readyState === PollSocket.CLOSED) return
    this.readyState = PollSocket.CLOSED
    this.onclose?.({ code, reason })
  }

  async loop() {
    let fails = 0
    while (this.readyState === PollSocket.OPEN) {
      const batch = this.queue.splice(0)
      try {
        const res = await this.post(`/${this.sid}`, { in: batch })
        if (res.status === 404) return this.finish(1006, '') // 서버가 다시 켜졌거나 접속이 정리됨 → realtimeStore가 다시 연결
        if (!res.ok) throw new Error(String(res.status))
        const { out = [], close } = await res.json()
        fails = 0
        for (const data of out) {
          if (this.readyState !== PollSocket.OPEN) break
          this.onmessage?.({ data })
        }
        if (close) return this.finish(close.code, close.reason)
      } catch {
        if (this.readyState !== PollSocket.OPEN) return
        if (++fails >= MAX_FAILS) return this.finish(1006, '')
        this.queue.unshift(...batch) // 못 보낸 메시지는 다음에 다시
      }
      const hidden = typeof document !== 'undefined' && document.hidden
      await new Promise((r) => setTimeout(r, hidden ? HIDDEN_POLL_MS : POLL_MS))
    }
  }
}

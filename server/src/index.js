import { createApp } from './app.js'
import { attachRealtime } from './realtime.js'
import { createSupabaseFactory } from './supabase.js'

// 환경변수 (로컬은 server/.env, Render는 대시보드 Environment에 입력)
const supabase = createSupabaseFactory({
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY,
})

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,https://aleph-capstone.vercel.app')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

const port = Number(process.env.PORT) || 4000

let realtime = null
// 다른 기기에서 로그인하면(새 로그인 우선) 그 계정의 멀티 접속도 바로 끊음
const onSessionReplaced = (userId) => realtime?.kickUser(userId)

// 멀티 접속 HTTP 폴링 (WebSocket이 배포 앞단에서 막힐 때, realtime.js 주석)
const realtimePoll = () => realtime?.poll
const server = createApp({ supabase, allowedOrigins, onSessionReplaced, realtimePoll }).listen(port, () => {
  console.log(`[scenewalk-api] http://localhost:${port}  (허용 화면 주소: ${allowedOrigins.join(', ')})`)
})

// 멀티 접속: 같은 포트에서 WebSocket(/realtime)도 받음 (Render 무료 서비스는 포트 1개)
// 동시 접속 상한: 기본 30명 (realtime.js DEFAULTS 주석 참고), Render 환경변수 REALTIME_MAX_PEERS로 조절
const maxPeers = Number(process.env.REALTIME_MAX_PEERS) || undefined
// 손님 접속은 받지 않음 (11/27: 회원가입·로그인한 사람만 이용)
// [혜진 11/30] 같은 계정 여러 창도 멀티에서 서로 보이게 (시연용). 예전처럼 계정당 1개로 되돌리려면 Render 환경변수 REALTIME_ONE_PER_USER=1
const onePerUser = process.env.REALTIME_ONE_PER_USER === '1'
realtime = attachRealtime(server, { supabase, allowedOrigins, options: { allowGuests: false, onePerUser, ...(maxPeers ? { maxPeers } : {}) } })

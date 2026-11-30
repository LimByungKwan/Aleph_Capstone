// 녹화용 로그인 저장 (병관)
// 실행: node login.mjs 1   → 브라우저가 뜨면 계정 1로 직접 로그인 → 터미널에서 Enter
//       node login.mjs 2   → 계정 2도 똑같이
// 로그인 정보는 auth/account1.json, account2.json에 저장돼요 (비밀번호는 저장 안 함, 로그인 상태만)
// auth 폴더는 .gitignore에 있어서 GitHub에 안 올라가요. 절대 다른 사람에게 보내지 마세요.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import readline from 'node:readline/promises'

const SITE = process.env.SITE ?? 'https://aleph-capstone.vercel.app'
const n = process.argv[2] === '2' ? 2 : 1
mkdirSync('auth', { recursive: true })

const browser = await chromium.launch({ headless: false })
const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
const page = await context.newPage()
await page.goto(SITE)
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
await rl.question(`\n[계정 ${n}] 열린 브라우저에서 로그인하고, 게임 화면이 나오면 여기서 Enter를 눌러 주세요... `)
rl.close()
await context.storageState({ path: `auth/account${n}.json` })
console.log(`저장 완료: auth/account${n}.json`)
await browser.close()

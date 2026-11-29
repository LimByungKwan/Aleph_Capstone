import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GEO, mat } from '../../game/Map/styles/kit.jsx'
import NearOnly from '../../game/Map/styles/hj/HjNearOnly.jsx'
import { lastPlayerPosition } from './hjAreas.js'
import { SCROLLS, useScrollQuiz } from './scrollQuiz.js'
import { useUiStore } from './uiStore.js'
import { useWallet } from './wallet.js'
import './rickshaw.css'

// [3. 개발 > 프론트엔드] 두루마리 퀴즈: 3D 두루마리 장식 + 양피지 퀴즈 창 (혜진 영화·드라마 구역)
// 3D: 청동 판 위에 두루마리 두 개가 X자로 엇갈리고, 가운데 붉은 매듭·옥가락지, 아래로 붉은 술이 늘어져요.
// 클릭(가까이 12m 안) 또는 E → 양피지가 양쪽 나무 축에서 펼쳐지며 문제가 나와요.

const CLICK_M = 12 // 이보다 멀면 "가까이 가서 열어요"
const CLOSE_M = 7 // 퀴즈 창을 연 채 이만큼 멀어지면 저절로 말려요

const PAPER = mat('#f1e7cf', { roughness: 0.85, emissive: '#4a3d24', emissiveIntensity: 0.35 })
const PAPER_DONE = mat('#f3d88a', { roughness: 0.6, emissive: '#7a5a10', emissiveIntensity: 0.25 })
const GOLD = mat('#d2a640', { roughness: 0.35, metalness: 0.6, emissive: '#5a3c08', emissiveIntensity: 0.2 })
const BLUE = mat('#5d8db6', { roughness: 0.4, metalness: 0.3 })
const ROD = mat('#3b2418', { roughness: 0.6 })
const BRONZE = mat('#5b4334', { roughness: 0.5, metalness: 0.45 })
const BRONZE_DARK = mat('#3a2a20', { roughness: 0.6, metalness: 0.4 })
const RED = mat('#c5221f', { roughness: 0.55 })
const JADE = mat('#6fa58a', { roughness: 0.3, metalness: 0.1 })

// 두루마리 하나 (가로로 누운 원통): 종이 몸통 + 양 끝 금띠·청띠 + 검은 축 끝
function ScrollRoll({ angle, done }) {
  return (
    <group rotation-z={angle}>
      <mesh geometry={GEO.cyl} material={done ? PAPER_DONE : PAPER} rotation-z={Math.PI / 2} scale={[0.11, 1.05, 0.11]} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh geometry={GEO.cyl} material={side < 0 ? GOLD : BLUE} position-x={side * 0.43} rotation-z={Math.PI / 2} scale={[0.125, 0.16, 0.125]} />
          <mesh geometry={GEO.cyl} material={GOLD} position-x={side * 0.52} rotation-z={Math.PI / 2} scale={[0.13, 0.03, 0.13]} />
          <mesh geometry={GEO.cyl8} material={ROD} position-x={side * 0.6} rotation-z={Math.PI / 2} scale={[0.045, 0.14, 0.045]} />
        </group>
      ))}
    </group>
  )
}

// 엇갈린 두루마리 장식 하나 (높이 약 1.6m, 바닥에서 떠 있어요)
function ScrollEmblem({ scroll, done }) {
  const ref = useRef(null)
  const phase = useMemo(() => Math.random() * Math.PI * 2, [])
  const [hover, setHover] = useState(false)
  useFrame(({ clock, camera }) => {
    const g = ref.current
    if (!g) return
    const t = clock.elapsedTime + phase
    g.position.y = Math.sin(t * 1.4) * 0.08
    // 앞면(두루마리 쪽)이 늘 카메라를 보게 + 살짝 흔들림
    const face = Math.atan2(camera.position.x - scroll.pos[0], camera.position.z - scroll.pos[2])
    g.rotation.y = face + Math.sin(t * 0.5) * 0.18
    const s = hover ? 1.08 : 1
    g.scale.setScalar(g.scale.x + (s - g.scale.x) * 0.2)
  })
  useEffect(() => () => (document.body.style.cursor = ''), [])
  const onClick = (e) => {
    e.stopPropagation()
    const p = lastPlayerPosition()
    if (p && Math.hypot(p.x - scroll.pos[0], p.z - scroll.pos[2]) > CLICK_M) {
      useUiStore.getState().toast?.(`📜 ${scroll.name} 두루마리 · 가까이 가서 열어요`, 'info')
      return
    }
    useScrollQuiz.getState().open(scroll.id)
  }
  return (
    <group position={[scroll.pos[0], scroll.pos[1] + 0.45, scroll.pos[2]]}>
      {/* 받침: 낮은 돌 받침 + 은은한 바닥 원 */}
      <mesh geometry={GEO.cyl} material={BRONZE_DARK} position-y={-1.78} scale={[0.32, 0.12, 0.32]} />
      <mesh geometry={GEO.cyl8} material={BRONZE} position-y={-1.2} scale={[0.04, 1.05, 0.04]} />
      <group
        ref={ref}
        onClick={onClick}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (setHover(false), (document.body.style.cursor = ''))}
      >
        {/* 청동 판 (마름모) + 네 귀 장식 */}
        <mesh geometry={GEO.box} material={BRONZE} position-z={-0.12} rotation-z={Math.PI / 4} scale={[0.62, 0.62, 0.05]} />
        <mesh geometry={GEO.box} material={BRONZE_DARK} position-z={-0.15} rotation-z={Math.PI / 4} scale={[0.72, 0.72, 0.03]} />
        {[
          [0, 0.5],
          [0, -0.5],
          [0.5, 0],
          [-0.5, 0],
        ].map(([x, y]) => (
          <mesh key={`${x},${y}`} geometry={GEO.box} material={BRONZE_DARK} position={[x, y, -0.13]} rotation-z={Math.PI / 4} scale={[0.14, 0.14, 0.06]} />
        ))}
        {/* 엇갈린 두루마리 두 개 */}
        <group position-y={0.05}>
          <ScrollRoll angle={0.62} done={done} />
          <group position-z={0.13}>
            <ScrollRoll angle={-0.62} done={done} />
          </group>
          {/* 가운데 붉은 매듭 + 옥가락지 */}
          <mesh material={RED} position-z={0.2} scale={0.12}>
            <torusGeometry args={[1, 0.28, 8, 16]} />
          </mesh>
          <mesh material={JADE} position-z={0.27} scale={0.065}>
            <torusGeometry args={[1, 0.35, 8, 14]} />
          </mesh>
        </group>
        {/* 아래로 늘어진 붉은 끈 + 매듭 + 술 */}
        {[-0.09, 0.09].map((x, i) => (
          <group key={x} position={[x, -0.45, 0.12]}>
            <mesh geometry={GEO.box} material={RED} position-y={-0.12} scale={[0.03, 0.3, 0.02]} />
            <mesh material={RED} position-y={-0.3} scale={0.06}>
              <torusGeometry args={[1, 0.35, 6, 12]} />
            </mesh>
            <mesh material={JADE} position-y={-0.38} scale={0.035}>
              <torusGeometry args={[1, 0.4, 6, 10]} />
            </mesh>
            <mesh geometry={GEO.box} material={RED} position-y={-0.48} scale={[0.025, 0.18, 0.02]} />
            <mesh material={RED} position-y={-0.72 - i * 0.05} scale={[0.07, 0.32, 0.07]}>
              <coneGeometry args={[1, 1, 8, 1, true]} />
            </mesh>
          </group>
        ))}
        {/* 클릭하기 쉽게 보이지 않는 넓은 판 */}
        <mesh geometry={GEO.box} visible={false} scale={[1.3, 1.9, 0.5]} position-y={-0.3} />
      </group>
    </group>
  )
}

export function ScrollQuizScene() {
  const solved = useScrollQuiz((s) => s.solved)
  return (
    <>
      {SCROLLS.map((s) => (
        <NearOnly key={s.id} radius={45} center={s.pos}>
          <ScrollEmblem scroll={s} done={solved.includes(s.id)} />
        </NearOnly>
      ))}
    </>
  )
}

// 양피지 아래·위 가장자리를 들쭉날쭉하게 (찢긴 종이 느낌, 고정된 모양)
function tornEdge() {
  const pts = []
  const n = 28
  for (let i = 0; i <= n; i++) pts.push(`${(i / n) * 100}% ${i % 2 ? 1.6 : 0.2 + ((i * 37) % 7) / 6}%`)
  for (let i = n; i >= 0; i--) pts.push(`${(i / n) * 100}% ${100 - (i % 2 ? 1.4 : 0.1 + ((i * 53) % 7) / 6)}%`)
  return `polygon(${pts.join(',')})`
}
const TORN = tornEdge()

export function ScrollQuizPanel() {
  const openId = useScrollQuiz((s) => s.openId)
  const solved = useScrollQuiz((s) => s.solved)
  const close = useScrollQuiz((s) => s.close)
  const scroll = SCROLLS.find((s) => s.id === openId)
  const [pick, setPick] = useState(null)
  const [reward, setReward] = useState(false)
  useEffect(() => {
    setPick(null)
    setReward(false)
  }, [openId])

  const choose = (i) => {
    if (!scroll) return
    setPick(i)
    if (i === scroll.quiz.answer && useScrollQuiz.getState().markSolved(scroll.id)) {
      setReward(true)
      useWallet.getState().earn(1, `${scroll.name} 두루마리 퀴즈`)
    }
  }

  // 키보드: 1~3 고르기 · Esc 닫기 / 멀어지면 저절로 닫기
  useEffect(() => {
    if (!scroll) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (['1', '2', '3'].includes(e.key) && scroll.quiz.choices[Number(e.key) - 1]) {
        choose(Number(e.key) - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    const id = setInterval(() => {
      const p = lastPlayerPosition()
      if (p && Math.hypot(p.x - scroll.pos[0], p.z - scroll.pos[2]) > CLOSE_M) close()
    }, 500)
    return () => {
      window.removeEventListener('keydown', onKey)
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scroll])

  if (!scroll) return null
  const { quiz } = scroll
  const correct = pick !== null && pick === quiz.answer
  const wasSolved = solved.includes(scroll.id)
  return (
    <div className="scroll-quiz ui-interactive" role="dialog" aria-label={`${scroll.name} 두루마리 퀴즈`}>
      <div className="scroll-quiz__rod" aria-hidden="true" />
      <div className="scroll-quiz__paper" style={{ clipPath: TORN }}>
        <div className="scroll-quiz__inner">
          <p className="scroll-quiz__tag">
            📜 경복궁 두루마리 퀴즈 · {solved.length}/{SCROLLS.length}
          </p>
          <h3 className="scroll-quiz__title">{scroll.name}</h3>
          <p className="scroll-quiz__q">{quiz.question}</p>
          <div className="scroll-quiz__choices">
            {quiz.choices.map((c, i) => (
              <button
                key={c}
                type="button"
                className={`scroll-quiz__choice${pick === i ? (i === quiz.answer ? ' is-right' : ' is-wrong') : ''}`}
                onClick={(e) => (e.currentTarget.blur(), choose(i))}
                disabled={correct}
              >
                <span className="scroll-quiz__num">{i + 1}</span>
                {c}
              </button>
            ))}
          </div>
          <p className="scroll-quiz__result" aria-live="polite">
            {pick === null
              ? wasSolved
                ? '이미 푼 두루마리예요 · 다시 풀어 봐도 좋아요'
                : '맞히면 🪙 코인 1개를 받아요'
              : correct
                ? `정답이에요! ${quiz.explanation}${reward ? ' · 🪙 코인 +1' : ''}`
                : `다시 골라 보세요 · 힌트: ${quiz.hint}`}
          </p>
          <button type="button" className="scroll-quiz__close" onClick={close}>
            두루마리 말기 (Esc)
          </button>
        </div>
      </div>
      <div className="scroll-quiz__rod" aria-hidden="true" />
    </div>
  )
}

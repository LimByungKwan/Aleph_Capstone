import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three'
import { KPOP_PLACES_PANEL } from '../../../components/sg/kpopPlaces.js'
import { useGameStore } from '../../../store/gameStore.js'
import { findPlayer } from '../../Player/findPlayer.js'
import { drawKpopSignMap } from './bk_minimapMap.js'
import { Box } from './kit.jsx'
import { getSignTexture } from './textures.js'

const BOARD_HEIGHT = 1.55

function createBoardTexture(width, x, z, text, bg, fg) {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = Math.round(canvas.width * BOARD_HEIGHT / width)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const inset = 16
  const top = 86
  ctx.drawImage(getSignTexture(text, bg, fg, canvas.width / top).image, 0, 0, canvas.width, top)
  const mapWidth = canvas.width - 2 * inset
  const mapHeight = canvas.height - top - inset
  const pinX = inset + mapWidth * 0.55
  const pinY = top + mapHeight / 2
  const viewWidth = 58
  const scale = mapWidth / viewWidth
  ctx.save()
  ctx.beginPath()
  ctx.rect(inset, top, mapWidth, mapHeight)
  ctx.clip()
  ctx.fillStyle = '#c1ceaa'
  ctx.fillRect(inset, top, mapWidth, mapHeight)
  ctx.translate(pinX, pinY)
  ctx.scale(scale, scale)
  ctx.translate(-x, -z)
  drawKpopSignMap(ctx)
  ctx.restore()

  ctx.beginPath()
  ctx.arc(pinX, pinY, 13, 0, Math.PI * 2)
  ctx.fillStyle = '#7027aa'
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 5
  ctx.stroke()

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function SgPlacesSign({ item }) {
  const anchor = useRef(null)
  const [near, setNear] = useState(false)
  const canInteract = useGameStore((s) => !s.inputLocked && !s.openPanel && !s.nearbyPlaceId)
  const positions = useMemo(() => ({ sign: new Vector3(), player: new Vector3() }), [])
  const [width, height, depth] = item.size
  const [x, z] = item.position
  const { text, bg, fg } = item.signs[0]
  const texture = useMemo(() => createBoardTexture(width, x, z, text, bg, fg), [width, x, z, text, bg, fg])

  useEffect(() => () => texture.dispose(), [texture])

  useFrame(({ scene }) => {
    const player = findPlayer(scene)
    let nextNear = false
    if (player && anchor.current) {
      anchor.current.getWorldPosition(positions.sign)
      player.getWorldPosition(positions.player)
      nextNear = positions.sign.distanceToSquared(positions.player) < 3 ** 2
    }
    if (nextNear !== near) setNear(nextNear)
  })

  useEffect(() => {
    if (!near || !canInteract) return
    const onKeyDown = (event) => {
      const game = useGameStore.getState()
      if (event.code === 'KeyE' && !event.repeat && !game.inputLocked && !game.openPanel && !game.nearbyPlaceId) {
        game.open({ type: KPOP_PLACES_PANEL, placeId: item.id })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [near, canInteract, item.id])

  const boardY = height - BOARD_HEIGHT / 2
  return (
    <group ref={anchor}>
      <Box p={[-width * 0.34, boardY / 2, 0]} s={[0.09, boardY, 0.09]} c={bg} />
      <Box p={[width * 0.34, boardY / 2, 0]} s={[0.09, boardY, 0.09]} c={bg} />
      <Box p={[0, boardY, 0]} s={[width, BOARD_HEIGHT, depth]} c={bg} />
      <mesh position={[0, boardY, depth / 2 + 0.005]}>
        <planeGeometry args={[width, BOARD_HEIGHT]} />
        <meshBasicMaterial map={texture} />
      </mesh>
      {near && canInteract && (
        <Html center position={[0, height + 0.35, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="sg-places-hint"><kbd>E</kbd> 실제 장소 안내 보기</div>
        </Html>
      )}
    </group>
  )
}

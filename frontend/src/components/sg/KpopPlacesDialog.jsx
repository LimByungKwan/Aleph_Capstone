import { useEffect, useRef } from 'react'
import { useGameStore } from '../../store/gameStore.js'
import { KPOP_PLACES_PANEL, kpopPlaces } from './kpopPlaces.js'
import './kpop-places.css'

function closePlaces() {
  const game = useGameStore.getState()
  if (game.openPanel?.type === KPOP_PLACES_PANEL) game.close()
}

export default function KpopPlacesDialog() {
  const dialog = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => {
      node.close()
      queueMicrotask(() => { if (!node.isConnected) closePlaces() })
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="sg-places-dialog ui-interactive"
      aria-labelledby="sg-places-title"
      onCancel={(event) => { event.preventDefault(); closePlaces() }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <h2 id="sg-places-title">K-POP 실제 장소 안내</h2>
        <button type="button" onClick={closePlaces}>닫기</button>
      </header>
      <ul>
        {kpopPlaces.map(({ scene, name, address, href }) => (
          <li key={name}>
            <span>{scene}</span>
            <strong>{name}</strong>
            <span>{address}</span>
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} Google 지도에서 보기 (새 탭)`}>
              Google 지도에서 보기 ↗
            </a>
          </li>
        ))}
      </ul>
    </dialog>
  )
}

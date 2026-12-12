import { Scene1, SCENE1_SECONDS } from './Scene1'
import { Scene2, SCENE2_SECONDS } from './Scene2'
import { Scene3, SCENE3_SECONDS } from './Scene3'
import { Scene4, SCENE4_SECONDS } from './Scene4'
import { Scene5, SCENE5_SECONDS } from './Scene5'
import { cues } from './common'

/**
 * "The Last Contingency": the third telling, narrated by Snape from a Pensieve memory. Open /story?film=3
 * for every finished scene back to back, or add &scene=2 to see (and export) just one from its own 0:00.
 */
const SCENES = [
  { Scene: Scene1, seconds: SCENE1_SECONDS },
  { Scene: Scene2, seconds: SCENE2_SECONDS },
  { Scene: Scene3, seconds: SCENE3_SECONDS },
  { Scene: Scene4, seconds: SCENE4_SECONDS },
  { Scene: Scene5, seconds: SCENE5_SECONDS },
]

const only = Number(new URLSearchParams(window.location.search).get('scene')) || 0
export const FILM3_SECONDS = only ? SCENES[only - 1].seconds : cues.total

export function Film3({ t }: { t: number }) {
  let from = 0
  let shown = null
  for (let i = 0; i < SCENES.length; i++) {
    const { Scene, seconds } = SCENES[i]
    if (only ? only === i + 1 : t < from + seconds || i === SCENES.length - 1) {
      shown = <Scene t={t - (only ? 0 : from)} />
      break
    }
    from += seconds
  }
  return (
    <div className="relative h-full w-full overflow-hidden bg-black" style={{ fontSize: 'min(100vw / 80, 100vh / 45)' }}>
      {shown}
    </div>
  )
}

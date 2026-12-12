import { useEffect } from 'react'

/**
 * The Powers auction is shown on the control room's own screen, so the control room is the stage.
 * Everything here is sized in rem; this scales rem with the screen so it reads from the back of a room.
 */
export function useStageScale() {
  useEffect(() => {
    const root = document.documentElement
    const fit = () => {
      root.style.fontSize = `${Math.min(Math.max(window.innerWidth / 88, 16), 30)}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => {
      window.removeEventListener('resize', fit)
      root.style.fontSize = ''
    }
  }, [])
}

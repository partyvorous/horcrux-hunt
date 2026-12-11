/**
 * Stops the page behind a modal, drawer or full-screen map from scrolling. Several layers can be
 * open at once (a confirmation over a sheet, a sheet over the map), so locks are counted and the page
 * is released only when the last one lets go. Each layer used to remember "what the overflow was" and
 * put it back, which left the page stuck unscrollable whenever two layers closed in the wrong order.
 */
let locks = 0

export function lockScroll(): () => void {
  locks += 1
  document.body.style.overflow = 'hidden'
  let released = false
  return () => {
    if (released) return
    released = true
    locks = Math.max(0, locks - 1)
    if (locks === 0) document.body.style.overflow = ''
  }
}

import { prefersReducedMotion } from './still'

// How a bottom sheet (Sheet in components/ui.tsx) answers a finger.

/** px per ms. Faster than this downward is a flick, whatever the distance. */
const FLICK = 0.45
/** Share of the sheet's height that closes it on a slow drag. */
const FAR = 0.3

/** Let go of a sheet: does it close? `v` in px/ms, down is positive. */
export function closesOnRelease(dy: number, height: number, v: number): boolean {
  if (dy <= 4) return false
  if (v > FLICK) return true
  if (v < -0.1) return false // on its way back up
  return dy > height * FAR
}

/** Pulled past its top: follows less and less instead of stopping dead. */
export function stretch(over: number): number {
  const reach = 60
  return (over * reach * 0.55) / (reach + 0.55 * over)
}

/** Time to cover what is left, at about the speed the finger had. */
export function releaseMs(left: number, v: number): number {
  return Math.round(Math.min(340, Math.max(140, v > FLICK ? (left / v) * 1.6 : 340)))
}

export function createSheetDrag(sheet: () => HTMLDialogElement | null, close: () => void) {
  let grab: { id: number; from: number } | null = null
  let dy = 0
  let trail: { y: number; t: number }[] = []

  function place(el: HTMLElement) {
    const at = dy >= 0 ? dy : -stretch(-dy)
    el.style.transform = `translateY(${at}px)`
    el.style.setProperty('--sheet-scrim', String(1 - Math.max(0, at) / el.offsetHeight))
  }
  function release(cancelled: boolean) {
    const el = sheet()
    if (!grab || !el) return
    grab = null
    const last = trail[trail.length - 1]
    const first = trail.find((p) => last.t - p.t < 90) ?? last
    // Held still before letting go = no speed.
    const v = performance.now() - last.t > 80 ? 0 : (last.y - first.y) / Math.max(1, last.t - first.t)
    const goes = !cancelled && closesOnRelease(dy, el.offsetHeight, v)
    el.style.setProperty('--sheet-ms', `${releaseMs(goes ? el.offsetHeight - dy : Math.abs(dy), goes ? v : 0)}ms`)
    el.classList.remove('is-dragging')
    if (goes) close()
    else {
      el.style.transform = ''
      el.style.removeProperty('--sheet-scrim')
    }
  }

  return {
    onPointerDown(e: PointerEvent) {
      const el = sheet()
      // Swipe-to-close is phone/tablet only; desktop centers the panel.
      if (!el || grab || (e.target as Element).closest('button') || matchMedia('(min-width: 1024px)').matches) return
      // Catch it wherever it is, even halfway through opening.
      const now = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42
      grab = { id: e.pointerId, from: e.clientY - now }
      dy = now
      trail = [{ y: e.clientY, t: performance.now() }]
      el.classList.add('is-in', 'is-dragging')
      place(el)
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent) {
      const el = sheet()
      if (!el || grab?.id !== e.pointerId) return
      dy = e.clientY - grab.from
      trail.push({ y: e.clientY, t: performance.now() })
      if (trail.length > 12) trail.shift()
      place(el)
    },
    onPointerUp: () => release(false),
    onPointerCancel: () => release(true),
  }
}

/** When what is inside changes size (Service to Odometer, More options), the
 *  sheet's top edge glides to its new height instead of jumping. */
export function glideHeight(el: HTMLDialogElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {}
  let height = 0
  let changedAt = 0
  const ro = new ResizeObserver(() => {
    const before = height
    height = el.offsetHeight
    const now = performance.now()
    const settled = now - changedAt > 100
    changedAt = now
    if (!before || !settled || Math.abs(height - before) < 24) return
    if (!el.classList.contains('is-in') || el.classList.contains('is-dragging')) return
    if (matchMedia('(min-width: 1024px)').matches || prefersReducedMotion()) return
    el.animate([{ transform: `translateY(${height - before}px)` }, { transform: 'none' }], {
      duration: 300,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    })
  })
  ro.observe(el)
  return () => ro.disconnect()
}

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

/** Does this touch, starting in what the sheet holds, pull the sheet down?
 *  Only from the very top, and only when it clearly heads down. */
export function pullsSheet(dx: number, dy: number, scrolled: number): boolean {
  return scrolled <= 0 && dy > 0 && dy > Math.abs(dx)
}

interface DragOptions {
  sheet: () => HTMLElement | null
  close: () => void
  /** A finger landed on it, maybe while it was already on its way out.
   *  Return false to let it go. */
  onGrab?: () => boolean
  /** Sliding shut right now: any touch on it is a catch, not a scroll. */
  leaving?: () => boolean
}

export function createSheetDrag({ sheet, close, onGrab, leaving }: DragOptions) {
  let grab: { id: number; from: number } | null = null
  let dy = 0
  let trail: { y: number; t: number }[] = []

  function place(el: HTMLElement) {
    const at = dy >= 0 ? dy : -stretch(-dy)
    el.style.transform = `translateY(${at}px)`
    el.style.setProperty('--sheet-scrim', String(1 - Math.max(0, at) / el.offsetHeight))
  }
  function take(id: number, y: number) {
    const el = sheet()
    // Swipe-to-close is phone/tablet only; desktop centers the panel.
    if (!el || grab || matchMedia('(min-width: 1024px)').matches) return false
    if (onGrab?.() === false) return false
    // Catch it wherever it is, even halfway through opening or closing.
    const now = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42
    grab = { id, from: y - now }
    dy = now
    trail = [{ y, t: performance.now() }]
    el.classList.add('is-in', 'is-dragging')
    place(el)
    return true
  }
  function follow(id: number, y: number, lowest = -Infinity) {
    const el = sheet()
    if (!el || grab?.id !== id) return
    dy = Math.max(lowest, y - grab.from)
    trail.push({ y, t: performance.now() })
    if (trail.length > 12) trail.shift()
    place(el)
  }
  function release(id: number, cancelled: boolean) {
    const el = sheet()
    if (!el || grab?.id !== id) return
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
    /** For the sheet's header. */
    header: {
      onPointerDown(e: PointerEvent) {
        if ((e.target as Element).closest('button') || !take(e.pointerId, e.clientY)) return
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      },
      onPointerMove: (e: PointerEvent) => follow(e.pointerId, e.clientY),
      onPointerUp: (e: PointerEvent) => release(e.pointerId, false),
      onPointerCancel: (e: PointerEvent) => release(e.pointerId, true),
    },
    /** For the part that scrolls: at its top, a pull down moves the sheet, like
     *  on an iPhone. Everywhere else the touch scrolls as usual. */
    content(scroller: HTMLElement): () => void {
      let start: { id: number; x: number; y: number } | null = null
      let pulling = false
      const mine = (e: TouchEvent) => [...e.changedTouches].find((t) => t.identifier === start?.id)
      const onStart = (e: TouchEvent) => {
        if (pulling) return
        const t = e.touches[0]
        const own = (e.target as Element).closest('textarea, input[type="range"]')
        start = e.touches.length > 1 || own || grab ? null : { id: t.identifier, x: t.clientX, y: t.clientY }
        if (start && leaving?.()) pulling = take(start.id, start.y)
      }
      const onMove = (e: TouchEvent) => {
        const t = mine(e)
        if (!start || !t) return
        if (!pulling) {
          const dx = t.clientX - start.x
          const down = t.clientY - start.y
          if (!dx && !down) return
          // The first movement decides. After that the browser is scrolling.
          if (!e.cancelable || !pullsSheet(dx, down, scroller.scrollTop) || !take(start.id, t.clientY)) {
            start = null
            return
          }
          pulling = true
        }
        e.preventDefault()
        follow(start.id, t.clientY, 0)
      }
      const onEnd = (e: TouchEvent) => {
        if (!start || !mine(e)) return
        if (pulling) {
          if (e.cancelable) e.preventDefault() // a catch is not a tap on the field under it
          release(start.id, e.type === 'touchcancel')
        }
        pulling = false
        start = null
      }
      scroller.addEventListener('touchstart', onStart, { passive: true })
      scroller.addEventListener('touchmove', onMove, { passive: false })
      scroller.addEventListener('touchend', onEnd)
      scroller.addEventListener('touchcancel', onEnd)
      return () => {
        scroller.removeEventListener('touchstart', onStart)
        scroller.removeEventListener('touchmove', onMove)
        scroller.removeEventListener('touchend', onEnd)
        scroller.removeEventListener('touchcancel', onEnd)
      }
    },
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

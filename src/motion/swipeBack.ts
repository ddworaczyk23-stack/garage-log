import { endMove, GLIDE, headerRides, pageScroll, picture, placePage, SLIDE_MAX_WIDTH } from './pageMotion'
import { keepLightInStep } from './light'
import { releaseMs } from './sheetMotion'
import { inCheck } from './route'
import { prefersReducedMotion } from './still'

// Swiping back from the left edge on an iPhone.
//
// The iPhone's own version slides a photo of the whole screen, tab bar
// included, then swaps in the real page, so the bar moves and flickers. This
// one moves only the page: the bar stays put. It takes over a touch at the
// edge only when it has a picture of the page behind. Everything else (an open
// popup, the first page after a reload, a swipe forward) stays with the iPhone,
// and pageMotion.ts lands those.

/** Touches starting this close to the left edge are ours. */
const EDGE_PX = 24
const START_PX = 8
/** How far the page behind travels, as a share of the width. */
const BEHIND = 0.28
const MAX_PICTURES = 8

/** Let go of the page: does it go back? `v` in px/ms, right is positive. */
export function goesBack(x: number, width: number, v: number): boolean {
  if (x <= START_PX || v < -0.1) return false
  return v > 0.3 || x > width / 2
}

type Picture = { el: HTMLElement; y: number; w: number; h: number }
/** What each page looked like when it was left, by place in the history. */
const pictures = new Map<number, Picture>()
let at = 0
let landingOn: Picture | null = null

const isIphone = () => 'standalone' in navigator && navigator.maxTouchPoints > 0
const find = (selector: string) => document.querySelector<HTMLElement>(selector)

/** The place in the history Check was opened from. */
let checkFrom: number | null = null
let closing = false

/** The X in Check: back to the page it was opened from, however deep it went. */
export function closeCheck(): void {
  closing = true
  const depth = at - (checkFrom ?? at)
  if (depth < 1) location.hash = '#/' // reloaded in between: nowhere to go back to
  else history.go(-depth - (Number(history.state?.chk) || 0))
}

/** Call on every page change, while the old page is still on screen. Answers
 *  whether the change goes back.
 *  Add a car gets no picture: saving replaces its last step in the history, so
 *  Back does not return to what was on screen. The iPhone's own swipe does it. */
export function leavePage(from: string, to: string): boolean {
  const known: unknown = history.state?.at
  const next = typeof known === 'number' ? known : at + 1
  if (known !== next) history.replaceState({ ...history.state, at: next }, '')
  const main = find('.app-main')
  if (next > at && main && isIphone() && innerWidth < SLIDE_MAX_WIDTH) {
    for (const old of pictures.keys()) if (old >= at || old < at - MAX_PICTURES) pictures.delete(old)
    if (from !== '/add-vehicle') pictures.set(at, { el: picture(main, find('.app-header')), y: pageScroll(), w: innerWidth, h: innerHeight })
  }
  const back = next < at || closing
  closing = false
  if (next > at && inCheck(to) && !inCheck(from)) checkFrom = at
  at = next
  return back
}

/** After a finished swipe: hold the picture until the real page is ready. */
export function landSwipe(): boolean {
  const pic = landingOn
  landingOn = null
  if (!pic) return false
  placePage(pic.y, () => pic.el.remove())
  return true
}

function pictureBehind(): Picture | null {
  // A popup or a step inside a page (Check): Back closes that, not the page.
  const { popup, chk } = history.state ?? {}
  if (landingOn || popup || chk || find('dialog[open], [aria-modal="true"]')) return null
  const pic = pictures.get(at - 1)
  return pic && pic.w === innerWidth && pic.h === innerHeight ? pic : null
}

/** Moves the page, and the one behind it, with the finger. */
function lift(pic: Picture) {
  const main = find('.app-main')!
  const header = find('.app-header')
  const slot = find('.page-ghost-slot')!
  endMove()
  const other = !!header && header.classList.contains('is-check') !== !!pic.el.querySelector('.app-header.is-check')
  const rides = !!header && (other || headerRides(main, pic.y))
  const dim = document.createElement('div')
  dim.className = 'page-dim'
  pic.el.dataset.layer = 'under'
  slot.replaceChildren(pic.el, dim)
  keepLightInStep(pic.el)
  main.dataset.moving = 'over'
  if (header) header.dataset.moving = rides ? 'over' : 'still'
  const top = rides && header ? [main, header] : [main]
  const w = innerWidth
  const page = (x: number) => ({ transform: `translate3d(${x}px,0,0)` })
  const behind = (x: number) => page((x - w) * BEHIND)
  const shade = (x: number) => ({ opacity: String(1 - x / w) })
  const drop = () => {
    for (const el of top) el.style.transform = ''
    pic.el.style.transform = ''
    delete main.dataset.moving
    if (header) delete header.dataset.moving
  }
  return {
    to(x: number) {
      for (const el of top) Object.assign(el.style, page(x))
      Object.assign(pic.el.style, behind(x))
      Object.assign(dim.style, shade(x))
    },
    release(x: number, v: number, back: boolean, done: () => void) {
      const end = back ? w : 0
      const duration = prefersReducedMotion() ? 0 : releaseMs(Math.abs(end - x), back ? v : 0)
      const how: KeyframeAnimationOptions = { duration, easing: GLIDE, fill: 'both' }
      const moves = [
        ...top.map((el) => el.animate([page(x), page(end)], how)),
        pic.el.animate([behind(x), behind(end)], how),
        dim.animate([shade(x), shade(end)], how),
      ]
      let over = false
      const finish = () => {
        if (over) return
        over = true
        drop()
        if (back) {
          // The picture now covers the page until the real one is there.
          pic.el.dataset.layer = 'over'
          slot.replaceChildren(pic.el)
          keepLightInStep(pic.el)
        } else slot.replaceChildren()
        moves.forEach((m) => m.cancel())
        done()
      }
      moves[0].onfinish = finish
      setTimeout(finish, duration + 200) // a locked phone may never report it
    },
  }
}

export function trackSwipeBack(): () => void {
  if (typeof history.state?.at === 'number') at = history.state.at
  else history.replaceState({ ...history.state, at }, '')
  if (!isIphone()) return () => {}

  type Touch1 = {
    pic: Picture
    target: Element
    x: number
    y: number
    mode: 'wait' | 'swipe' | 'scroll'
    dx: number
    lastY: number
    trail: { x: number; y: number; t: number }[]
    page?: ReturnType<typeof lift>
  }
  let touch: Touch1 | null = null
  let busy = false
  let coast = 0

  const onStart = (e: TouchEvent) => {
    cancelAnimationFrame(coast)
    if (busy) return e.cancelable ? e.preventDefault() : undefined
    if (touch) return // a second finger changes nothing
    const { clientX: x, clientY: y } = e.touches[0]
    const target = e.target as Element
    if (e.touches.length > 1 || x >= EDGE_PX || !e.cancelable) return
    if (target.closest('.bottom-nav, input, textarea, select')) return
    const pic = pictureBehind()
    if (!pic) return
    e.preventDefault() // the iPhone lets go of the swipe
    touch = { pic, target, x, y, mode: 'wait', dx: 0, lastY: y, trail: [{ x, y, t: performance.now() }] }
  }
  const onMove = (e: TouchEvent) => {
    if (!touch) return
    const { clientX: x, clientY: y } = e.touches[0]
    const dx = x - touch.x
    if (touch.mode === 'wait') {
      if (Math.hypot(dx, y - touch.y) < START_PX) return
      touch.mode = dx > Math.abs(y - touch.y) ? 'swipe' : 'scroll'
      if (touch.mode === 'swipe') {
        touch.page = lift(touch.pic)
        touch.x = x // start from here, so the page doesn't jump
      }
    }
    touch.trail.push({ x, y, t: performance.now() })
    if (touch.trail.length > 12) touch.trail.shift()
    if (touch.mode === 'swipe') {
      e.stopPropagation() // pull to refresh must not count this
      touch.dx = Math.min(innerWidth, Math.max(0, x - touch.x))
      touch.page!.to(touch.dx)
    } else {
      // Holding on to the touch also stopped normal scrolling, so do it here.
      scrollBy(0, touch.lastY - y)
      touch.lastY = y
    }
  }
  const onEnd = (e: TouchEvent) => {
    if (!touch || (e.type === 'touchend' && e.touches.length > 0)) return
    const { mode, trail, target, page, dx, pic } = touch
    touch = null
    const cancelled = e.type === 'touchcancel'
    const last = trail[trail.length - 1]
    const first = trail.find((p) => last.t - p.t < 90) ?? last
    const still = performance.now() - last.t > 80
    const speed = (a: number, b: number) => (still ? 0 : (b - a) / Math.max(1, last.t - first.t))
    if (mode === 'wait') {
      if (!cancelled) target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    } else if (mode === 'scroll') {
      let v = cancelled ? 0 : speed(last.y, first.y)
      let before = performance.now()
      const glide = (now: number) => {
        const ms = Math.min(32, now - before)
        before = now
        scrollBy(0, v * ms)
        v *= 0.998 ** ms
        if (Math.abs(v) > 0.03) coast = requestAnimationFrame(glide)
      }
      if (Math.abs(v) > 0.1) coast = requestAnimationFrame(glide)
    } else {
      const v = speed(first.x, last.x)
      const back = !cancelled && goesBack(dx, innerWidth, v)
      busy = true
      page!.release(dx, v, back, () => {
        busy = false
        if (!back) return
        landingOn = pic
        history.back()
        // Never leave a picture over the app if the page did not change.
        setTimeout(() => {
          if (landingOn === pic) landingOn = null
          pic.el.remove()
        }, 1000)
      })
    }
  }
  const opts = { passive: false, capture: true }
  document.addEventListener('touchstart', onStart, opts)
  document.addEventListener('touchmove', onMove, opts)
  document.addEventListener('touchend', onEnd, true)
  document.addEventListener('touchcancel', onEnd, true)
  return () => {
    document.removeEventListener('touchstart', onStart, opts)
    document.removeEventListener('touchmove', onMove, opts)
    document.removeEventListener('touchend', onEnd, true)
    document.removeEventListener('touchcancel', onEnd, true)
  }
}

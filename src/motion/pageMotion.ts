import { prefersReducedMotion, makeInert } from './still'
import type { PageMove } from './route'
import { keepLightInStep } from './light'
import { checkClosing, checkOpening } from './checkOpening'

// Page changes. Call movePage() right BEFORE the state change that swaps the
// page: it lays a still picture of the old page over the screen, waits for the
// new page to have its data (so no grey placeholder flashes by), then slides
// or melts between the two. The header and tab bar stay put, and taps always
// go to the real page, never to the picture.

export const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const SLIDE_MS = 360
const MELT_MS = 200
/** Longest the old page is held while the new one loads... */
const HOLD_MS = 220
/** ...and while only small parts of it, like one card, are still loading. */
const HOLD_PARTS_MS = 120

function stillLoading(main: HTMLElement, since: number): boolean {
  const waited = performance.now() - since
  if (waited > HOLD_MS) return false
  return !!main.querySelector(waited > HOLD_PARTS_MS ? '.skel' : '.skel, .loading')
}
/** Slides need the page to be as wide as the screen; wider screens melt. */
export const SLIDE_MAX_WIDTH = 700

type Running = { waiting: boolean; end: () => void; toY: number | undefined }
let running: Running | null = null

const scroller = (main: HTMLElement) =>
  /auto|scroll/.test(getComputedStyle(main).overflowY) ? main : document.scrollingElement!

export function pageScroll(): number {
  const main = document.querySelector<HTMLElement>('.app-main')
  return main ? scroller(main).scrollTop : 0
}

export function scrollPageTop(): void {
  const main = document.querySelector<HTMLElement>('.app-main')
  if (main) scroller(main).scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

/** Copies only what is on screen: a long history below the fold costs nothing. */
function copyVisible(el: Element, depth: number): Node {
  if (depth === 0) return el.cloneNode(true)
  const copy = el.cloneNode(false)
  for (const child of el.childNodes) {
    if (child instanceof Element) {
      const { top, height } = child.getBoundingClientRect()
      if (height > 0 && top > innerHeight) continue
      copy.appendChild(copyVisible(child, depth - 1))
    } else copy.appendChild(child.cloneNode(true))
  }
  return copy
}

/** The phone header scrolls away with the page. If it is off screen on either
 *  side of the move, it has to travel with its page; if it is on screen on
 *  both, it stays put. (On a computer it is part of the sidebar.) */
export function headerRides(main: HTMLElement, toY: number | undefined): boolean {
  if (scroller(main) === main) return false
  if (document.querySelector('.app-header.is-check')) return false // pinned
  const y = scroller(main).scrollTop
  return y > 0 !== (toY ?? y) > 0
}

export function picture(main: HTMLElement, header: HTMLElement | null): HTMLElement {
  const box = document.createElement('div')
  box.className = 'page-ghost'
  const r = main.getBoundingClientRect()
  const copy = copyVisible(main, 5) as HTMLElement
  const own = scroller(main) === main
  copy.style.cssText = `position:absolute;margin:0;top:${r.top}px;left:${r.left}px;width:${r.width}px;${own ? `height:${r.height}px` : ''}`
  box.appendChild(copy)
  if (header) {
    const top = header.cloneNode(true) as HTMLElement
    const h = header.getBoundingClientRect()
    top.style.cssText = `position:absolute;top:${h.top}px;left:${h.left}px;width:${h.width}px`
    box.appendChild(top)
  }
  makeInert(box)
  return box
}

/** What was tapped to cause this move, and when. */
let tapped: { el: HTMLElement; at: number } | null = null

/** The old page with the tapped row still pressed. By now the finger is up and
 *  the row is letting go; a picture without its shade would blink it off. */
function pressedPicture(main: HTMLElement, header: HTMLElement | null): HTMLElement {
  const el = tapped && performance.now() - tapped.at < 700 && main.contains(tapped.el) ? tapped.el : null
  tapped = null
  if (!el) return picture(main, header)
  const { backgroundColor, boxShadow, opacity, scale } = getComputedStyle(el)
  el.dataset.pressed = ''
  const box = picture(main, header)
  delete el.dataset.pressed
  const copy = box.querySelector<HTMLElement>('[data-pressed]')
  if (copy) Object.assign(copy.style, { backgroundColor, boxShadow, opacity, scale })
  return box
}

/** Finish a move that is still playing. */
export const endMove = (): void => running?.end()

/** `toY`: where the new page should be scrolled to. Left out = stay put.
 *  `newHeader`: the new page has another header (Check), so it moves along. */
export function movePage(kind: PageMove, toY?: number, newHeader = false): void {
  const main = document.querySelector<HTMLElement>('.app-main')
  const slot = document.querySelector<HTMLElement>('.page-ghost-slot')
  if (!main || !slot) return
  landing++ // a swipe still settling must not cut this move short
  if (running?.waiting) {
    // Moved on before the last page even showed: keep the picture that is up.
    running.toY = toY
    return
  }
  running?.end()

  const header = document.querySelector<HTMLElement>('.app-header')
  const rides = !!header && innerWidth < 1024 && (newHeader || headerRides(main, toY))
  const ghost = prefersReducedMotion() || document.hidden ? null : pressedPicture(main, rides ? header : null)
  if (ghost && header && !rides) header.dataset.moving = 'still'
  const dim = document.createElement('div')
  dim.className = 'page-dim'
  if (ghost) {
    const y = main.scrollTop
    slot.replaceChildren(dim, ghost)
    keepLightInStep(ghost)
    // On a computer the page scrolls inside itself, and a copy starts at its top.
    ghost.firstElementChild!.scrollTop = y
  }

  const animations: Animation[] = []
  let over = false
  const self: Running = {
    waiting: true,
    toY,
    end() {
      if (over) return
      over = true
      animations.forEach((a) => a.cancel())
      delete main.dataset.moving
      if (header) delete header.dataset.moving
      slot.replaceChildren()
      if (running === self) running = null
    },
  }
  running = self
  const scroll = () => {
    if (self.toY !== undefined) scroller(main).scrollTop = self.toY
  }

  const start = performance.now()
  const wait = () => {
    if (over) return
    scroll()
    if (stillLoading(main, start)) requestAnimationFrame(wait)
    else go()
  }
  const go = () => {
    self.waiting = false
    if (!ghost) return self.end()
    const narrow = innerWidth < SLIDE_MAX_WIDTH
    const slide = (kind === 'push' || kind === 'pop') && narrow
    const check =
      narrow && kind === 'open'
        ? checkOpening(main, rides ? header : null)
        : narrow && kind === 'close'
          ? checkClosing(ghost)
          : null
    const play = (el: HTMLElement, frames: Keyframe[], duration: number, easing: string) =>
      animations.push(el.animate(frames, { duration, easing, fill: 'both' }))
    if (check) {
      const over = kind === 'open'
      main.dataset.moving = over ? 'over' : 'under'
      if (rides) header.dataset.moving = main.dataset.moving
      ghost.dataset.layer = over ? 'under' : 'over'
      slot.append(check.ring)
      animations.push(...check.play())
    } else if (slide) {
      const away = [{ transform: 'none' }, { transform: 'translate3d(-28%,0,0)' }]
      const across = [{ transform: 'translate3d(100%,0,0)' }, { transform: 'none' }]
      const shade = [{ opacity: 0 }, { opacity: 1 }]
      const push = kind === 'push'
      main.dataset.moving = push ? 'over' : 'under'
      ghost.dataset.layer = push ? 'under' : 'over'
      const dir = (f: Keyframe[]) => (push ? f : [...f].reverse())
      play(push ? ghost : main, dir(away), SLIDE_MS, GLIDE)
      play(push ? main : ghost, dir(across), SLIDE_MS, GLIDE)
      if (rides) {
        header.dataset.moving = main.dataset.moving
        play(header, dir(push ? across : away), SLIDE_MS, GLIDE)
      }
      play(dim, dir(shade), SLIDE_MS, GLIDE)
    } else play(ghost, [{ opacity: 1 }, { opacity: 0 }], MELT_MS, 'ease-out')
    animations[0].onfinish = self.end
    // A phone that is locked mid-slide may never report the finish.
    setTimeout(self.end, SLIDE_MS + 200)
  }
  // Same frame as the new page's first render, so nothing flashes in between.
  requestAnimationFrame(wait)
  // Frames stop in the background; never leave a picture over the app.
  setTimeout(() => self.waiting && self.end(), 1000)
}

/** iPhones and Android slide the page themselves on a swipe from the edge.
 *  Playing ours on top would show the move twice. */
const EDGE_PX = 32
let edgeTouchAt = -Infinity
let systemMoved = false
export function trackSystemSwipes(): void {
  addEventListener(
    'click',
    (e) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('a[href], button')
      tapped = el ? { el, at: performance.now() } : null
    },
    true,
  )
  addEventListener(
    'touchstart',
    (e) => {
      const x = e.touches[0].clientX
      if (x < EDGE_PX || x > innerWidth - EDGE_PX) edgeTouchAt = performance.now()
      else edgeTouchAt = -Infinity
    },
    { passive: true, capture: true },
  )
  addEventListener(
    'popstate',
    (e) => {
      systemMoved = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true
    },
    true,
  )
}
export function cameFromSystemSwipe(clicked: boolean): boolean {
  return systemMoved || (!clicked && performance.now() - edgeTouchAt < 1500)
}
/** How long parts that load late still arrive without an entrance. */
const LAND_MS = 400
let landing = 0
/** Jump whatever just started moving in the page or the tab bar to its end. */
function finishEntrances(): void {
  for (const a of document.getAnimations()) {
    const effect = a.effect
    if (!(effect instanceof KeyframeEffect) || !effect.target?.closest('.app-main, .bottom-nav')) continue
    // The whole bar coming back after Check is not an entrance the swipe showed.
    if (effect.target.matches('.bottom-nav')) continue
    if (effect.getComputedTiming().endTime !== Infinity) a.finish()
  }
}
/**
 * The system already moved the page: just land in the right place. The swipe
 * showed the finished page, so the tab bar's pill, its icon and the page's own
 * parts must not play their entrances again; that reads as a flicker.
 */
export function placePage(toY: number, onPlaced?: () => void): void {
  running?.end()
  const main = document.querySelector<HTMLElement>('.app-main')
  if (!main) return onPlaced?.()
  const start = performance.now()
  const turn = ++landing
  let placed = false
  // A touch starts new motion: leave that alone.
  let touched = false
  addEventListener('pointerdown', () => (touched = true), { once: true, capture: true })
  const settle = () => {
    if (turn !== landing) return placed ? undefined : onPlaced?.()
    if (!placed) {
      scroller(main).scrollTop = toY
      placed = !stillLoading(main, start)
      if (placed) onPlaced?.()
    }
    const quiet = !touched && performance.now() - start < LAND_MS
    if (quiet) finishEntrances()
    if (!placed || quiet) requestAnimationFrame(settle)
  }
  requestAnimationFrame(settle)
}

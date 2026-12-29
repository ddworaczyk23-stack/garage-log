import { capybaraOpening, playsPitStop } from './opening'
import { prefersReducedMotion } from './still'

// Hands the loading screen (motion/scene.ts, already on screen from
// index.html) over to the app: the ring and COAST land on the header's own
// logo, and the hill rises to become the page.
//
// A fresh open plays the whole entrance first (David, 2026-12-29: leaving the
// moment the page was ready was far too fast). A tap or a key skips the rest.
// A reload, such as pull to refresh, never waits: it is someone in the middle
// of using the app. Once it starts to leave, taps go through to the app.
//
// Between the entrance and the hand-off comes the capybara pit stop
// (pitStop.ts), unless it is switched off in Settings (opening.ts). It is a
// separate file, fetched once the page is up, so it never delays the opening.

/** How long the entrance in scene.ts takes, and a breath to look at it. */
export const HOLD_MS = 1450
/** The hand-off itself: enjoyed, or got out of the way. */
const MOVE_SLOW_MS = 650
const MOVE_FAST_MS = 380
const MOVE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'
/** Go anyway after this long, so a page that is slow or broken is never hidden. */
const READY_LIMIT_MS = 1200
/** Open without the pit stop if its code takes longer than this to arrive. */
const PIT_STOP_LIMIT_MS = 600

type Box = { left: number; top: number; width: number }

/** The transform that puts `from` exactly over `to` (transform-origin 0 0). */
export function landOn(from: Box, to: Box): string {
  return `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`
}

/** A page is up, and it is not just grey placeholders. */
export function pageReady(root: Pick<ParentNode, 'querySelector'>): boolean {
  return !!root.querySelector('.page, .sign-in') && !root.querySelector('.app-main .skel')
}

export function removeSplash(): void {
  document.getElementById('splash')?.remove()
}

/** What is left of the entrance, given how far into it the splash is. */
export function holdLeft(shownMs: number, quick: boolean): number {
  return quick ? 0 : Math.max(0, HOLD_MS - shownMs)
}

const isReload = () =>
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload'

const now = () => Number(document.timeline.currentTime ?? 0)

export function leaveSplashWhenReady(): void {
  const splash = document.getElementById('splash')
  if (!splash) return
  let quick = isReload() || prefersReducedMotion()
  let ready = false
  let held = false
  let gone = false
  let hold = 0
  const pitStop = playsPitStop({
    on: capybaraOpening(),
    quick,
    route: location.hash.replace(/^#/, ''),
    width: innerWidth,
  })
    ? import('./pitStop').catch(() => null)
    : null
  let playing = false
  let stopPitStop = () => {}
  const go = () => {
    if (gone || playing) return
    ready = true
    clearTimeout(hold)
    // Counted from when the drawing really started to move, not from the page
    // load: a phone can take a while to show the first frame.
    // Not the animation's own clock, which stops when it ends.
    const start = splash.querySelector('.sc-car-in')?.getAnimations()[0]?.startTime ?? now()
    const left = holdLeft(now() - Number(start), quick || held)
    if (left > 0) {
      hold = window.setTimeout(() => {
        held = true
        go()
      }, left)
      return
    }
    if (pitStop && !quick && !document.hidden) {
      playing = true
      void runPitStop(pitStop).then(finish, finish)
      return
    }
    finish()
  }
  const runPitStop = async (code: NonNullable<typeof pitStop>) => {
    const late = new Promise<null>((resolve) => setTimeout(resolve, PIT_STOP_LIMIT_MS, null))
    const mod = await Promise.race([code, late])
    if (!mod || quick) return
    const road = splash.querySelector('.sc-road circle')
    const show = mod.playPitStop(splash, mod.STORY_AT_REST, {
      roadShift: road ? parseFloat(getComputedStyle(road).strokeDashoffset) || 0 : 0,
    })
    stopPitStop = show.stop
    await show.done
    // It drove off. Skipped, the parked car underneath leaves as usual.
    if (!quick) splash.querySelector<HTMLElement>('.sc-car')!.style.visibility = 'hidden'
    await show.layer.animate({ opacity: 0 }, { duration: 140, fill: 'forwards' }).finished
    show.layer.remove()
  }
  const finish = () => {
    if (gone) return
    gone = true
    watch.disconnect()
    clearTimeout(limit)
    cancelAnimationFrame(calm)
    document.removeEventListener('keydown', skip)
    removeEventListener('hashchange', skip)
    leave(splash, quick)
  }
  // On click, not on touch: the drawing is still on top when the tap ends, so
  // it can never also press whatever is under it. If the page isn't up yet,
  // it is remembered. The pit stop's sound button is the one thing that isn't a skip.
  const skip = (e: Event) => {
    // The path, not the target: the button redraws itself in its own tap.
    if (e.composedPath().some((el) => (el as Element).classList?.contains('pit-stop-sound'))) return
    quick = true
    if (playing) stopPitStop()
    else if (ready) go()
  }
  splash.addEventListener('click', skip)
  document.addEventListener('keydown', skip)
  // A tapped notification can open its page after the app has started.
  addEventListener('hashchange', skip)
  // Two frames without a change first: a page often fills in twice in a row,
  // and the hill has to know where its title band really ends.
  let calm = 0
  const check = () => {
    cancelAnimationFrame(calm)
    if (pageReady(document)) calm = requestAnimationFrame(() => (calm = requestAnimationFrame(go)))
  }
  const watch = new MutationObserver(check)
  const limit = setTimeout(go, READY_LIMIT_MS)
  watch.observe(document.getElementById('app')!, { childList: true, subtree: true })
  check()
}

function leave(splash: HTMLElement, quick: boolean): void {
  splash.style.pointerEvents = 'none'
  splash.setAttribute('aria-hidden', 'true')
  if (prefersReducedMotion() || document.hidden) return splash.remove()

  const MOVE_MS = quick ? MOVE_FAST_MS : MOVE_SLOW_MS
  /** Times below are written for the fast hand-off and stretch with it. */
  const t = (ms: number) => (ms * MOVE_MS) / MOVE_FAST_MS
  // Cut short, the entrance catches up while the logo is on its way.
  if (quick) for (const a of splash.getAnimations({ subtree: true })) a.updatePlaybackRate(3)

  const done = () => splash.remove()
  setTimeout(done, MOVE_MS + 300) // whatever happens to the animations
  const fade = (el: Element, delay: number, duration: number) =>
    el.animate({ opacity: 0 }, { delay, duration, fill: 'forwards' })

  const part = (name: string) => splash.querySelector<HTMLElement>(`.sc-${name}`)!
  const box = (el: Element) => el.getBoundingClientRect()
  const signIn = document.querySelector('.sign-in')
  const header = document.querySelector('.app-header')
  // Computers have the logo in a side rail and no title band to rise to.
  if (!signIn && (!header || matchMedia('(min-width: 1024px)').matches)) {
    fade(splash, 0, t(220)).finished.then(done, done)
    return
  }

  const move = (el: HTMLElement, transform: string, extra: Keyframe = {}, delay = 0) =>
    el.animate([{ transform, ...extra }], { delay, duration: MOVE_MS - delay, easing: MOVE, fill: 'forwards' })

  const slow = splash.querySelector('.sc-slow')
  if (slow) fade(slow, 0, 80)

  if (signIn) {
    const to = (name: string) => box(signIn.querySelector(`.sc-${name}`)!)
    move(part('ring'), landOn(box(part('ring')), to('ring')))
    move(part('word'), landOn(box(part('word')), to('word')), {}, t(50))
    const up = `translateY(${to('hill').top - box(part('hill')).top}px)`
    for (const name of ['hill', 'road', 'car']) move(part(name), up)
    fade(splash, MOVE_MS - 60, 180).finished.then(done, done)
    return
  }

  const mark = header!.querySelector('.app-mark')!
  const title = document.createRange()
  title.selectNodeContents(header!.querySelector('.app-title')!)
  const accent = { color: getComputedStyle(mark).color }
  move(part('ring'), landOn(box(part('ring')), box(mark)), accent)
  // A beat behind, so the word slides in beside the ring and not through it.
  move(part('word'), landOn(box(part('word')), title.getBoundingClientRect()), {}, t(50))

  // The hill stops where the page's navy title band ends.
  const height = box(splash).height
  const bands = [header!, ...document.querySelectorAll('.page > .back-link:first-child, .page-header, .vd-masthead')]
  const band = Math.min(height, Math.max(...bands.map((el) => box(el).bottom)))
  const rise = band - box(part('hill')).top
  part('sky').animate({ transform: `scaleY(${band / height})` }, { duration: t(320), easing: MOVE, fill: 'forwards' })
  // Stretching it sideways flattens the curve into the band's straight edge.
  move(part('hill'), `translateY(${rise}px) scaleX(5)`)
  // Early, so the page can be read while the logo is still landing.
  fade(part('hill'), t(120), t(130))
  fade(part('road'), 0, t(110))
  move(part('car'), `translateY(${rise}px)`)
  // Added to the entrance, which may still be bringing it in.
  part('car-in').animate(
    { transform: 'rotate(24deg)' },
    { duration: t(340), easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards', composite: 'add' },
  )
  fade(splash, MOVE_MS - 60, 140).finished.then(done, done)
}

import { prefersReducedMotion } from './still'

// Hands the loading screen (motion/scene.ts, already on screen from
// index.html) over to the app: the ring and COAST land on the header's own
// logo, and the hill rises to become the page. It starts the moment the page
// has something to show, even in the middle of the entrance, and taps go
// through to the app from then on.

const MOVE_MS = 380
const MOVE = 'cubic-bezier(0.3, 0.7, 0.2, 1)'
/** Go anyway after this long, so a page that is slow or broken is never hidden. */
const READY_LIMIT_MS = 1200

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

export function leaveSplashWhenReady(): void {
  const splash = document.getElementById('splash')
  if (!splash) return
  let gone = false
  const go = () => {
    if (gone) return
    gone = true
    watch.disconnect()
    clearTimeout(limit)
    cancelAnimationFrame(calm)
    leave(splash)
  }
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

function leave(splash: HTMLElement): void {
  splash.style.pointerEvents = 'none'
  splash.setAttribute('aria-hidden', 'true')
  if (prefersReducedMotion() || document.hidden) return splash.remove()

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
    fade(splash, 0, 220).finished.then(done, done)
    return
  }

  const move = (el: HTMLElement, transform: string, extra: Keyframe = {}, delay = 0) =>
    el.animate([{ transform, ...extra }], { delay, duration: MOVE_MS - delay, easing: MOVE, fill: 'forwards' })

  const slow = splash.querySelector('.sc-slow')
  if (slow) fade(slow, 0, 80)

  if (signIn) {
    const to = (name: string) => box(signIn.querySelector(`.sc-${name}`)!)
    move(part('ring'), landOn(box(part('ring')), to('ring')))
    move(part('word'), landOn(box(part('word')), to('word')), {}, 50)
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
  move(part('word'), landOn(box(part('word')), title.getBoundingClientRect()), {}, 50)

  // The hill stops where the page's navy title band ends.
  const height = box(splash).height
  const bands = [header!, ...document.querySelectorAll('.page > .back-link:first-child, .page-header, .vd-masthead')]
  const band = Math.min(height, Math.max(...bands.map((el) => box(el).bottom)))
  const rise = band - box(part('hill')).top
  part('sky').animate({ transform: `scaleY(${band / height})` }, { duration: 320, easing: MOVE, fill: 'forwards' })
  // Stretching it sideways flattens the curve into the band's straight edge.
  move(part('hill'), `translateY(${rise}px) scaleX(5)`)
  // Early, so the page can be read while the logo is still landing.
  fade(part('hill'), 120, 130)
  fade(part('road'), 0, 110)
  move(part('car'), `translateY(${rise}px)`)
  // Added to the entrance, which may still be bringing it in.
  part('car-in').animate(
    { transform: 'rotate(24deg)' },
    { duration: 340, easing: 'cubic-bezier(0.4, 0, 0.7, 0.6)', fill: 'forwards', composite: 'add' },
  )
  fade(splash, MOVE_MS - 60, 140).finished.then(done, done)
}

// Check is its own screen, and this is its door. Opening: a blue ring travels
// out from the round button with Check inside it, and each car on the list
// answers with a small ring as the big one passes. Closing: the same circle
// shrinks back into the button. pageMotion.ts decides when; styles are in
// motion.css.

const OPEN_MS = 400
const CLOSE_MS = 320
const EASE = 'cubic-bezier(0.4, 0, 0.3, 1)'
/** How thick the travelling ring is. */
const BAND = 30
/** Radius of the round button. */
const BUTTON = 26
const ANSWER_MS = 560

type Door = { ring: HTMLElement; play: () => Animation[] }

/** Distance from a point to the farthest corner of the screen. */
export function reach(x: number, y: number, w: number, h: number): number {
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
}

/** Where the round button rests, even while the tab bar is sliding in or out. */
function button(): { x: number; y: number } | null {
  const disc = document.querySelector<HTMLElement>('.nav-check-disc')
  if (!disc?.offsetWidth) return null
  let y = disc.offsetHeight / 2
  for (let el: HTMLElement | null = disc; el; el = el.offsetParent as HTMLElement | null) y += el.offsetTop
  return { x: innerWidth / 2, y }
}

/** A disc behind the circle, slightly larger, so only its edge shows. */
function ringAt(x: number, y: number, far: number) {
  const size = 2 * (far + BAND)
  const el = document.createElement('div')
  el.className = 'check-ring'
  el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`
  return { el, small: { transform: `scale(${(2 * BAND) / size})` }, full: { transform: 'scale(1)' } }
}

/** `header`: only when it arrives together with the page. */
export function checkOpening(main: HTMLElement, header: HTMLElement | null): Door | null {
  const from = button()
  if (!from) return null
  const { x, y } = from
  const far = reach(x, y, innerWidth, innerHeight)
  const how: KeyframeAnimationOptions = { duration: OPEN_MS, easing: EASE, fill: 'both' }
  const ring = ringAt(x, y, far)

  return {
    ring: ring.el,
    play() {
      const moves = [main, ...(header ? [header] : [])].map((el) => {
        const box = el.getBoundingClientRect()
        const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x - box.left}px ${y - box.top}px)` })
        return el.animate([circle(0), circle(far)], how)
      })
      moves.push(ring.el.animate([ring.small, ring.full], how))
      for (const car of main.querySelectorAll('.vehicle-row .vehicle-emoji')) {
        const box = car.getBoundingClientRect()
        if (box.top > innerHeight) continue
        const away = Math.hypot(box.left + box.width / 2 - x, box.top + box.height / 2 - y)
        // Not part of the page's move: the last ones finish just after it.
        car.animate(
          [
            { opacity: 0, transform: 'scale(0.9)' },
            { opacity: 1, transform: 'scale(1)', offset: 0.2 },
            { opacity: 0, transform: 'scale(1.4)' },
          ],
          { pseudoElement: '::after', duration: ANSWER_MS, delay: (away / far) * OPEN_MS, easing: 'ease-out' },
        )
      }
      return moves
    },
  }
}

/** `ghost`: the picture of Check being left. It covers the whole screen. */
export function checkClosing(ghost: HTMLElement): Door | null {
  const to = button()
  if (!to) return null
  const { x, y } = to
  const far = reach(x, y, innerWidth, innerHeight)
  const how: KeyframeAnimationOptions = { duration: CLOSE_MS, easing: EASE, fill: 'both' }
  const ring = ringAt(x, y, far)
  const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x}px ${y}px)` })
  return {
    ring: ring.el,
    play: () => [
      ghost.animate([circle(far), circle(0)], how),
      // Ends as the button's own size, right behind it.
      ring.el.animate([ring.full, { transform: `scale(${BUTTON / (far + BAND)})` }], how),
    ],
  }
}

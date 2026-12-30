// Opening Check. Its list of cars looks like the Vehicles page, so it arrives
// its own way: a blue ring travels out from the round button with the new page
// inside it, and each car answers with a small ring as the big one passes.
// pageMotion.ts decides when; styles are in motion.css.

const OPEN_MS = 400
const EASE = 'cubic-bezier(0.4, 0, 0.3, 1)'
/** How thick the travelling ring is. */
const BAND = 30
const ANSWER_MS = 560

/** Distance from a point to the farthest corner of the screen. */
export function reach(x: number, y: number, w: number, h: number): number {
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
}

/** `header`: only when it arrives together with the page. */
export function checkOpening(
  main: HTMLElement,
  header: HTMLElement | null,
): { ring: HTMLElement; play: () => Animation[] } | null {
  const button = document.querySelector('.nav-check-disc')?.getBoundingClientRect()
  if (!button?.width) return null
  const x = button.left + button.width / 2
  const y = button.top + button.height / 2
  const far = reach(x, y, innerWidth, innerHeight)
  const how: KeyframeAnimationOptions = { duration: OPEN_MS, easing: EASE, fill: 'both' }

  const ring = document.createElement('div')
  ring.className = 'check-ring'
  const size = 2 * (far + BAND)
  ring.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`

  return {
    ring,
    play() {
      const moves = [main, ...(header ? [header] : [])].map((el) => {
        const box = el.getBoundingClientRect()
        const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x - box.left}px ${y - box.top}px)` })
        return el.animate([circle(0), circle(far)], how)
      })
      moves.push(ring.animate([{ transform: `scale(${(2 * BAND) / size})` }, { transform: 'scale(1)' }], how))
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

// The end of the page on a phone. iPhones let a page be dragged past its last
// line, which showed the navy meant for the pull-down area at the top.
//
// - A drag with nothing left to scroll is stopped, so the page stays put.
// - A fast flick still bounces (the browser won't let a page stop that), so in
//   the lower half of the page the color behind the app is the page's own.
//   One color fills behind both ends, which is why it has to switch.
//
// The pull down at the top (PullToRefresh in app.tsx) is never touched.

type View = { top: number; height: number; pageHeight: number }

/** Nothing left below what is on screen. */
export function atPageEnd({ top, height, pageHeight }: View): boolean {
  return top + height >= pageHeight - 1
}

/** Closer to the bottom of the page than the top, on a page that scrolls. */
export function inLowerHalf({ top, height, pageHeight }: View): boolean {
  const room = pageHeight - height
  return room > 1 && top > room / 2
}

/** What is really visible: smaller than the page's window while the keyboard
 *  is up or the page is zoomed, when there can still be more to pan to. */
function view(): View {
  const vv = window.visualViewport
  return {
    top: vv ? vv.pageTop : window.scrollY,
    height: vv ? vv.height : window.innerHeight,
    pageHeight: document.documentElement.scrollHeight,
  }
}

/** A list or box under the finger that can still scroll further down. */
function boxHasRoom(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) continue
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return true
  }
  return false
}

/** A drag this far back down is a change of direction, not a shaky finger. */
const TURN_BACK_PX = 6

export function guardPageEnd(): void {
  let startX = 0
  let startY = 0
  let highestY = 0 // as far up as the finger has gone in this drag
  const paint = () => document.documentElement.classList.toggle('near-end', inLowerHalf(view()))

  window.addEventListener('scroll', paint, { passive: true })
  window.addEventListener('resize', paint)
  document.addEventListener(
    'touchstart',
    (e) => {
      paint() // the page may have grown or shrunk since the last scroll
      startX = e.touches[0].clientX
      startY = highestY = e.touches[0].clientY
    },
    { passive: true },
  )
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1 || !e.cancelable) return
      const y = e.touches[0].clientY
      highestY = Math.min(highestY, y)
      if (y - highestY > TURN_BACK_PX) return // turned around: let the page scroll back up
      const up = startY - y
      if (up <= 0 || Math.abs(e.touches[0].clientX - startX) > up) return
      if (atPageEnd(view()) && !boxHasRoom(e.target)) e.preventDefault()
    },
    { passive: false },
  )
}

import type { RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { makeInert, prefersReducedMotion } from './still'

/**
 * Lets something animate OUT after its parent has already removed it: a still
 * copy stays behind for the length of the animation. The real element is gone
 * at once, so nothing waits on the motion. `skip` = it already left by itself.
 */
export function useLeave(
  ref: RefObject<HTMLElement>,
  className: string,
  skip?: { current: boolean },
): void {
  const el = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    el.current = ref.current
    return () => {
      const node = el.current
      if (!node?.isConnected || skip?.current || prefersReducedMotion() || document.hidden) return
      const copy = node.cloneNode(true) as HTMLElement
      const scrolled = [...node.querySelectorAll('.sheet-body')].map((b) => b.scrollTop)
      makeInert(copy)
      copy.classList.add(className)
      // Read while the original is still on the page, so a dragged popup
      // leaves from where it is.
      copy.style.setProperty('--from', getComputedStyle(node).transform)
      document.body.appendChild(copy)
      copy.querySelectorAll('.sheet-body').forEach((b, i) => (b.scrollTop = scrolled[i]))
      const done = () => copy.remove()
      copy.addEventListener('animationend', (e) => e.target === copy && done())
      setTimeout(done, 500)
    }
  }, [])
}

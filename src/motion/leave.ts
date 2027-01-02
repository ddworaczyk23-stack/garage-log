import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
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
      // Read while the original is still on the page, so a popup that is being
      // dragged, or is still opening, leaves from where it is.
      const leaveFrom = (from: Element | null, to: HTMLElement | null) => {
        if (!from || !to) return
        const { transform, opacity } = getComputedStyle(from)
        to.style.setProperty('--from', transform)
        to.style.setProperty('--from-opacity', opacity)
      }
      leaveFrom(node, copy)
      // The photo viewer: its panel moves, the dialog around it only fades.
      leaveFrom(node.querySelector('.modal-panel'), copy.querySelector('.modal-panel'))
      document.body.appendChild(copy)
      copy.querySelectorAll('.sheet-body').forEach((b, i) => (b.scrollTop = scrolled[i]))
      const done = () => copy.remove()
      copy.addEventListener('animationend', (e) => e.target === copy && done())
      setTimeout(done, 500)
    }
  }, [])
}

const FOLD_MS = 220

/**
 * Closes the gap a deleted row leaves. Resolves when the row is folded, then
 * the caller deletes it. Gives back a function that brings the row back, for a
 * delete that failed.
 */
export async function foldAway(row: HTMLElement): Promise<() => void> {
  if (prefersReducedMotion() || document.hidden) return () => {}
  const { height } = row.getBoundingClientRect()
  row.style.overflow = 'hidden'
  const none = { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px', opacity: 0 }
  const move = row.animate([{ height: `${height}px`, opacity: 1 }, { opacity: 0, offset: 0.5 }, none], {
    duration: FOLD_MS,
    easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    fill: 'forwards',
  })
  // A phone locked halfway may never report the finish.
  await Promise.race([move.finished, new Promise((resolve) => setTimeout(resolve, FOLD_MS + 200))])
  return () => {
    move.cancel()
    row.style.overflow = ''
  }
}

/**
 * Deleting a row from inside its own edit form: the form closes, the row folds
 * away, then it is deleted. If the delete fails the row comes back, and
 * `failed` turns on so the row can say so.
 */
export function useDeleteRow(closeForm: () => void, del: () => Promise<void>) {
  const row = useRef<HTMLLIElement>(null)
  const [failed, setFailed] = useState(false)
  async function remove() {
    setFailed(false)
    closeForm()
    const unfold = row.current ? await foldAway(row.current) : undefined
    try {
      await del()
    } catch (err) {
      console.error('[useDeleteRow]', err)
      unfold?.()
      setFailed(true)
    }
  }
  return { row, remove, failed }
}

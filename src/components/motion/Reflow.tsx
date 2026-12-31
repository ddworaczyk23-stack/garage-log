import { Component, createRef, type ComponentChildren } from 'preact'
import { makeInert, prefersReducedMotion } from '../../motion/still'

const GLIDE_MS = 300
const LEAVE_MS = 140
const ENTER_MS = 200

interface Props {
  /** The list as shown. The rows move only when this is another array. */
  of: readonly unknown[]
  children: ComponentChildren
}
interface Seen {
  el: HTMLElement
  /** Where it is on screen, measured from the box, mid-glide included. */
  x: number
  y: number
  w: number
  opacity: string
  visible: boolean
}

const rows = (box: HTMLElement) => box.querySelectorAll<HTMLElement>('[data-reflow]')

/**
 * A filtered list that rearranges itself: rows that stay glide to their new
 * place, rows that go fade where they were, new ones fade in. Mark each row
 * with data-reflow={id}. The real list is right at once; only pictures and
 * offsets move, so taps and the next keystroke never wait.
 */
export class Reflow extends Component<Props> {
  box = createRef<HTMLDivElement>()
  slot = createRef<HTMLDivElement>()
  glides = new Map<HTMLElement, Animation>()

  // The last moment the old rows are still on the page.
  getSnapshotBeforeUpdate(before: Props): Map<string, Seen> | null {
    const box = this.box.current
    if (!box || before.of === this.props.of || prefersReducedMotion() || document.hidden) return null
    const at = box.getBoundingClientRect()
    const seen = new Map<string, Seen>()
    for (const el of rows(box)) {
      const r = el.getBoundingClientRect()
      const visible = r.bottom > 0 && r.top < innerHeight
      seen.set(el.dataset.reflow!, {
        el,
        x: r.left - at.left,
        y: r.top - at.top,
        w: r.width,
        opacity: visible ? getComputedStyle(el).opacity : '1',
        visible,
      })
    }
    return seen
  }

  componentDidUpdate(_: Props, __: unknown, seen: Map<string, Seen> | null): void {
    const box = this.box.current
    const slot = this.slot.current
    if (!seen || !box || !slot) return
    this.glides.forEach((glide) => glide.cancel())
    this.glides.clear()

    // Measure everything first, then move: the browser lays out only once.
    const at = box.getBoundingClientRect()
    const now = [...rows(box)].map((el) => ({ el, id: el.dataset.reflow!, r: el.getBoundingClientRect() }))
    const here = new Set(now.map((row) => row.id))

    for (const { el, id, r } of now) {
      const old = seen.get(id)
      seen.delete(id)
      const visible = r.bottom > 0 && r.top < innerHeight
      if (!visible && !old?.visible) continue
      if (!old) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, easing: 'ease-out' })
        continue
      }
      const dx = old.x - (r.left - at.left)
      // From far off screen it only has to come in from the edge.
      const dy = Math.max(-innerHeight, Math.min(innerHeight, old.y - (r.top - at.top)))
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      const glide = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: GLIDE_MS,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      })
      this.glides.set(el, glide)
      glide.onfinish = () => this.glides.delete(el)
    }

    for (const ghost of [...slot.children] as HTMLElement[]) if (here.has(ghost.dataset.gone!)) ghost.remove()
    for (const [id, old] of seen) {
      if (!old.visible) continue
      const ghost = document.createElement('div')
      ghost.dataset.gone = id
      ghost.append(...[...old.el.childNodes].map((n) => n.cloneNode(true)))
      ghost.style.cssText = `left:${old.x}px;top:${old.y}px;width:${old.w}px`
      makeInert(ghost)
      slot.append(ghost)
      ghost.animate([{ opacity: old.opacity }, { opacity: 0 }], { duration: LEAVE_MS, easing: 'ease-out', fill: 'forwards' })
      // Not onfinish: a phone locked halfway may never report it.
      setTimeout(() => ghost.remove(), LEAVE_MS + 20)
    }
  }

  render({ children }: Props) {
    return (
      <div class="reflow" ref={this.box}>
        <div class="reflow-gone" ref={this.slot} aria-hidden="true" />
        {children}
      </div>
    )
  }
}

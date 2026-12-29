export const prefersReducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** A copy of something on screen that is only there to be looked at. Call it
 *  before the copy joins the page and while the original is still on it. */
export function makeInert(copy: HTMLElement): void {
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  copy.removeAttribute('id')
  for (const el of copy.querySelectorAll('[id], iframe, dialog')) {
    if (el.matches('iframe, dialog')) el.remove()
    else el.removeAttribute('id')
  }
  // A page drops its photos' addresses as it closes, so the copy would go
  // blank halfway. Give it the pixels instead.
  for (const img of copy.querySelectorAll<HTMLImageElement>('img[src^="blob:"]')) {
    const shown = document.querySelector<HTMLImageElement>(`img[src="${img.getAttribute('src')}"]`)
    if (!shown?.naturalWidth || !shown.clientWidth) continue
    const canvas = document.createElement('canvas')
    const fit = Math.min(1, (shown.clientWidth * devicePixelRatio) / shown.naturalWidth)
    canvas.width = Math.max(1, shown.naturalWidth * fit)
    canvas.height = Math.max(1, shown.naturalHeight * fit)
    canvas.getContext('2d')?.drawImage(shown, 0, 0, canvas.width, canvas.height)
    canvas.className = img.className
    canvas.style.cssText = `width:${shown.clientWidth}px;height:${shown.clientHeight}px;object-fit:${getComputedStyle(shown).objectFit}`
    img.replaceWith(canvas)
  }
}

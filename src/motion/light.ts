/** Runs the light under `root` on the page's own clock. The picture of a page
 *  being left has its own copy of Home's light, so without this it would jump
 *  as one takes over from the other. */
export function keepLightInStep(root: Element): void {
  for (const light of root.querySelectorAll('.light > i')) {
    for (const animation of light.getAnimations?.() ?? []) animation.startTime = 0
  }
}

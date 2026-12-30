import { useLayoutEffect, useRef } from 'preact/hooks'
import { keepLightInStep } from '../../motion/light'

/** The soft light that drifts along the bottom edge of Home's navy band
 *  (styles/motion.css, "Light"). */
export function Light() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (ref.current) keepLightInStep(ref.current)
  }, [])
  return (
    <div ref={ref} class="light" aria-hidden="true">
      <i />
    </div>
  )
}

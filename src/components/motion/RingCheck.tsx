/** Coast's ring that fills into a check when something is done. `on` turns it;
 *  `arriving` plays the change as it appears. */
export function RingCheck({ on, arriving = false }: { on: boolean; arriving?: boolean }) {
  return (
    <svg class={`ring-check${on ? ' is-on' : ''}${arriving ? ' is-arriving' : ''}`} viewBox="0 0 20 20" aria-hidden="true">
      <circle class="ring-check-ring" cx="10" cy="10" r="8.6" pathLength="1" />
      <circle class="ring-check-fill" cx="10" cy="10" r="9.5" />
      <path class="ring-check-mark" d="M5.9 10.4l2.8 2.8 5.5-5.9" pathLength="1" />
    </svg>
  )
}

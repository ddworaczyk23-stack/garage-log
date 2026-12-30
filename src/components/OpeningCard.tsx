import { useEffect, useRef, useState } from 'preact/hooks'
import { inIosBrowser } from '../db/push'
import { capybaraOpening, setCapybaraOpening } from '../motion/opening'
import type * as PitStopCode from '../motion/pitStop'

const LABEL = 'Capybara pit stop'

/** Settings card: which opening plays, and the pit stop on demand, with sound. */
export function OpeningCard() {
  const [on, setOn] = useState(capybaraOpening)
  const [playing, setPlaying] = useState<{ audio: AudioContext | null } | null>(null)
  // Fetched ahead: on an iPhone the sound has to start inside the tap itself.
  const [code, setCode] = useState<typeof PitStopCode | null>(null)
  useEffect(() => {
    import('../motion/pitStop').then(setCode, () => {})
  }, [])

  return (
    <div class="card box settings-opening">
      <div class="box-head"><h3>Opening</h3></div>
      <div class="box-body">
        <div class="switch-row">
          <span>{LABEL}</span>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={LABEL}
            class="schedule-switch"
            onClick={() => {
              setCapybaraOpening(!on)
              setOn(!on)
            }}
          >
            <i />
          </button>
        </div>
        <p class="muted small">
          {on ? `Plays when you open Coast ${inIosBrowser() ? 'from your Home Screen' : 'on a phone'}. Tap to skip it.` : 'Off. Coast opens with the short version.'}
        </p>
        <button type="button" class="btn-link btn-end" disabled={!code} onClick={() => setPlaying({ audio: code!.askedForSound() })}>
          Play it with sound
        </button>
      </div>
      {playing && code && <Player code={code} audio={playing.audio} onClose={() => setPlaying(null)} />}
    </div>
  )
}

function Player({ code, audio, onClose }: { code: typeof PitStopCode; audio: AudioContext | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    dialog.current!.showModal()
    const show = code.playPitStop(stage.current!, 0, { audio })
    void show.done.then(onClose)
    return show.stop
  }, [])
  return (
    <dialog ref={dialog} class="pit-stop" aria-label={`${LABEL}. Tap to close.`} onClick={onClose} onClose={onClose}>
      <div ref={stage} class="pit-stop-stage" />
    </dialog>
  )
}

import soundUrl from '../assets/pit-stop.mp3'
import { drawPitStop, secondsAt, STORY_END, storyAt } from './pitStopScene'

export { STORY_AT_REST } from './pitStopScene'

export interface PitStop {
  /** Settles when it has played out or was stopped. */
  done: Promise<void>
  stop(): void
  /** Still up when it is done, so the caller can fade it out. */
  layer: HTMLElement
}

/** iPhones: 'ambient' obeys the silent switch and leaves music alone,
 *  'playback' does neither, like a video someone pressed play on. */
function audioSession(type: 'ambient' | 'playback' | 'auto') {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = type
}

/** Call it right in the tap: iPhones let sound start only from inside one.
 *  They asked for sound, so it plays with the phone on silent too. */
export function askedForSound(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  audioSession('playback')
  const audio = new AudioContext()
  audio.resume().catch(() => {})
  return audio
}

/** Without a tap. Some browsers allow it; an iPhone never does. */
function uninvitedSound(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  audioSession('ambient')
  return new AudioContext()
}

/** The sound, kept in step with the picture: it can be turned on at any moment
 *  and joins in wherever the picture has got to. */
class Sound {
  private audio: AudioContext | null = null
  // Fetched before anyone asks, so a tap is heard at once.
  private readonly file = fetch(soundUrl).then((r) => r.arrayBuffer())

  constructor(private readonly seconds: () => number, private readonly onChange: (on: boolean) => void) {
    this.file.catch(() => {})
  }

  get isOn() {
    return this.audio?.state === 'running'
  }

  async start(audio: AudioContext | null): Promise<void> {
    this.stop()
    if (!audio) return
    this.audio = audio
    try {
      // Where it isn't allowed, resume() never settles, so don't wait for it.
      await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 1000))])
      if (this.audio !== audio) return
      if (audio.state !== 'running') return this.stop()
      this.onChange(true)
      const buffer = await audio.decodeAudioData((await this.file).slice(0))
      if (this.audio !== audio) return
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(audio.destination)
      const at = this.seconds()
      if (at < buffer.duration) source.start(0, at)
    } catch {
      if (this.audio === audio) this.stop() // silent is fine
    }
  }

  stop() {
    const audio = this.audio
    this.audio = null
    if (!audio) return
    this.onChange(false)
    audio.close().then(() => this.audio || audioSession('auto'), () => {})
  }
}

const SPEAKER = '<path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5Z"/>'
const speaker = (on: boolean) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SPEAKER}<path d="${on ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a7.8 7.8 0 0 1 0 11' : 'm16 9.7 4.6 4.6m0-4.6L16 14.3'}"/></svg>`

interface Options {
  /** Sound from a tap that already happened. Leave it out in the opening: it
   *  tries by itself and shows a button for phones that say no. */
  audio?: AudioContext | null
  /** Lines the road's dashes up with the loading screen's. */
  roadShift?: number
}

/** Plays the pit stop in a layer over `host`, which the caller removes. */
export function playPitStop(host: HTMLElement, from: number, { audio, roadShift = 0 }: Options = {}): PitStop {
  const layer = document.createElement('div')
  layer.className = 'pit-stop-layer'
  const canvas = document.createElement('canvas')
  layer.append(canvas)
  host.append(layer)
  const g = canvas.getContext('2d')!
  const start = secondsAt(from)
  const end = secondsAt(STORY_END)
  const began = performance.now()
  const seconds = () => start + (performance.now() - began) / 1000
  let frame = 0
  let stopped = false
  let finish = () => {}

  let button: HTMLButtonElement | null = null
  const label = (on: boolean) => {
    if (button) button.innerHTML = `${speaker(on)}<span>${on ? 'Sound on' : 'Tap for sound'}</span>`
  }
  const sound = new Sound(seconds, label)
  if (audio === undefined) {
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'pit-stop-sound'
    button.onclick = () => (sound.isOn ? sound.stop() : void sound.start(askedForSound()))
    label(false)
    const hint = document.createElement('p')
    hint.className = 'pit-stop-skip'
    hint.textContent = 'Tap anywhere else to skip'
    layer.append(button, hint)
  }

  const draw = (at: number) => {
    const { clientWidth: w, clientHeight: h } = host
    const scale = Math.min(3, devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    }
    g.setTransform(scale, 0, 0, scale, 0, 0)
    drawPitStop(g, w, h, Math.min(storyAt(at), STORY_END), roadShift, matchMedia('(prefers-color-scheme: dark)').matches)
  }
  const stop = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', onHidden)
    sound.stop()
    button?.remove()
    layer.querySelector('.pit-stop-skip')?.remove()
    finish()
  }
  const onHidden = () => document.hidden && stop()
  const tick = () => {
    if (stopped) return
    draw(Math.min(seconds(), end))
    if (seconds() >= end) return stop()
    frame = requestAnimationFrame(tick)
  }
  const done = new Promise<void>((resolve) => (finish = resolve))
  document.addEventListener('visibilitychange', onHidden)
  tick()
  void sound.start(audio === undefined ? uninvitedSound() : audio)
  return { layer, done, stop }
}

import soundUrl from '../assets/pit-stop.mp3'
import { drawPitStop, secondsAt, STORY_END, storyAt } from './pitStopScene'

export { STORY_AT_REST } from './pitStopScene'

export interface PitStop {
  /** Settles when it has played out or was stopped. */
  done: Promise<void>
  stop(): void
  /** Still up when it is done, so the caller can fade it out. */
  canvas: HTMLCanvasElement
}

/** iPhones: whether sound mixes with music and obeys the silent switch. */
function audioSession(type: 'ambient' | 'playback' | 'auto') {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = type
}

/** For the opening: plays only where the browser allows sound without a tap
 *  (iPhones don't), and never over the silent switch or someone's music. */
export function openingSound(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  audioSession('ambient')
  return new AudioContext()
}

/** For a tap on "Play it with sound". Call it right in the tap. They asked for
 *  sound, so it plays with the phone on silent too, as a video would. */
export function askedForSound(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  audioSession('playback')
  const audio = new AudioContext()
  audio.resume().catch(() => {})
  return audio
}

async function playSound(audio: AudioContext, seconds: () => number, stopped: () => boolean): Promise<void> {
  // Not allowed: resume() then waits forever, so don't wait for it.
  await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 250))])
  if (stopped() || audio.state !== 'running') return
  const data = await (await fetch(soundUrl)).arrayBuffer()
  const buffer = await audio.decodeAudioData(data)
  if (stopped() || audio.state !== 'running') return
  const source = audio.createBufferSource()
  source.buffer = buffer
  source.connect(audio.destination)
  const at = seconds()
  if (at < buffer.duration) source.start(0, at)
}

/** Plays the pit stop in a canvas laid over `host`, which the caller removes. */
export function playPitStop(host: HTMLElement, from: number, audio: AudioContext | null, roadShift = 0): PitStop {
  const canvas = document.createElement('canvas')
  canvas.className = 'pit-stop-canvas'
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'
  host.append(canvas)
  const g = canvas.getContext('2d')!
  const start = secondsAt(from)
  const end = secondsAt(STORY_END)
  let began = 0
  let frame = 0
  let stopped = false
  let finish = () => {}
  const seconds = () => start + (began ? (performance.now() - began) / 1000 : 0)

  const draw = (at: number) => {
    const { clientWidth: w, clientHeight: h } = host
    const scale = Math.min(3, devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    }
    g.setTransform(scale, 0, 0, scale, 0, 0)
    drawPitStop(g, w, h, Math.min(storyAt(at), STORY_END), roadShift)
  }
  const stop = () => {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', onHidden)
    audio?.close().then(() => audioSession('auto'), () => {})
    finish()
  }
  const onHidden = () => document.hidden && stop()
  const tick = () => {
    if (stopped) return
    if (seconds() >= end) {
      draw(end)
      return stop()
    }
    draw(seconds())
    frame = requestAnimationFrame(tick)
  }
  const done = new Promise<void>((resolve) => (finish = resolve))
  document.addEventListener('visibilitychange', onHidden)
  began = performance.now()
  tick()
  if (audio) playSound(audio, seconds, () => stopped).catch(() => {}) // silent is fine
  return { canvas, done, stop }
}

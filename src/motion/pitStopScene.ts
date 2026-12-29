import { WORD_PATH } from './scene'

// The capybara pit stop (David and his brother, 2026-12-29), drawn on a canvas
// in the same place and colors as motion/scene.ts, so the opening can carry
// straight on into it. Every frame depends only on the time given, never on
// the frame before, so it can start, stop or skip anywhere.
//
// Times in here are "story" seconds. PACE turns them into real ones: the story
// was timed slowly, then sped up part by part. The pit stop itself is planned
// in real seconds (pit()). Sizes are the scene's own px, on a hill of radius
// 2.08 screen widths; `along` is a distance over the hill from its top.

const NAVY = '#0f2a44'
/** The hill and its road, matching the loading screen (scene.ts) by day and by night. */
const GROUND = { light: ['#efefea', 'rgba(35, 39, 43, 0.2)'], dark: ['#0a1724', 'rgba(232, 237, 243, 0.3)'] } as const
const WHITE = '#fff'
const SKY_BLUE = '#9cc3f0'
const WORN = '#8497aa'
const AMBER = '#f5a83c'

type Ease = (u: number) => number
type Key = [time: number, value: number, ease?: Ease]
type Point = [x: number, y: number]
type G = CanvasRenderingContext2D

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const mix = (a: number, b: number, u: number) => a + (b - a) * u
const linear: Ease = (u) => u
const smooth: Ease = (u) => u * u * (3 - 2 * u)
const easeIn: Ease = (u) => u ** 3
const easeOut: Ease = (u) => 1 - (1 - u) ** 3
const easeInOut: Ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2)
const overshoot: Ease = (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2
/** A steady walk with a soft stop. */
const walkIn: Ease = (u) => (u < 0.85 ? u * 1.081 : 1 - (1 - (u - 0.85) / 0.15) ** 2 * 0.0811)

const between = (t: number, a: number, b: number, ease: Ease = smooth) => ease(clamp((t - a) / (b - a)))
function keys(t: number, list: Key[]): number {
  if (t <= list[0][0]) return list[0][1]
  for (let i = 1; i < list.length; i++) {
    const [time, value, ease = smooth] = list[i]
    const [t0, v0] = list[i - 1]
    if (t < time) return mix(v0, value, ease((t - t0) / (time - t0)))
  }
  return list[list.length - 1][1]
}

// --- time ---------------------------------------------------------------

const PIT_START = 7.45
const PIT_END = 9.27
const PIT_SECONDS = 2.9
/** Real seconds into the pit stop, as story time. */
const pit = (s: number) => PIT_START + (s * (PIT_END - PIT_START)) / PIT_SECONDS

const PACE: [from: number, speed: number][] = [
  [0, 1.2],
  [1.6, 1.65],
  [5.5, 2],
  [7.3, 1.7],
  [PIT_START, (PIT_END - PIT_START) / PIT_SECONDS],
  [PIT_END, 1.5],
  [10.25, 1.9],
  [11.3, 1.25],
]
/** Where the ordinary opening has come to rest: the pit stop carries on from here. */
export const STORY_AT_REST = 1.6
/** The car is gone and the logo is back. */
export const STORY_END = 14.7

/** Real seconds since the start, as story time. */
export function storyAt(seconds: number): number {
  let left = seconds
  for (let i = 0; i < PACE.length; i++) {
    const [from, speed] = PACE[i]
    const length = (PACE[i + 1]?.[0] ?? Infinity) - from
    if (left * speed <= length) return from + left * speed
    left -= length / speed
  }
  return STORY_END
}
/** Story time as real seconds since the start. */
export function secondsAt(story: number): number {
  let seconds = 0
  for (let i = 0; i < PACE.length; i++) {
    const [from, speed] = PACE[i]
    const to = Math.min(story, PACE[i + 1]?.[0] ?? Infinity)
    if (to > from) seconds += (to - from) / speed
  }
  return seconds
}

// --- the plan -----------------------------------------------------------

const GOES_FLAT = [1.75, 2.05]
const WALK = [2.2, 5.5]
const STANDS = [5.85, 6.45]
const DRIVES_OFF = 11.3
const RUNS = 11.4
const LEAPS = 11.85
const SITS = 12.45

/** Each wheel: nuts off, wheel off, new wheel on, nuts tight. In order: near
 *  rear, near front, then the car spins round for the far rear and far front. */
const WHEEL_STARTS = [0, 0.64, 1.44, 2.08]
const WHEEL_SPOT = [-32, 31, 31, -32]
const WHEEL_SECONDS = 0.54
const offAt = (k: number) => pit(WHEEL_STARTS[k] + 0.22)
const onAt = (k: number) => pit(WHEEL_STARTS[k] + 0.32)
const SPINS = [
  [1.18, 1.44],
  [2.62, 2.88],
]
const DRILLING = WHEEL_STARTS.flatMap((s, wheel) =>
  [
    [0, 0.2],
    [0.32, 0.41],
    [0.43, 0.54],
  ].map(([from, to]) => ({ from: pit(s + from), to: pit(s + to), wheel })),
)
const drillingWheel = (t: number) => DRILLING.find((d) => t >= d.from && t < d.to)?.wheel ?? -1

/** Old wheels land in a stack here, one after another. */
const STACK = -112
const LANDS = [9.75, 9.9, 10.05, 10.2]
const TOSS_HEIGHT = [330, 290, 230, 165]

export type WheelState = 'worn' | 'off' | 'new'
/** What is on the car at a wheel, 0 to 3 in the order they are changed. */
export const wheelState = (k: number, t: number): WheelState => (t < offAt(k) ? 'worn' : t < onAt(k) ? 'off' : 'new')

function carAlong(t: number): number {
  if (t < 1.55) return mix(-270, 0, between(t, 0.1, 1.55, easeOut))
  const d = Math.max(0, t - DRIVES_OFF)
  return 20 * d * d + 1.2 * d ** 3
}

const BESIDE = -88
function capybaraAlong(t: number, start: number): number {
  return keys(t, [
    [WALK[0], start],
    [WALK[1], -107, walkIn],
    [STANDS[0], -107],
    [STANDS[1], BESIDE],
    [7.3, BESIDE],
    [7.38, BESIDE - 5],
    [PIT_START + 0.02, -71, easeOut],
    [pit(0.54), -71],
    [pit(0.64), -8, easeInOut],
    [pit(1.98), -8],
    [pit(2.08), -71, easeInOut],
    [pit(2.62), -71],
    [pit(2.8), BESIDE, easeOut],
    [RUNS, BESIDE],
    [LEAPS, -52, easeIn],
  ])
}

// --- drawing ------------------------------------------------------------

const cache = new Map<string, Path2D>()
function shape(d: string): Path2D {
  let path = cache.get(d)
  if (!path) cache.set(d, (path = new Path2D(d)))
  return path
}
const TURN = Math.PI / 180

function scoped(g: G, draw: () => void) {
  g.save()
  draw()
  g.restore()
}
function disc(g: G, x: number, y: number, r: number, color: string, alpha = 1) {
  const before = g.globalAlpha
  g.globalAlpha = before * alpha
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, Math.max(0, r), 0, 7)
  g.fill()
  g.globalAlpha = before
}
function line(g: G, points: Point[], color: string, width: number) {
  g.strokeStyle = color
  g.lineWidth = width
  g.lineCap = 'round'
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
}

function wheel(g: G, spin: number, hub: string, rim = '') {
  g.rotate((spin % 360) * TURN)
  disc(g, 0, 0, 10, NAVY)
  if (rim) {
    g.strokeStyle = rim
    g.lineWidth = 1.3
    g.stroke()
  }
  disc(g, 0, 0, 7, hub)
  for (let i = 0; i < 5; i++) disc(g, 3.6 * Math.cos(i * 72 * TURN), 3.6 * Math.sin(i * 72 * TURN), 0.95, NAVY, 0.55)
  disc(g, 0, 0, 1.5, NAVY, 0.55)
}

const HEAD =
  'M-9 3C-10-6-5-10.6 2-10.9C10-11.1 17-10.8 22-9.9C25.8-9 26.8-5 26.5 1C26.2 7.4 23 9.4 17 9.6C9 9.9 4 12-3 12C-8 12-9 8-9 3Z'
const BODY = 'M-13 0C-13-12-5-15.5 8-15.5C20-15.5 29-14.5 34-9C37-4 35 6 29 9C19 12.5 2 12.5-6 10.5C-11 9-13 5-13 0Z'

/** Fills in the figure's color, or in the navy edge that goes under it: white
 *  on a white car needs one. */
interface Ink {
  fill(path: Path2D, color?: string): void
  limb(from: Point, bend: Point, to: Point, width: number): void
  isEdge: boolean
}
function ink(g: G, isEdge: boolean): Ink {
  return {
    isEdge,
    fill(path, color = WHITE) {
      g.fillStyle = isEdge ? NAVY : color
      g.fill(path)
      if (!isEdge) return
      g.strokeStyle = NAVY
      g.lineWidth = 2.8
      g.lineJoin = 'round'
      g.stroke(path)
    },
    limb(from, bend, to, width) {
      g.strokeStyle = isEdge ? NAVY : WHITE
      g.lineWidth = width + (isEdge ? 2.8 : 0)
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(...from)
      g.quadraticCurveTo((from[0] + to[0]) / 2 + bend[0], (from[1] + to[1]) / 2 + bend[1], ...to)
      g.stroke()
    },
  }
}
const oval = (x: number, y: number, rx: number, ry: number, turn = 0) => {
  const path = new Path2D()
  path.ellipse(x, y, rx, ry, turn * TURN, 0, 7)
  return path
}
const EAR = () => oval(-3.4, -10.4, 3, 3.6, -22)

function head(g: G, pen: Ink, eyeShut: boolean) {
  pen.fill(EAR())
  pen.fill(shape(HEAD))
  if (pen.isEdge) return
  if (eyeShut) {
    g.strokeStyle = NAVY
    g.lineWidth = 1.3
    g.lineCap = 'round'
    g.stroke(shape('M2.5-3.2q2.5 1.8 5 0'))
  } else {
    g.fillStyle = NAVY
    g.fill(oval(5, -3.2, 2.2, 3))
    disc(g, 5.7, -4.2, 0.86, WHITE)
  }
}

function drill(pen: Ink) {
  pen.fill(shape('M-1 1 3 1 1.5 9.5Q1 11-1 10.7L-3 10.3Q-4.3 10-3.7 8.5Z'), '#c97e1d')
  pen.fill(shape('M-3.6-4H5.6Q8-4 8-1.6V.2Q8 2.6 5.6 2.6H-3.6Q-6 2.6-6 .2V-1.6Q-6-4-3.6-4Z'), AMBER)
  pen.fill(shape('M-4.4-4H-2.6V2.6H-4.4Q-6 2.6-6 1V-2.4Q-6-4-4.4-4Z'), '#c97e1d')
  pen.fill(shape('M8-2.4h3v3.6H8Z'), '#d9e2ec')
  pen.fill(shape('M11-3h3.4v4.8H11Z'), '#aebccb')
}

const SIZE = 0.82
const SEATED = 0.385
const BLINKS = [3.4, 5.7, 6.9, 10.15, 10.95, 12.95, 14.2]
const blinking = (t: number) => BLINKS.some((b) => t > b && t < b + 0.13)

function capybara(g: G, t: number, start: number, onHill: (along: number, draw: () => void) => void) {
  if (t < WALK[0] || t >= SITS) return
  const jump = clamp((t - LEAPS) / (SITS - LEAPS))
  const leaping = t > LEAPS
  let along = capybaraAlong(t, start)
  let lift = t > PIT_START && t < PIT_END ? Math.sin(between(t, pit(1.18), pit(1.42), linear) * Math.PI) * 7 : 0
  if (leaping) {
    along = mix(-52, carAlong(t) + 3.6, jump)
    lift = mix(0, 14.9, jump) + 4 * 46 * jump * (1 - jump)
  }

  const up = between(t, STANDS[0], STANDS[1], overshoot) // 0 on four legs, 1 upright
  const upright = clamp(up)
  const working = keys(t, [[7.3, 0], [PIT_START, 1], [pit(1.18), 1], [pit(1.27), 0.2], [pit(1.42), 1], [pit(2.62), 1], [pit(2.8), 0]])
  const crouch = keys(t, [[7.15, 0], [7.33, 1], [7.42, 0]])
  const sprint = t > RUNS && !leaping ? between(t, RUNS, RUNS + 0.15) : 0
  const atWheel = drillingWheel(t)
  const buzz = atWheel >= 0 ? Math.sin(t * 210) * 0.9 : 0
  // Steps come from distance covered, so the feet never slide.
  const step = (along - start) / SIZE / 25
  const walking = t < WALK[1] + 0.05 ? clamp((WALK[1] - t) / 0.15) : 0

  const hipY =
    -mix(19, 11, upright) + working * 2.5 + crouch * 3 - walking * Math.abs(Math.sin(step * Math.PI * 2)) -
    (sprint ? Math.abs(Math.sin(t * 22)) * 3 : 0)
  const lean =
    mix(0, -82, up) + working * 27 + crouch * 14 + sprint * 20 + (leaping ? Math.sin(jump * Math.PI) * 24 : 0) +
    walking * Math.sin(step * Math.PI * 4) * 1.2
  const turned = (x: number, y: number, by: number): Point => [
    x * Math.cos(by * TURN) - y * Math.sin(by * TURN),
    x * Math.sin(by * TURN) + y * Math.cos(by * TURN),
  ]
  const onBody = (x: number, y: number): Point => {
    const [a, b] = turned(x, y, lean)
    return [a, b + hipY]
  }
  const foot = (phase: number, reach = 8.2, high = 5): Point => {
    const p = ((phase % 1) + 1) % 1
    if (p < 0.62) return [mix(reach, -reach, p / 0.62), 0]
    const q = (p - 0.62) / 0.38
    return [mix(-reach, reach, smooth(q)), -Math.sin(q * Math.PI) * high]
  }
  const hindFoot = (k: number): Point => {
    if (sprint) return foot(t * 3.6 + k * 0.5, 11, 8)
    if (leaping) return [mix(-14, -2, jump) + k * 5, mix(-1, 4, jump) - k * 3]
    const [x, y] = foot(step + k * 0.5)
    const stood = k ? -3.5 : 2.5
    return [mix(x * walking + (k ? -4 : 1), stood * 1.5 + 1, upright), y * walking * (1 - upright)]
  }
  const foreFoot = (k: number): Point => {
    const [x, y] = foot(step + (k ? 0.75 : 0.25))
    return [26 + x * walking + (k ? -3 : 2), y * walking]
  }

  const shoulder = onBody(25, 4)
  const farShoulder = onBody(26, 2)
  const neck = onBody(31, -3)
  const nod = keys(t, [[5.5, 0], [5.62, 7], [5.8, 0], [6.7, 0], [10.35, 0], [10.47, 11], [10.62, 0], [10.74, 8], [10.88, 0]])
  const headTurn =
    walking * Math.sin(step * Math.PI * 4 + 1) * 2.5 + nod + working * 8 + (leaping ? -12 + jump * 14 : 0) + buzz * 1.2
  const mouth = turned(19, 8, headTurn).map((v, i) => v + neck[i]) as Point

  // The near hand: ground, mouth (it carries the drill in like a stick), ready, wheel.
  const ready: Point = [shoulder[0] + 13, shoulder[1] + 1]
  const towards = (from: Point, to: Point, u: number): Point => [mix(from[0], to[0], u), mix(from[1], to[1], u)]
  let hand = towards(foreFoot(0), [mouth[0] - 1, mouth[1]], between(t, 5.85, 6.2))
  hand = towards(hand, ready, between(t, 6.25, 6.5))
  let aim = keys(t, [[6.25, 0], [6.45, -70], [6.55, -70], [7.1, -790, easeInOut], [7.4, -720]])
  const hub = t > pit(0.59) && t < pit(2.03) ? 31 : -32
  let reach: Point = [(hub - along) / SIZE - 14.4, -16 / SIZE + 0.6]
  const far = Math.hypot(reach[0] - shoulder[0], reach[1] - shoulder[1])
  reach = towards(shoulder, reach, Math.min(1, 21 / far))
  hand = towards(hand, [reach[0] + buzz, reach[1] + buzz * 0.5], working > 0.5 ? 1 : working * 2)
  if (t > 9.4) {
    const show = between(t, 10.3, 10.5) - between(t, 11.1, 11.3)
    hand = [mix(ready[0] + 1, ready[0] + 4, show), mix(ready[1] + 2, ready[1] - 4, show)]
    aim = mix(-15, -78, show)
  }
  if (t > RUNS) {
    const u = between(t, RUNS, LEAPS)
    hand = towards(hand, [shoulder[0] + 22, shoulder[1] - 13], u)
    aim = mix(aim, -65, u)
  }
  const inMouth = t < 6.2
  const belly = onBody(14, 14)
  let farHand = towards(foreFoot(1), belly, upright)
  if (working > 0.3) farHand = towards(farHand, [hand[0] - 3, hand[1] + 5], working)
  if (leaping || sprint) farHand = [farShoulder[0] + 12, farShoulder[1] - 9]

  const drawn = (pen: Ink) => {
    const paw = ([x, y]: Point, flat: boolean) => pen.fill(flat ? oval(x + 1.6, y - 0.2, 4.6, 2.3) : oval(x, y, 2.7, 2.7))
    const leg = (from: Point, k: number, width: number) => {
      const to = hindFoot(k)
      pen.limb(from, [2.2, 0], to, width)
      paw(to, true)
    }
    const nearArm = () => {
      pen.limb(shoulder, [mix(-2, -1, upright), mix(0, 4, upright)], hand, mix(7, 6.2, upright))
      paw(hand, upright < 0.4)
    }
    const tool = () =>
      scoped(g, () => {
        g.translate(...(inMouth ? mouth : hand))
        if (!inMouth) g.rotate((aim % 360) * TURN)
        drill(pen)
      })
    leg(onBody(1, 3), 1, 8)
    pen.limb(farShoulder, upright < 0.5 ? [-1, 0] : [2, 4], farHand, 6.4)
    paw(farHand, upright < 0.4)
    scoped(g, () => {
      g.translate(0, hipY)
      g.rotate(lean * TURN)
      pen.fill(shape(BODY))
    })
    leg(onBody(0, 2), 0, 9)
    if (inMouth) {
      nearArm()
      tool()
    }
    scoped(g, () => {
      g.translate(...neck)
      g.rotate(headTurn * TURN)
      head(g, pen, blinking(t))
    })
    if (!inMouth) {
      tool()
      nearArm()
    }
  }

  onHill(along, () => {
    if (jump > 0.55) {
      // Dropping in behind the door.
      g.beginPath()
      g.rect(-300, -400, 700, 370)
      g.clip()
    }
    g.translate(0, -lift)
    const size = leaping ? mix(SIZE, SEATED, between(jump, 0.3, 1)) : SIZE
    g.scale(size, size)
    drawn(ink(g, true))
    drawn(ink(g, false))
  })
}

const CAR = 'M5 36V25q0-6 7-7l14-2Q38 3 48 3h20q10 0 22 13l18 3q10 2 10 10v7q0 2-3 2H8q-3 0-3-2Z'
const FRONT_WINDOW = 'M62 8h6q7 0 15 8H62Z'
const FRONT_WINDOW_AND_SILL = 'M62 8h6q7 0 15 8v.8H62Z'

function driver(g: G, t: number) {
  if (t < SITS) return
  const since = t - SITS
  scoped(g, () => {
    g.clip(shape(FRONT_WINDOW_AND_SILL))
    g.translate(66.2, 13.6 + Math.sin(since * 22) * Math.exp(-since * 5) * 1.6 + Math.sin(t * 19) * 0.12)
    g.rotate(Math.sin(t * 9) * 2 * TURN)
    g.scale(SEATED, SEATED)
    g.fillStyle = WHITE
    g.fill(shape('M-14 22V12Q-12 4-3 4L8 8V22Z'))
    head(g, ink(g, false), blinking(t))
  })
}

function car(g: G, t: number) {
  const along = carAlong(t)
  const turn =
    t >= pit(SPINS[1][0]) ? 1 - between(t, pit(SPINS[1][0]), pit(SPINS[1][1])) : between(t, pit(SPINS[0][0]), pit(SPINS[0][1]))
  const facing = Math.cos(turn * Math.PI)
  const raised = keys(t, [[PIT_START, 0], [pit(0.08), 1], [pit(2.75), 1], [PIT_END, 0]])
  const wheelHere = (front: number) => (facing < 0 ? 2 + front : front)
  const flat = (front: number) =>
    wheelState(wheelHere(front), t) !== 'worn' ? 0 : t > PIT_START ? 1 : between(t, GOES_FLAT[front], GOES_FLAT[front] + 0.4)
  const sag = [0, 1].map((front) => flat(front) * 3.2 * (1 - raised))
  const jack =
    raised * 7 + Math.sin(turn * Math.PI) * 7 +
    (t > PIT_END && t < PIT_END + 0.2 ? Math.sin(((t - PIT_END) / 0.2) * Math.PI) * 1.8 : 0)
  const busy = drillingWheel(t)
  const shake = busy >= 0 ? Math.sin(t * 400) * 0.8 : 0
  const settle = t > SITS ? Math.exp(-(t - SITS) * 5) * Math.sin((t - SITS) * 22) * 4 : 0
  const squat = t > DRIVES_OFF ? Math.min(1, (t - DRIVES_OFF) * 2) * Math.exp((DRIVES_OFF - t) * 0.9) * -2.6 : 0
  const idle = t > 10.75 ? Math.sin(t * 75) * 0.35 : 0
  const beam = t < 1.6 ? 1 : t < 10.85 ? 1 - between(t, 1.75, 1.9) : t < 10.95 || t > 11.02 ? 1 : 0.2

  scoped(g, () => {
    g.scale(Math.abs(facing) < 0.04 ? 0.04 : facing, 1)
    scoped(g, () => {
      g.translate(0, (sag[0] + sag[1]) / 2 - jack + Math.abs(shake) * 0.4 + settle + idle)
      g.translate(0, -12)
      g.rotate((sag[1] - sag[0]) / 63 + squat * TURN)
      g.translate(-62 + shake, -34)
      g.globalAlpha = 0.16 * beam
      g.fillStyle = SKY_BLUE
      g.fill(shape('M115 25 215 12v40l-100-20Z'))
      g.globalAlpha = 1
      g.fillStyle = WHITE
      g.fill(shape(CAR))
      g.fillStyle = NAVY
      g.fill(shape('M34 16q8-8 15-8h8v8Z'))
      g.fill(shape(FRONT_WINDOW))
      driver(g, t)
      disc(g, 30, 37, 10.4, NAVY)
      disc(g, 93, 37, 10.4, NAVY)
    })
    ;[-32, 31].forEach((x, front) => {
      const k = wheelHere(front)
      const state = wheelState(k, t)
      const drilled = busy === k
      scoped(g, () => {
        const squash = flat(front)
        g.translate(x, -9 - jack + squash * 1.6 * (1 - raised))
        if (state === 'off') {
          disc(g, 0, 0, 4.2, '#5c6f84')
          disc(g, 0, 0, 1.6, '#c2d3e6')
          return
        }
        if (squash) g.scale(1 + squash * 0.09 * (1 - raised * 0.6), 1 - squash * 0.16 * (1 - raised * 0.6))
        wheel(g, drilled ? t * 2600 : along * 5.73, state === 'worn' && squash > 0.5 ? WORN : SKY_BLUE)
      })
    })
  })

  GOES_FLAT.forEach((at, front) => {
    for (let n = 0; n < 6; n++) {
      const u = (t - at - n * 0.07) / 0.45
      if (u > 0 && u < 1) disc(g, [-32, 31][front] + (front ? 1 : -1) * (8 + u * 20 + n), -3 - u * (4 + n * 2), 1 + u * 3, WHITE, (1 - u) * 0.6)
    }
  })
  for (let n = 0; n < 22; n++) {
    const at = 10.75 + n * 0.13
    const u = (t - at) / 0.6
    if (u > 0 && u < 1) disc(g, carAlong(at) - along - 60 - u * 12, -10 - u * 9, 1.6 + u * 4, '#dfe7f0', (1 - u) * 0.5)
  }
  ;[[-27, 10.3], [36, 10.42]].forEach(([x, at]) => {
    const u = (t - at) / 0.4
    if (u <= 0 || u >= 1) return
    scoped(g, () => {
      g.translate(x, -15)
      g.rotate(u * 50 * TURN)
      g.scale(Math.sin(u * Math.PI) * 7, Math.sin(u * Math.PI) * 7)
      g.fillStyle = WHITE
      g.fill(shape('M0-1Q0 0 1 0Q0 0 0 1Q0 0-1 0Q0 0 0-1Z'))
    })
  })
}

function looseWheels(g: G, t: number, onHill: (along: number, draw: () => void) => void) {
  WHEEL_SPOT.forEach((spot, k) => {
    // The new one flies in from the side.
    const from = pit(WHEEL_STARTS[k] + 0.1)
    const u = (t - from) / (onAt(k) - from)
    if (u > 0 && u < 1) {
      const left = spot < 0
      onHill(mix(left ? -150 : 120, spot, u), () => {
        g.translate(0, -mix(40, 16, u) - 100 * u * (1 - u))
        wheel(g, (left ? 1 : -1) * t * 3000, SKY_BLUE, WHITE)
      })
    }
    // The old one goes up, and comes down flat on the stack.
    const top = k * 7.2
    if (t < offAt(k)) return
    if (t < LANDS[k]) {
      const start = secondsAt(offAt(k))
      const v = (secondsAt(t) - start) / (secondsAt(LANDS[k]) - start)
      const lying = between(v, 0.72, 1)
      onHill(mix(spot, STACK, v), () => {
        g.translate(0, -(mix(16, top + 3.6, v) + 4 * TOSS_HEIGHT[k] * v * (1 - v)))
        g.scale(1 + lying * 0.05, 1 - lying * 0.64)
        wheel(g, -t * 900 * (1 - lying * 0.8), WORN, '#8ea2b6')
      })
      return
    }
    const since = t - LANDS[k]
    const tall = 1 - Math.exp(-since * 9) * Math.cos(since * 32) * 0.35
    const bump = LANDS.slice(k + 1).reduce((sum, at) => sum + (t > at ? Math.exp((at - t) * 10) * Math.cos((t - at) * 32) * 1.1 : 0), 0)
    onHill(STACK + [0, 1.3, -1, 0.6][k], () => {
      g.translate(0, -top + bump * (k + 1) * 0.4)
      g.scale(2 - tall, tall)
      const tire = shape('M-7.5-7.2h15q3 0 3 3v1q0 3-3 3h-15q-3 0-3-3v-1q0-3 3-3Z')
      g.fillStyle = '#4a5f77'
      g.fill(tire)
      g.strokeStyle = '#8ea2b6'
      g.lineWidth = 0.8
      g.stroke(tire)
      for (let x = -6; x <= 6; x += 3) line(g, [[x, -5.6], [x, -1.8]], NAVY, 1.1)
    })
  })
}

const DUST: [at: number, along: number, way: number][] = [
  [7.4, BESIDE, -1],
  [pit(0.56), -71, -1],
  [pit(2), 0, 1],
  [pit(2.82), BESIDE + 6, -1],
  [11.5, BESIDE, -1],
  [11.88, -54, -1],
  [LANDS[0], STACK, 0],
]
function dust(g: G, t: number, onHill: (along: number, draw: () => void) => void) {
  for (const [at, along, way] of DUST) {
    const u = (t - at) / 0.4
    if (u <= 0 || u >= 1) continue
    for (let n = 0; n < 5; n++) {
      onHill(along + (way ? way * (n * 3 + u * (6 + n * 4)) : (n - 2) * 12 * u), () =>
        disc(g, 0, -2 - u * n * 2.2, 1.5 + u * (2 + n * 0.5), WHITE, (1 - u) * 0.55),
      )
    }
  }
}

const LETTER_Z = 'M1.6 0V-3.9L11.7-17.1H2V-21.6H18V-17.7L7.9-4.5H18.2V0Z'
function captions(g: G, t: number, onHill: (along: number, draw: () => void) => void) {
  WHEEL_STARTS.forEach((s, k) => {
    const from = pit(s)
    const to = pit(s + WHEEL_SECONDS)
    if (t < from || t >= to + 0.07) return
    const busy = drillingWheel(t) === k
    const leaving = clamp((t - to) / 0.07)
    const left = WHEEL_SPOT[k] < 0
    const jitter = busy ? 1.3 : 0.2
    onHill(left ? -34 : 13, () => {
      g.translate(Math.sin(t * 390) * jitter, (left ? -92 : -94) + Math.sin(t * 433) * jitter)
      g.rotate((left ? -9 : 8) * TURN)
      const size = (1 + leaving * 0.25) * (busy ? 1.08 : 1)
      g.scale(size, size)
      g.globalAlpha = 1 - leaving
      g.fillStyle = AMBER
      const letters = Math.min(4, 1 + Math.floor(((t - from) * PIT_SECONDS) / (PIT_END - PIT_START) / 0.08))
      g.translate(-41, 0)
      for (let i = 0; i < letters; i++) {
        g.fill(shape(LETTER_Z))
        g.translate(20.6, 0)
      }
    })
    if (!busy) return
    onHill(WHEEL_SPOT[k], () => {
      const flick = Math.floor(t * 50)
      for (let i = 0; i < 9; i++) {
        const a = (i * 40 + flick * 17) * TURN
        const r = 12 + ((i * 7 + flick * 5) % 5)
        line(
          g,
          [[r * Math.cos(a), r * Math.sin(a) - 16], [(r + 5) * Math.cos(a), (r + 5) * Math.sin(a) - 16]],
          i % 2 ? '#ffe2a8' : AMBER,
          1.7,
        )
      }
    })
  })
}

function logo(g: G, t: number, width: number, height: number) {
  const shown = 1 - between(t, 2.6, 3.6) + between(t, 13.7, 14.6)
  if (shown <= 0) return
  const drawnRing = between(t, 0.1, 1.05, easeInOut)
  const drawnRoad = between(t, 0.75, 1.3, easeOut)
  const word = between(t, 0.5, 1.15, easeOut)
  scoped(g, () => {
    g.globalAlpha = shown
    g.strokeStyle = WHITE
    g.lineCap = 'round'
    const ring = Math.min(132, height * 0.16)
    scoped(g, () => {
      g.translate(width / 2 - ring / 2, height * 0.232)
      g.scale(ring / 22, ring / 22)
      if (drawnRing > 0.01) {
        g.lineWidth = 2.6
        g.beginPath()
        g.arc(11, 11, 9, -Math.PI / 2, -Math.PI / 2 + drawnRing * Math.PI * 2)
        g.stroke()
      }
      if (drawnRoad > 0.02) {
        g.lineWidth = 2.2
        g.setLineDash([10 * drawnRoad, 40])
        g.stroke(shape('M6.5 12.5c2-3.5 7-3.5 9-1'))
        g.setLineDash([])
      }
    })
    const em = Math.min(34, height * 0.046)
    g.globalAlpha = shown * word
    g.translate(width / 2 - em * 2.2556, height * 0.424 + 8 - 8 * word)
    g.scale(em / 100, em / 100)
    g.fillStyle = WHITE
    g.fill(shape(WORD_PATH))
  })
}

/** One frame, `width` by `height` in CSS px. `roadShift` lines the dashes up
 *  with the loading screen's, which are moving when this takes over. */
export function drawPitStop(g: G, width: number, height: number, t: number, roadShift = 0, dark = false): void {
  const [hill, road] = GROUND[dark ? 'dark' : 'light']
  const radius = width * 2.08
  const crest = height * 0.664
  const phones = width / 390 // how much of the pit stop fits across
  const start = -(width / 2 + 59)
  const onHill = (along: number, draw: () => void) =>
    scoped(g, () => {
      g.translate(width / 2, crest + radius)
      g.rotate(along / radius)
      g.translate(0, -radius)
      draw()
    })

  g.fillStyle = NAVY
  g.fillRect(0, 0, width, height)
  scoped(g, () => {
    // Push in for the pit stop, closer on the driver, and back out.
    const near = keys(t, [[3.7, 0], [5.4, 1], [13.35, 1], [14.5, 0]])
    const driverShot = keys(t, [[12.1, 0], [12.75, 1], [13.35, 1], [14.2, 0]])
    const zoom = mix(1, 1.84 * phones, near) + driverShot * 1.05 * phones * near
    const gone = carAlong(t)
    const focusX = width / 2 + near * (-32 + (t > DRIVES_OFF ? mix(Math.min(20, gone * 0.4), gone + 38, driverShot) : 0))
    g.translate(width / 2, height * mix(0.5, 0.535, near))
    g.scale(zoom, zoom)
    g.translate(-focusX, -mix(height / 2, crest - 52, near))

    logo(g, t, width, height)
    disc(g, width / 2, crest + radius, radius, hill)
    g.strokeStyle = road
    g.lineWidth = 4
    g.lineCap = 'butt'
    g.setLineDash([30, 24])
    g.lineDashOffset = roadShift
    g.beginPath()
    g.arc(width / 2, crest + radius, width * 2.024, 0, Math.PI * 2)
    g.stroke()
    g.setLineDash([])

    dust(g, t, onHill)
    onHill(carAlong(t), () => car(g, t))
    looseWheels(g, t, onHill)
    capybara(g, t, start, onHill)
    captions(g, t, onHill)
  })
}

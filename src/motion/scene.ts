// The Coast scene: the ring logo in a navy sky, over a car on a hill. The
// loading screen and the sign-in screen are the same drawing, so opening the
// app can move from one to the other without a cut.
//
// vite.config.ts writes the loading screen into index.html from here, so it
// shows before the app's own code and styles have arrived. Import nothing here
// that isn't as self-contained as this file. Sizes are in vw where the shape has to fit any screen: the hill
// is a circle of radius 208vw, 6vw tall at the screen's edges. The hill and
// road colors match --bg in styles/theme.css, light and dark.

import { THEME_SCRIPT } from './theme'

export const RING = `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="11" cy="11" r="9" stroke-width="2.6" stroke-linecap="round" pathLength="1" stroke-dasharray="1" transform="rotate(-90 11 11)"/><path d="M6.5 12.5c2-3.5 7-3.5 9-1" stroke-width="2.2" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/></svg>`

/** COAST in Overpass 800 with the header's letter spacing, as a drawing: the
 *  font may not have arrived yet. The box is the header text's box exactly
 *  (letter space after the T included), so one can land on the other. */
export const WORD_PATH =
  'M34.7 89.4Q26.5 89.4 20.8 86.2Q15.2 83.1 11.7 77.8Q8.2 72.6 6.7 66.2Q5.2 59.9 5.2 53.3Q5.2 47.2 6.8 40.9Q8.3 34.5 11.8 29.1Q15.2 23.7 20.9 20.4Q26.6 17.1 34.7 17.1Q41.4 17.1 46.4 19.5Q51.5 21.8 54.8 25.5Q58.2 29.3 59.9 33.4L47.1 39.2Q45.4 36.6 43.6 34.8Q41.9 32.9 39.7 31.9Q37.6 30.9 34.7 30.9Q30.6 30.9 27.8 33Q25 35 23.3 38.4Q21.6 41.7 20.9 45.6Q20.1 49.6 20.1 53.3Q20.1 57.2 21 61.2Q21.8 65.1 23.6 68.4Q25.3 71.6 28.1 73.6Q30.9 75.6 34.7 75.6Q38.7 75.6 41.7 73Q44.6 70.5 47 66.6L60.1 71.5Q57.7 76.7 54.2 80.7Q50.7 84.8 45.9 87.1Q41.1 89.4 34.7 89.4ZM129.6 89.5Q121.2 89.5 115.3 86.3Q109.4 83.2 105.8 77.9Q102.1 72.6 100.5 66.2Q98.8 59.8 98.8 53.3Q98.8 46.8 100.5 40.4Q102.1 34 105.8 28.7Q109.4 23.5 115.3 20.3Q121.2 17.1 129.6 17.1Q138.1 17.1 143.9 20.3Q149.8 23.5 153.4 28.7Q157.1 34 158.7 40.4Q160.3 46.8 160.3 53.3Q160.3 59.8 158.7 66.2Q157.1 72.6 153.4 77.9Q149.8 83.2 143.9 86.3Q138.1 89.5 129.6 89.5ZM129.6 75.6Q134 75.6 137 73.6Q140.1 71.5 141.9 68.1Q143.8 64.8 144.6 60.9Q145.4 57 145.4 53.3Q145.4 49.4 144.6 45.5Q143.8 41.5 142 38.2Q140.2 34.9 137.1 32.9Q134.1 30.9 129.6 30.9Q125.1 30.9 122 33Q119 35.1 117.2 38.4Q115.3 41.8 114.5 45.7Q113.7 49.7 113.7 53.3Q113.7 57.2 114.5 61.1Q115.3 65 117.2 68.3Q119.1 71.6 122.1 73.6Q125.2 75.6 129.6 75.6ZM197.9 88.3 225.2 18.3H238.9L266.2 88.3H250.6L245.2 74.3H218.8L213.5 88.3ZM223.6 61H240.4L234 44.7Q233.7 43.9 233.3 42.9Q232.9 42 232.6 41Q232.2 40 232 39.2Q231.7 40 231.4 41Q231 42 230.6 42.9Q230.2 43.9 229.9 44.7ZM329.9 89.5Q323.2 89.5 317.7 87.1Q312.2 84.7 308.3 80.3Q304.4 75.8 302.3 69.7L315.2 64.8Q317.5 69.7 321.4 72.8Q325.4 76 330.2 76Q335.2 76 338.2 74Q341.2 72 341.2 68.2Q341.2 65.6 339.5 63.9Q337.8 62.2 334.7 60.9Q331.6 59.6 327.7 58.3Q323.8 57 319.8 55.4Q315.8 53.9 312.5 51.5Q309.1 49.2 307.1 45.5Q305.1 41.9 305.1 36.6Q305.1 31.3 307.9 26.8Q310.7 22.4 316.1 19.8Q321.4 17.1 329.1 17.1Q335.4 17.1 340.3 19.3Q345.2 21.6 348.4 25.4Q351.6 29.2 352.9 33.9L340.1 38.2Q338.6 35 335.9 32.8Q333.2 30.7 328.4 30.7Q324.1 30.7 321.7 32.2Q319.4 33.8 319.4 36.8Q319.4 38.8 321 40.1Q322.6 41.5 325.3 42.6Q328.1 43.7 331.7 45Q336 46.4 340.2 48.2Q344.5 49.9 348 52.5Q351.4 55 353.5 58.8Q355.6 62.6 355.6 68.2Q355.6 75 352.2 79.7Q348.8 84.5 343 87Q337.1 89.5 329.9 89.5ZM413.5 88.3V32.1H393.5V18.3H448V32.1H427.9V88.3Z'
const WORD = `<svg viewBox="0 0 481.2 126.6" fill="currentColor" aria-hidden="true"><path d="${WORD_PATH}"/></svg>`

// The hill is one round box, never a drawn top on a plain box: Samsung's browser
// recolors drawings and boxes differently, which cut the hill in two.
const HILL = `<div class="sc-hill"></div><svg class="sc-road" viewBox="0 0 100 13" aria-hidden="true"><circle cx="50" cy="208" r="202.4" vector-effect="non-scaling-stroke"/></svg>`

const CAR = `<div class="sc-car"><div class="sc-car-in"><svg viewBox="0 0 124 48" aria-hidden="true"><path fill="#9cc3f0" opacity=".16" d="M115 25 215 12v40l-100-20Z"/><path fill="#fff" d="M5 36V25q0-6 7-7l14-2Q38 3 48 3h20q10 0 22 13l18 3q10 2 10 10v7q0 2-3 2H8q-3 0-3-2Z"/><path fill="#0f2a44" d="M34 16q8-8 15-8h8v8Zm28-8h6q7 0 15 8H62Z"/><g fill="#0f2a44"><circle cx="30" cy="37" r="10"/><circle cx="93" cy="37" r="10"/></g><g fill="#9cc3f0"><circle cx="30" cy="37" r="7"/><circle cx="93" cy="37" r="7"/></g></svg></div></div>`

export const SCENE = `<div class="sc-sky"></div><div class="sc-ring">${RING}</div><div class="sc-word">${WORD}</div>${HILL}${CAR}`

export const SCENE_CSS = `
:root{color-scheme:only light}
:root[data-theme=dark]{color-scheme:dark}
.sc{--crest:66.4%;--hill:#efefea;--road:rgba(35,39,43,.2);position:absolute;inset:0;overflow:hidden;color:#fff}
.sc-sky{position:absolute;inset:0;background:#0f2a44;transform-origin:0 0}
.sc-ring{--ring:min(132px,16vh);position:absolute;top:23.2%;left:calc(50% - var(--ring)/2);width:var(--ring);height:var(--ring);transform-origin:0 0}
.sc-word{--em:min(34px,4.6vh);position:absolute;top:42.4%;left:calc(50% - var(--em)*2.2556);width:calc(var(--em)*4.812);height:calc(var(--em)*1.266);transform-origin:0 0}
.sc svg{display:block;width:100%;height:100%;overflow:visible}
.sc-hill{position:absolute;left:0;right:0;top:var(--crest);height:150vh;overflow:hidden}
.sc-hill::after{content:'';position:absolute;left:-158vw;top:0;width:416vw;height:416vw;border-radius:50%;background:var(--hill)}
.sc .sc-road{position:absolute;left:0;top:var(--crest);height:13vw;fill:none;stroke:var(--road);stroke-width:4px;stroke-dasharray:30 24;overflow:hidden}
.sc-car{position:absolute;left:50%;top:var(--crest);width:0;height:0}
.sc-car-in{transform-origin:0 208vw}
.sc-car svg{position:absolute;left:-62px;top:-46px;width:124px;height:48px}
:root[data-theme=dark] .sc{--hill:#141618;--road:rgba(240,241,243,.3)}
`

// The entrance. It plays out in full on a fresh open (HOLD_MS in splash.ts):
// keep the two in step.
const SPLASH_CSS = `
#splash{position:fixed;inset:0;z-index:100}
.sc-slow{position:absolute;left:24px;right:24px;top:calc(var(--crest) + 12vw + 24px);margin:0;text-align:center;font:400 16px/1.45 Overpass,system-ui,sans-serif;color:#5a6167;animation:sc-show .3s 8s both}
@keyframes sc-show{from{opacity:0;visibility:hidden}}
:root[data-theme=dark] .sc-slow{color:#c1c5ca}
@media (prefers-reduced-motion:no-preference){
#splash .sc-ring circle{animation:sc-draw .85s cubic-bezier(.4,0,.2,1) both}
#splash .sc-ring path{animation:sc-draw .5s .55s cubic-bezier(.22,.61,.36,1) both,sc-show .2s .6s linear both}
#splash .sc-word svg{animation:sc-rise .55s .4s cubic-bezier(.22,.61,.36,1) both}
#splash .sc-car-in{animation:sc-coast 1.35s cubic-bezier(.16,.7,.3,1) both}
.sc.is-entering .sc-car-in{animation:sc-coast .68s cubic-bezier(.16,.7,.3,1) both}
#splash .sc-road circle{animation:sc-road 1.7s 1.6s linear infinite}
@keyframes sc-draw{from{stroke-dashoffset:1}}
@keyframes sc-rise{from{opacity:0;transform:translateY(8px)}}
@keyframes sc-coast{from{transform:rotate(-19deg)}}
@keyframes sc-road{to{stroke-dashoffset:54px}}
}
`

export const SPLASH_HEAD = `<script>${THEME_SCRIPT}</script><style>${(SCENE_CSS + SPLASH_CSS).replace(/\n/g, '')}</style>`
export const SPLASH_BODY = `<div id="splash" class="sc" role="status" aria-label="Opening Coast">${SCENE}<p class="sc-slow">Still opening. If this stays, close Coast and open it again.</p></div>`

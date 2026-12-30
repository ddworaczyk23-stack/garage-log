import { useState } from 'preact/hooks'
import { setThemeChoice, themeChoice, type ThemeChoice } from '../motion/theme'

const CHOICES: [ThemeChoice, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]

/** Settings card: follow the device, or always light or dark. */
export function ThemeCard() {
  const [choice, setChoice] = useState(themeChoice)
  return (
    <div class="card box settings-theme">
      <div class="box-head"><h3>Theme</h3></div>
      <div class="box-body">
        <div class="seg" role="group" aria-label="Theme">
          {CHOICES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              class={`seg-btn${choice === value ? ' is-active' : ''}`}
              aria-pressed={choice === value}
              onClick={() => {
                setThemeChoice(value)
                setChoice(value)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p class="muted small">Auto follows this device’s light or dark setting.</p>
        {/SamsungBrowser/.test(navigator.userAgent) && <SamsungColors />}
      </div>
    </div>
  )
}

/** Samsung's browser repaints pages when it is in dark mode, and a page can't
 *  stop it or tell that it happened. Only this switch on the phone helps
 *  (worked on a real Galaxy, 2026-12-30). */
function SamsungColors() {
  return (
    <details class="settings-samsung small">
      <summary>Colors look wrong?</summary>
      <p class="muted">Samsung’s browser can change Coast’s colors, even with Light picked. To turn that off:</p>
      <ol>
        <li>Open the Samsung Internet app, then its menu, then Settings.</li>
        <li>Tap “Webpage view and scrolling”, then “Dark mode”.</li>
        <li>Turn off “Force dark mode for web content”.</li>
        <li>Close Coast fully and open it again.</li>
      </ol>
      <p class="muted">The names can vary a little by version.</p>
    </details>
  )
}

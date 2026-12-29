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
      </div>
    </div>
  )
}

import type { ComponentChildren } from 'preact'

// How to add Coast to a Home Screen, as pictures of what to look for.
// iPhone follows iOS 26 Safari, where Share sits behind the three dots; older iPhones
// and other tab layouts show Share right away, so step 1 says it can be skipped.

const Icon = ({ children }: { children: ComponentChildren }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    {children}
  </svg>
)

type Step = { picture: ComponentChildren; text: ComponentChildren; hint?: string }

const OPEN_COAST = {
  picture: <img src="./icons/apple-touch-icon.png" alt="" width="44" height="44" />,
  text: <>Open <b>Coast</b> from your Home Screen</>,
}

const ADD_PICTURE = (
  <Icon>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </Icon>
)

const IPHONE: Step[] = [
  {
    picture: (
      <Icon>
        <g fill="currentColor" stroke="none">
          <circle cx="5.5" cy="12" r="1.9" />
          <circle cx="12" cy="12" r="1.9" />
          <circle cx="18.5" cy="12" r="1.9" />
        </g>
      </Icon>
    ),
    text: <>Tap the <b>three dots</b> by the address bar</>,
    hint: 'No dots? Go to step 2.',
  },
  {
    picture: (
      <Icon>
        <path d="M12 15V3M8 6.8 12 3l4 3.8" />
        <path d="M8.5 10H6.8A1.8 1.8 0 0 0 5 11.8v7.4A1.8 1.8 0 0 0 6.8 21h10.4a1.8 1.8 0 0 0 1.8-1.8v-7.4a1.8 1.8 0 0 0-1.8-1.8h-1.7" />
      </Icon>
    ),
    text: <>Tap <b>Share</b></>,
  },
  {
    picture: ADD_PICTURE,
    text: <>Scroll down and tap <b>Add to Home Screen</b></>,
  },
  {
    picture: <span class="install-add">Add</span>,
    text: <>Tap <b>Add</b></>,
    hint: 'Leave “Open as Web App” on if you see it.',
  },
  OPEN_COAST,
]

// Chrome's own words. Samsung Internet has the same item in its own menu.
const ANDROID: Step[] = [
  {
    picture: (
      <Icon>
        <g fill="currentColor" stroke="none">
          <circle cx="12" cy="5.5" r="1.9" />
          <circle cx="12" cy="12" r="1.9" />
          <circle cx="12" cy="18.5" r="1.9" />
        </g>
      </Icon>
    ),
    text: <>Tap the <b>three dots</b> by the address bar</>,
    hint: 'Samsung Internet: tap the menu at the bottom.',
  },
  {
    picture: ADD_PICTURE,
    text: <>Tap <b>Add to Home screen</b></>,
    hint: 'Not there? Open this page in Chrome.',
  },
  {
    picture: <span class="install-add">Install</span>,
    text: <>Tap <b>Install</b></>,
    hint: 'Some phones say “Add”.',
  },
  { ...OPEN_COAST, hint: 'Can’t see it? Look in your list of apps.' },
]

export function InstallGuide({ phone = 'iphone' }: { phone?: 'iphone' | 'android' }) {
  return (
    <ol class="install-steps">
      {(phone === 'android' ? ANDROID : IPHONE).map((step, i) => (
        <li key={i}>
          <span class="install-picture" aria-hidden="true">{step.picture}</span>
          <span>
            <span class="install-text">{i + 1}. {step.text}</span>
            {step.hint && <span class="muted small install-hint">{step.hint}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

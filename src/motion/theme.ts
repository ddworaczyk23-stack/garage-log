// Light or dark. Auto (the default) follows the phone, also while Coast is
// open; Settings, Theme can pin it. The answer sits on <html data-theme>, which
// styles/app.css and motion/scene.ts read. Remembered per device.
//
// vite.config.ts writes THEME_SCRIPT into index.html, so the very first frame
// is already right. Keep this file free of imports.

export type ThemeChoice = 'auto' | 'light' | 'dark'

const KEY = 'coast-theme'

/** The only place that decides: it runs before the page is drawn, when the
 *  phone's setting changes, and when a choice is made in Settings. It also
 *  colors the phone's status bar to match --frame. */
export const THEME_SCRIPT = `(function(){var m=matchMedia('(prefers-color-scheme: dark)');function a(){var c;try{c=localStorage.getItem('${KEY}')}catch(e){}var t=c==='light'||c==='dark'?c:m.matches?'dark':'light';document.documentElement.dataset.theme=t;var s=document.querySelector('meta[name=theme-color]');if(s)s.content=t==='dark'?'#0a0b0c':'#0f2a44'}a();m.addEventListener('change',a);addEventListener('${KEY}',a)})()`

export function themeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    // Private browsing can refuse storage: the choice just doesn't stick.
  }
  dispatchEvent(new Event(KEY))
}

export const isDark = (): boolean => document.documentElement.dataset.theme === 'dark'

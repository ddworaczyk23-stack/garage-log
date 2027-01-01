import { Component, type ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { RingCheck } from './motion/RingCheck'
import { foldAway, useLeave } from '../motion/leave'
import { createSheetDrag, glideHeight } from '../motion/sheetMotion'

// Small shared presentational primitives introduced in Milestone 9 so loading,
// empty, and destructive-action UI look and behave the same everywhere. No data
// logic lives here.

/** Put a screen reader (and Tab) at the top of what just changed on this page. */
export function focusPageTitle() {
  document.querySelector<HTMLElement>('.app-main .page-title')?.focus({ preventScroll: true })
}

/** Shared editorial page masthead used by every primary destination. */
export function PageHeader({
  eyebrow,
  title,
  meta,
  prefix,
  children,
  class: className = '',
}: {
  eyebrow?: ComponentChildren
  title: ComponentChildren
  meta?: ComponentChildren
  /** Optional content that belongs at the top of the shared navy title band. */
  prefix?: ComponentChildren
  children?: ComponentChildren
  class?: string
}) {
  // The browser's title names the page, so history and tabs can be told apart.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const name = heading.current?.innerText.trim().replace(/\.$/, '')
    document.title = name && location.hash.length > 2 ? `${name} · Coast` : 'Coast'
  })
  return (
    <header class={`page-header${className ? ` ${className}` : ''}`}>
      {prefix}
      {eyebrow && <span class="eyebrow">{eyebrow}</span>}
      <div class="page-header-row">
        <h2 class="page-title" ref={heading} tabIndex={-1}>{title}</h2>
        {meta && <div class="page-header-meta">{meta}</div>}
      </div>
      {children}
      <hr class="rule-double" />
    </header>
  )
}

/** Consistent loading indicator (spinner + polite live-region text). */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p class="loading" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true" />
      {label}
    </p>
  )
}

/** Rows a long history list shows before "Show all". */
const LIST_CAP = 25

/**
 * A `.list` that draws only its first rows until asked for the rest. Closed
 * folds still render their content, so an uncapped history slowed the whole
 * car page even when nobody had opened it.
 */
export function CappedList<T>({ items, render }: { items: T[]; render: (item: T) => ComponentChildren }) {
  const [all, setAll] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  // The button goes away when used, so move focus to the first new row.
  useEffect(() => {
    if (!all) return
    const row = listRef.current?.children[LIST_CAP] as HTMLElement | undefined
    row?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
  }, [all])
  return (
    <>
      <ul class="list" ref={listRef}>
        {(all ? items : items.slice(0, LIST_CAP)).map(render)}
      </ul>
      {!all && items.length > LIST_CAP && (
        <button type="button" class="btn btn-secondary list-show-all" onClick={() => setAll(true)}>
          Show all {items.length}
        </button>
      )}
    </>
  )
}

/** Brief, non-blocking confirmation announced to assistive technology. */
export function Toast({
  message,
  onDismiss,
  duration = 3600,
}: {
  message: string
  onDismiss: () => void
  duration?: number
}) {
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss

  useEffect(() => {
    if (!message) return
    const id = window.setTimeout(() => dismissRef.current(), duration)
    return () => window.clearTimeout(id)
  }, [message, duration])

  return (
    <>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {message}
      </span>
      {message && <ToastBubble key={message}>{message}</ToastBubble>}
    </>
  )
}

function ToastBubble({ children }: { children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null)
  useLeave(ref, 'is-leaving')
  return (
    <div class="toast" aria-hidden="true" ref={ref}>
      <RingCheck on arriving />
      <span>{children}</span>
    </div>
  )
}

/**
 * The phone's Back button (or a swipe back) closes a popup instead of leaving
 * the page under it. Adds one history entry while the popup is open. Return
 * true from `onBack` to stay open, so the next Back lands here again.
 */
export function useBackCloses(onBack: () => boolean | void) {
  const latest = useRef(onBack)
  latest.current = onBack
  useEffect(() => {
    const id = `popup-${Date.now()}-${Math.random()}`
    const mark = () => history.pushState({ ...history.state, popup: id }, '')
    const isOurs = () => history.state?.popup === id
    mark()
    const onPop = () => {
      if (!isOurs() && latest.current()) mark()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (isOurs()) history.back()
    }
  }, [])
}

/**
 * Bottom sheet for logging. A modal <dialog>, so it sits above the tab bar,
 * traps focus and closes on Escape for free. Also closes on a tap on the
 * scrim, the ✕, or a downward swipe (anywhere, once the form is at its top).
 * Centered card on desktop.
 *
 * Once something inside has been typed or picked, every one of those asks
 * first ("Keep editing" / "Discard"). Saving unmounts the sheet from the
 * parent and never asks.
 */
export function Sheet({
  eyebrow,
  title,
  onClose,
  children,
}: {
  eyebrow?: ComponentChildren
  title: ComponentChildren
  onClose: () => void
  children: ComponentChildren
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const closing = useRef(false)
  const closeTurn = useRef(0)
  /** Closing because of Back: its history entry is used up, so it must go. */
  const goneBack = useRef(false)
  // A save unmounts at once from the parent; a copy slides away in its place.
  useLeave(ref, 'is-leaving', closing)
  const edited = useRef(false)
  const [asking, setAsking] = useState(false)
  const keepRef = useRef<HTMLButtonElement>(null)

  // Every way out except Save lands here.
  function requestClose() {
    if (closing.current) return
    if (!edited.current) {
      close()
      return
    }
    // A swipe may have left the panel part way down.
    ref.current?.style.removeProperty('--sheet-scrim')
    if (ref.current) ref.current.style.transform = ''
    setAsking(true)
  }

  useBackCloses(() => {
    requestClose()
    goneBack.current = closing.current
    return edited.current && !closing.current
  })

  // Focusing the button also puts the phone's keyboard away, so the question
  // at the bottom of the sheet can be seen.
  useEffect(() => {
    if (asking) keepRef.current?.focus()
  }, [asking])

  // Slide down (desktop: shrink and fade) first, THEN unmount. A save unmounts
  // at once from the parent.
  function close() {
    const dialog = ref.current
    if (closing.current) return
    closing.current = true
    if (!dialog || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose()
      return
    }
    const turn = ++closeTurn.current
    const finish = () => {
      if (turn !== closeTurn.current) return // closed already, or caught again
      closeTurn.current++
      onClose()
    }
    // Only the panel's own slide/fade, not the scrim's (::backdrop reports here too).
    dialog.addEventListener('transitionend', (e) => {
      if (e.target === dialog && !e.pseudoElement) finish()
    })
    window.setTimeout(finish, 450)
    // From wherever a swipe left it, on down and away.
    dialog.style.transform = ''
    dialog.style.removeProperty('--sheet-scrim')
    dialog.classList.remove('is-in')
  }
  const closeRef = useRef(requestClose)
  closeRef.current = requestClose
  const [drag] = useState(() =>
    createSheetDrag({
      sheet: () => ref.current,
      close: () => closeRef.current(),
      onGrab: () => {
        // Caught on its way out: it stays, wherever the finger puts it.
        if (goneBack.current) return false
        closing.current = false
        closeTurn.current++
        return true
      },
      leaving: () => closing.current,
    }),
  )
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => (bodyRef.current ? drag.content(bodyRef.current) : undefined), [])

  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    // Slide in a frame later, once the dialog has been laid out at the bottom.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => dialog?.classList.add('is-in'))
    })
    const root = document.documentElement
    root.classList.add('sheet-open')
    const stopGlide = dialog ? glideHeight(dialog) : undefined
    return () => {
      stopGlide?.()
      cancelAnimationFrame(frame)
      root.classList.remove('sheet-open')
      // Back to the button that opened it. The + Log menu is gone by now, so
      // its own button stands in.
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return
        const back = opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener : document.querySelector<HTMLElement>('[data-sheet-home]')
        back?.focus({ preventScroll: true })
      })
    }
  }, [])

  return (
    <dialog
      ref={ref}
      class="sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Backing out of the photo picker sends the same event from its input.
        if (e.target !== ref.current) return
        e.preventDefault()
        requestClose()
      }}
      onClose={() => {
        // Chrome closes a dialog on a second Escape without asking.
        if (closing.current) return
        if (edited.current) ref.current?.showModal()
        requestClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) requestClose()
      }}
    >
      <div class="sheet-panel">
        <div class="sheet-drag" {...drag.header}>
          <span class="sheet-grab" aria-hidden="true" />
          <header class="sheet-head">
            <div>
              {eyebrow && <span class="sheet-eyebrow">{eyebrow}</span>}
              <h2 class="sheet-title" id={titleId}>
                {title}
              </h2>
            </div>
            <button type="button" class="sheet-close" aria-label="Close" onClick={requestClose}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
        </div>
        <div
          class="sheet-body"
          ref={bodyRef}
          inert={asking}
          onInput={() => {
            edited.current = true
          }}
          onChange={() => {
            edited.current = true
          }}
          onClick={(e) => {
            if ((e.target as Element).closest('[data-edits]')) edited.current = true
          }}
        >
          {children}
        </div>
        {asking && (
          <div class="sheet-ask" role="alertdialog" aria-labelledby={`${titleId}-ask`}>
            <p id={`${titleId}-ask`}>Discard what you entered?</p>
            <button type="button" class="btn btn-secondary" onClick={close}>
              Discard
            </button>
            <button type="button" class="btn" ref={keepRef} onClick={() => setAsking(false)}>
              Keep editing
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}

/** One shimmering placeholder block. Compose into page-shaped skeletons. */
export function Skel({ class: className = '', style }: { class?: string; style?: string }) {
  return <span class={`skel ${className}`} style={style} aria-hidden="true" />
}

/**
 * Generic page skeleton for routes with no bespoke shape — a title bar plus
 * a few list rows. Used as the fallback so every `<Loading/>` full-page spot
 * still reads as "content is coming" instead of a bare spinner, without
 * hand-building a layout per page.
 */
export function SkeletonPage({ rows = 4 }: { rows?: number }) {
  return (
    <section class="page" role="status" aria-live="polite" aria-label="Loading">
      <Skel class="skel-title" />
      <div class="skel-list">
        {Array.from({ length: rows }, (_, i) => (
          <Skel key={i} class="skel-row" />
        ))}
      </div>
    </section>
  )
}

/**
 * Styled tooltip for icon-only controls. Wraps a single focusable child and
 * shows `label` on hover/focus via CSS only (no JS, no library) — see
 * `.tooltip` in feedback.css. `hover`-media-gated so it's inert on touch, where
 * there's no hover to trigger it; the child's own `aria-label`/`title` stays
 * the accessible name.
 */
export function Tooltip({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <span class="tooltip" data-tip={label}>
      {children}
    </span>
  )
}

/**
 * A small circled "?" that reveals an explanatory sentence — for the
 * "how does this number work" context that's too long for a hover-only
 * `Tooltip` and doesn't need to sit inline as permanent body text. Hover or
 * focus opens it on desktop (CSS `:hover`/`:focus-within`); a click toggles
 * it open/closed on any device, since touch has no hover. Closes on outside
 * click or Escape.
 */
export function InfoTip({ label = 'More info', children }: { label?: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    // Keep the popover on screen: it anchors left of the "?", which near the
    // right edge of a phone pushes it past the viewport.
    const pop = ref.current?.querySelector<HTMLElement>('.infotip-pop')
    if (pop) {
      pop.style.translate = ''
      const overflow = pop.getBoundingClientRect().right - (window.innerWidth - 16)
      if (overflow > 0) pop.style.translate = `${-overflow}px 0`
    }
    document.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span class={`infotip${open ? ' is-open' : ''}`} ref={ref}>
      <button
        type="button"
        class="infotip-btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
      >
        {/* Drawn, not a "?" glyph: the font sits it off-centre in the ring. */}
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
          <circle cx="8" cy="8" r="7.15" />
          <path d="M6.1 5.8a1.9 1.9 0 0 1 3.75.55c0 1.3-1.85 1.55-1.85 2.75" />
          <circle cx="8" cy="11.3" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <span id={id} role="tooltip" class="infotip-pop">
        {children}
      </span>
    </span>
  )
}

/** Consistent empty state: icon + headline + optional hint/action. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ComponentChildren
  title: string
  hint?: string
  action?: ComponentChildren
}) {
  return (
    <div class="empty-state">
      {icon && (
        <span class="empty-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p class="empty-title">{title}</p>
      {hint && <p class="muted small">{hint}</p>}
      {action}
    </div>
  )
}

/** One setting: its name and a line on what it does, with the on/off switch on the right. */
export function SwitchRow({ label, hint, on, disabled, onChange }: {
  label: string
  hint: string
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  const hintId = useId()
  return (
    <div class="switch-row">
      <span class="switch-row-main">
        <span class="switch-row-title">{label}</span>
        <span id={hintId} class="muted small">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        aria-describedby={hintId}
        class="schedule-switch"
        disabled={disabled}
        onClick={() => onChange(!on)}
      >
        <i />
      </button>
    </div>
  )
}

/**
 * Two-step destructive button: the first click "arms" it and reveals an explicit
 * confirm + cancel, so a delete/remove/restore always takes a deliberate second
 * tap. Replaces bare `window.confirm` (which is easy to reflexively dismiss and
 * looks out of place in a standalone PWA) with inline, styled, mobile-friendly
 * confirmation. `onConfirm` may be async; the button shows a busy label while it
 * runs and re-disarms afterward.
 */
export function ConfirmButton({
  label,
  confirmLabel = 'Confirm',
  busyLabel = 'Working…',
  onConfirm,
  removes,
  note,
  class: className = 'btn-link btn-link-danger',
}: {
  label: string
  confirmLabel?: string
  busyLabel?: string
  onConfirm: () => void | Promise<void>
  /** Selector of the row around this button that the action deletes. It folds
   *  away first, so the rows below glide up instead of jumping. */
  removes?: string
  /** What will happen, shown above the two buttons once the first is tapped. */
  note?: string
  class?: string
}) {
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!armed) {
    return (
      <button
        type="button"
        class={className}
        onClick={() => {
          setArmed(true)
          setError('')
        }}
      >
        {label}
      </button>
    )
  }

  return (
    <>
      {note && <p class="confirm-note" role="status">{note}</p>}
      <span class="confirm-inline">
        <button
          type="button"
          class={className}
          disabled={busy}
          onClick={async (e) => {
            const row = removes ? e.currentTarget.closest<HTMLElement>(removes) : null
            setBusy(true)
            setError('')
            const unfold = row ? await foldAway(row) : undefined
            try {
              await onConfirm()
              setArmed(false)
            } catch (err) {
              console.error('[ConfirmButton]', err)
              unfold?.()
              setError('Something went wrong. Please try again.')
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? busyLabel : confirmLabel}
        </button>
        <button type="button" class="btn-link" disabled={busy} onClick={() => setArmed(false)}>
          Cancel
        </button>
      </span>
      {error && (
        <span class="notice notice-error confirm-error" role="alert">
          {error}
        </span>
      )}
    </>
  )
}

/**
 * Catches render/query errors anywhere below it (in particular a failed
 * `useQuery` liveQuery — see db/useQuery.ts) and shows a recoverable error
 * card instead of leaving the page stuck on a spinner or a blank crash.
 */
export class ErrorBoundary extends Component<{ children: ComponentChildren }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error('[ErrorBoundary]', error)
  }

  render() {
    if (this.state.error) {
      return (
        <div class="empty-state">
          <span class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.1" /></svg>
          </span>
          <p class="empty-title">Something went wrong</p>
          <p class="muted small">This screen hit an unexpected error and couldn't load.</p>
          <button class="btn" type="button" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

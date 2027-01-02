---
name: Coast
description: Local-first PWA that turns car maintenance into plain-English road-sign verdicts.
colors:
  guide-sign-blue: "#1b5faa"
  signal-red: "#b3402e"
  signal-amber: "#f5b700"
  signal-green: "#1e7a44"
  night-road-navy: "#0f2a44"
  on-navy-accent: "#9cc3f0"
  daylight-concrete: "#efefea"
  elevated-paper: "#fafaf7"
  sign-face-white: "#ffffff"
  concrete-well: "#f0f0eb"
  asphalt-ink: "#23272b"
  muted-slate: "#5a6167"
  hairline: "#23272b21"
  guide-sign-blue-tint: "rgba(27, 95, 170, 0.11)"
typography:
  page-title:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  display:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "1.02rem"
    fontWeight: 600
    letterSpacing: "-0.012em"
  body:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 400
  prose:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "15.5px"
    lineHeight: 1.45
  label:
    fontFamily: "Overpass Mono, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 500
    letterSpacing: "0.05em"
rounded:
  card: "16px"
  control: "10px"
spacing:
  gap: "16px"
  nav-height: "60px"
components:
  button-primary:
    backgroundColor: "{colors.guide-sign-blue}"
    textColor: "{colors.sign-face-white}"
    rounded: "{rounded.control}"
    padding: "12px 18px"
  button-primary-hover:
    backgroundColor: "{colors.guide-sign-blue}"
  button-secondary:
    backgroundColor: "{colors.guide-sign-blue-tint}"
    textColor: "{colors.guide-sign-blue}"
    rounded: "{rounded.control}"
    padding: "12px 18px"
  button-secondary-hover:
    backgroundColor: "color-mix(in srgb, {colors.guide-sign-blue} 18%, transparent)"
  button-danger:
    backgroundColor: "{colors.signal-red}"
    textColor: "{colors.sign-face-white}"
    rounded: "{rounded.control}"
  card:
    backgroundColor: "{colors.sign-face-white}"
    rounded: "{rounded.card}"
---

# Design System: Coast

## 1. Overview

**Creative North Star: "The Road Sign"**

Coast's interface is built on the visual grammar of US highway signage: one message per sign, instantly legible at a glance, calm authority with zero decoration. Verdict panels are literal signs — saturated signal-color slabs (red, amber, guide-sign blue, green) carrying one declarative headline in the signage face (Overpass, descended from Highway Gothic) and one plain explaining sentence beneath it, in lighter Overpass. Everything else is the roadside: a daylight-concrete canvas, white sign-face cards, asphalt-ink text, and mono data set like mile markers. The system serves a driver in a stressful moment; it must read from arm's length, in sunlight, in one glance.

The system explicitly rejects the generic SaaS dashboard (stat-tile grids, density for its own sake), parts-store upsell energy (banners, urgency theater), and the fear-mongering car app (red-alert overload, jargon). A restrained gradient used as deliberate emphasis (e.g. the overdue schedule row) is not this — decoration-for-its-own-sake is the target, not the technique. Red is spent only on genuinely-stop-now; every other band stays proportionate — the four-signal scale exists so that urgency always reads the same, everywhere.

**Key Characteristics:**
- One verdict per surface, set as signage; depth lives one tap below.
- Three-signal band vocabulary (fix-now red / book-soon amber / can-coast blue) is universal and never remapped. All-clear is shown as can-coast (user decision 2026-10-20).
- Paper-on-concrete materiality: white cards, soft ambient shadows, hairline borders.
- Two-font typography: every word in Overpass (weight and size carry hierarchy), every number in Overpass Mono.
- Matter-of-fact, sturdy controls — dependable over expressive.

## 2. Colors

A restrained daylight palette under four saturated signal colors that carry all meaning.

### Primary
- **Guide-Sign Blue** (#1b5faa): The brand signature — interstate guide-sign blue. Primary actions, active nav, links, focus, and the "can coast" band. There is no second, deeper blue: hover and text-on-tint use the same blue (decision 2026-10-14: on light surfaces the app has two blues, navy and this one; a light blue appears only on top of navy, or as link and icon color after dark).

### Secondary
- **Signal Red** (#b3402e): Fix-now band and danger actions. Reserved for genuinely-stop-now: an overdue SAFETY item (brakes, tires, timing belt). An overdue routine item (oil, rotation, filters) is amber book-soon, never red. Never used for emphasis.
- **Signal Amber** (#f5b700): Book-soon sign. It uses asphalt-ink text, like a yellow road sign; #8a5800 stays for readable text on amber tints.
- **Signal Green** (#1e7a44): All-clear band, success. Highway guide green — earned by real history, never shown as a default.

### Frame
- **Night-Road Navy** (#0f2a44): The app's chrome — the top bar, each page's title band (back link, eyebrow, title, meta; it bleeds edge to edge and joins the top bar), and the bottom nav (desktop: the left rail). White text on it; **On-Navy Accent** (#9cc3f0, 8.2:1, light blue; in the light theme, used only on navy) for links, eyebrows, icons and step dots; white at 74% (8.6:1) for secondary text. Added 2026-10-13 because the all-grey-and-white screens read as plain.

**The band is lit from below** (David, 2026-12-30). On every page but Home the title band fades from navy at the top to a lighter navy at its bottom edge, fainter on Check's blue. Home has the moving light there instead (see Motion). Both stay dim enough for 4.5:1 text.

**The Frame Is Not a Signal Rule.** Navy is chrome only. It never carries status, never appears inside a card, and is dark enough that it can't be read as the guide-sign blue "can coast" band. Cards stay white on concrete so the four signal colors keep their meaning.

### Neutral
- **Daylight Concrete** (#efefea): The app canvas. Cool, matte, never warm-tinted.
- **Sign-Face White** (#ffffff): Card and sign surfaces. **Elevated Paper** (#fafaf7) for the frosted header/nav layer; **Concrete Well** (#f0f0eb) for inset wells inside cards.
- **Asphalt Ink** (#23272b): All body text. **Muted Slate** (#5a6167) for secondary text — never lighter than this. (Was #6b7076, which measured 4.33:1 on the concrete canvas and 4.37:1 in inset wells; it passed AA only on white cards, so it is not a safe floor.)
- **Hairline** (rgba(35,39,43,0.13)): Borders and dividers, 0.5–1px.

### After dark
Coast has a dark theme (David, 2026-12-29, after Chrome on Android recolored the light one badly). It follows the phone's setting, and Settings has a Theme choice: Auto, Light or Dark. `src/motion/theme.ts` decides and sets `data-theme` on `<html>`. The colors are one block of tokens right after `:root` in `src/styles/theme.css`.
- **Gray under a navy header.** David picked this from three looks (2026-12-29). The frame stays #0f2a44, the page is #141618, cards #282b2f. Wells, icon tiles and pills are #3a3f45: lighter than cards, the opposite of the light theme, because a darker tile disappears. Borders are ink at 20%. A navy page was live first; David found it low in contrast and "a lot of navy".
- **What stays:** the navy frame, the amber sign with its asphalt text, and the navy sky of the opening and sign-in screens.
- **What changes:** text #f5f6f7, secondary text #c1c5ca. The solid red (#c54733), blue (#2d76ca) and slate (#62676d) are one step brighter. Colored text and links use a lighter shade of the same hue (`--accent` is #a9cdf6).
- **The Check disc** in the phone's tab bar turns white with a navy mark. The desktop rail's Check button stays blue.
- **Ink and fill are two tokens.** `--accent`, `--danger` and `--c-*` are for text, icons and outlines, and get lighter after dark. A solid fill under white text uses `--sig-*`.
- **No literal colors** in a rule that should change after dark. See-through lines are `rgb(var(--ink) / 0.13)`. Text that sits on a white pill or a yellow sign uses `--asphalt`.
- The loading screen is drawn before the styles arrive, so its hill color is written in `src/motion/scene.ts`. `tests/darkTheme.test.ts` checks that it matches, and that text is readable in both themes.
- Printing always uses the light theme.

### Named Rules
**The Signal Budget Rule.** The four signal colors carry status meaning only. They are never decoration, never charts-for-charts'-sake, and never appear at full saturation on an inactive element. If a screen shows red, something is genuinely urgent.

**The Earned Coast Rule.** "Can coast" renders only when real logged history justifies it. Absence of data is never "Can coast" (it is slate "Not set up").

## 3. Typography

**Signage Font:** Overpass (with system-ui fallback) — verdicts, card titles, and controls
**Body Font:** Overpass for everything that is words — UI, headings, verdicts, and explanations
**Label/Mono Font:** Overpass Mono — the data spine

**Character:** Two fonts, strict division: Overpass for words (hierarchy comes from weight and size, not a second face), Overpass Mono for every number (money, miles, dates) with tabular authority. A Newsreader serif was used for titles and explanations until 2026-10-13; it was dropped because three faces read as an inconsistent mix on a phone.

### Hierarchy
- **Page title / Vehicle name** (700, 28–34px): Overpass display weight.
- **Display / Verdict headline** (800, 24px, 1.1, -0.015em): Overpass for the sign's message. White on a signal-color slab; `text-wrap: balance`.
- **Title / Card title** (600, ~1.02–1.08rem, -0.012em): Card and section headings in Overpass.
- **Body** (400, ~0.95rem): UI copy in Overpass.
- **Prose / Verdict sentence** (400, 15.5px, 1.45): Overpass regular. Any sentence that explains, reassures, or advises uses this weight.
- **Label / Kicker** (500–600, 14px, 0–0.05em, UPPERCASE): Overpass Mono eyebrows, tags, and data labels.

### Type Scale
The five named voices above (Display/Title/Body/Prose/Label) are the *semantic* tokens — what to reach for when writing new UI. In practice, dense list rows, meta lines, and compact chips across the app need finer steps between them, so the scale is a graduated ramp rather than five isolated sizes. Any size below is in-scale; a new size outside this ramp is the signal to round to the nearest step instead of inventing one:

- **Small** (14–14.5px): The floor. Labels, chips, status pills, secondary meta, list-row subtext, form hints.
- **Body** (15–15.5px / ~0.95rem): Primary UI copy and the Prose voice.
- **Subhead** (16.5–18.5px / 1.02–1.15rem): Title voice and card headings.
- **Emphasis** (20.5–23px / 1.3–1.4rem): Section totals, standout numerals.
- **Display** (24–26px): Verdict headline territory.
- **Hero** (28–38.5px / 1.7–2.4rem): Dashboard hero numerals, empty-state glyphs.

A half-pixel step (14.5px) is fine in the Small band, for tuning dense rows.

### Named Rules
**The 14px Floor.** Nothing is smaller than 14px (David, 2026-12-29). `tests/textSize.test.ts` fails on anything under it in `src/styles/`. When a label does not fit, tighten its letter spacing, use Overpass instead of the wider mono, or let it wrap. Never shrink it. Sizes are written in rem (`0.875rem`), so the app follows the browser's text size; never set text in px.

**The Two Fonts Rule.** Words in Overpass, numbers in Overpass Mono. Small mixed lines such as "Every 5,000 mi or 6 mo" use Overpass. No third face, ever. Verdicts never render in the mono. Overpass's middle dot has zero width, so a `Coast Dot` @font-face supplies U+00B7 from a system font (theme.css top).

### Words
- **No long dashes** in anything Coast says (David, 2026-12-30: they read as AI-written). Use two short sentences, a colon or a comma. `tests/dashes.test.ts` fails on one. A dash alone may stand for an empty value.
- **A label never repeats what is beside it.** No small capitals above a title that already says it, such as "Service" over "Engine oil & filter" or "Verdict" on the sign under "Your F-150 verdict".
- **No emoji as icons.** Draw them in `components/icons.tsx`.

## 4. Elevation

Paper on concrete: white cards read as sheets resting on the canvas. Shadows are ambient material cues, not interaction signals — soft, cool-tinted (asphalt-hued, never warm gray), and shallow. Depth hierarchy is carried primarily by surface color (concrete → paper → white) plus hairline borders; shadows only confirm it. Hover adds a restrained lift on link-cards; nothing "pops."

### Shadow Vocabulary
- **Card at rest** (`0 1px 2px rgba(35,39,43,0.05), 0 10px 26px -14px rgba(35,39,43,0.18)`): Default card material.
- **Raised / hover** (`0 2px 6px rgba(35,39,43,0.07), 0 16px 34px -18px rgba(35,39,43,0.26)`): Interactive card hover lift.
- **Modal** (`0 24px 60px rgba(23,27,32,0.22)`): Dialogs and bottom sheets only.

### Named Rules
**The Ambient-Only Rule.** Shadows describe material, never importance. Urgency is carried exclusively by the signal colors — a fix-now verdict gets no extra shadow.

## 5. Components

Matter-of-fact and sturdy: solid fills, 10px control radius, no ornamentation. Controls should feel dependable, not expressive.

### Buttons
- **Shape:** Modest rounding (10px, `--radius-control`).
- **Primary (`.btn`):** Solid Guide-Sign Blue fill, white text, 12px 18px padding, weight 600. Hover keeps the same blue; a press shrinks it to 0.96 (`--press`) at once and dims it, then eases back in 120ms (dim only under reduced motion); disabled at 0.55 opacity.
- **Danger:** Signal Red fill, same geometry.
- **Secondary (`.btn.btn-secondary`):** Tinted Guide-Sign Blue fill (`--accent-tint`) with Guide-Sign Blue text, same geometry as primary. Demotes the second action in a stacked pair (e.g. Check's "Make my shop brief", the shop brief's "Print it") so only one solid fill reads as primary per group.
- **Placement (David, 2026-12-30):** a button that finishes a form (Save, Preview, Find my car) sits in its bottom right, with Cancel to its left (`.form-actions`; `.btn-end` when it has nothing beside it). A button on its own in a card runs edge to edge (`.btn-wide`), never alone on the right with an empty left side. Two page actions share the full row, main one on the right (`.sd-actions`). A lone small button lines up with the text on the left.
- **Small button (`.btn-link`, and the link in a card's head):** tinted Guide-Sign Blue fill, 8px radius, 14px label; red tint when it deletes or turns something off. **Nothing tappable is bare colored text** (David, 2026-12-30: "Tappable items need to look like buttons"). Rows with an arrow, folds, back links and links inside a sentence keep their own look. The arrow after a title is small (14px in history rows, 16px in the schedule), never as tall as the text.
- **Delete is not on every row** (David, 2026-12-30). A history row shows only Edit; "Delete this service" is at the end of its edit form and asks once.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** Sign-Face White on the concrete canvas; Concrete Well for inset sub-surfaces. Never nest cards.
- **Shadow Strategy:** Card-at-rest ambient (see Elevation); hover lift only on cards that navigate.
- **Border:** 0.5–1px hairline.
- **Internal Padding:** 16px base grid.
- **Under a header:** 12px from a card's header line to its first content, and 14px from the navy title band to the page (David, 2026-12-29). The first item in a `.box-body` adds no top margin or padding of its own.
- **Dropdown rows** (`Collapsible`, David, 2026-12-30): every fold is the same 48px row, open or closed: title and count on the left, arrow on the card's right edge, a line above it unless it is first in the card. Open, the first item starts right under the heading (no extra margin, padding or line) and 14px follows the last one. Don't restyle a fold per card.

- **Facts in a card** (`.sd-facts`, David, 2026-12-31: headers "need better visual separation from the connected numbers or text"): one fact per line with a hairline between, gray label on the left, bold value on the right, any extra detail small and gray under the value. Never a label stacked on its value in the same weight. Leave out what the sign above already says. Settings uses the same rows.
- **The log form** (`EventForm`, David, 2027-01-01: "This needs better organizing"): what every visit has comes first and fits one phone screen. Optional parts sit below in named folds, each showing what it holds ("2 added"), never behind one "More options". Services are grouped the same way in the list and the chips (`SERVICE_GROUPS`), and ones that aren't on the car's schedule wait behind a button. Never ask for the same thing twice under two names.
- **A setting** (`SwitchRow`): bold name with one small gray line on what it does, switch on the right, a hairline between settings. The card's buttons come last and share its full width (`.settings-actions`).

### Inputs / Fields
- **Style:** Globally themed (all `input`/`select`/`textarea`): white field (`--bg-card`, also in the import, note and quote boxes; never Concrete Well), hairline border, 10px radius, ~42px height.
- **Focus:** Global `:focus-visible` ring in Guide-Sign Blue.
- **Error:** `role="alert"` notice text in Signal Red tint (`.notice-error`); inputs avoid native bubbles.

### Navigation
- **Mobile:** Frosted bottom tab bar (translucent Elevated Paper, `backdrop-filter: blur(20px) saturate(160%)`, 66px + safe-area), 4 tabs of a monochrome stroke icon over its name (14px, capped at 15px because the bar cannot grow), active tab in Guide-Sign Blue, with the raised circular **Check** button at center, named on the same line. Its capsule slides with no bounce (250ms), and it is the only thing in the bar that moves on a tab change.
- **Desktop (≥1024px):** Left sidebar with the same items; Check as a prominent block.

### The Verdict Panel (signature)
The road sign itself: a saturated signal-color slab (band color as full background), rounded 16px, containing the 24px/800 Overpass headline, and a 15.5px Overpass sentence — all in white. Beneath it, the **Urgency Ruler**: a 9px four-zone track (red/amber/blue/green segments) with a pin marking position within the band. These two components are the brand; reuse them (`.cv-panel`, `.cv-ruler`) rather than inventing new status displays.

### Radius Scale
`--radius-control` (10px) and `--radius`/card (16px) are the two semantic tokens for controls and top-level cards. Nested and one-off surfaces step between them rather than picking arbitrary values:

- **Chip** (2–6px): Tiny badges, dots, and inline indicator marks.
- **Inset** (8–9px): Sub-surfaces nested inside a card (wells, thumbnails).
- **Control** (10px, `--radius-control`): Buttons, inputs, chips that need to look tappable.
- **Nested card** (12–14px): Cards nested one level below the top-level card grid.
- **Card** (16px, `--radius`): Top-level cards and the Verdict Panel.
- **Feature** (18px): Oversized feature surfaces (hero cards, the Check button's slab).
- **Pill** (999px): Fully-rounded chips, tags, and status badges.
- **Circle** (50%): Avatars, icon roundels, and dot indicators.

### Motion
Motion shows where things come from and where they go. It never decorates, and it never makes anyone wait: taps work throughout. Styles live in `src/styles/motion.css`, behavior in `src/motion/`.

- **Pages** (`motion/pageMotion.ts`). Deeper slides in from the right, back slides out to the right and returns to the same place in the list. Tabs, switching cars and wide screens melt (old fades off new, 200ms). Never fade a whole page up from blank: it reads as a flash. New multi-step flows call `movePage('push' | 'pop', 0)` right before changing step.
- **Check is its own screen** (`motion/checkOpening.ts`; David, 2026-12-30: "almost its own page and should be treated as such"). On phones and tablets it has no tab bar, a Guide-Sign Blue header instead of navy, and an X that stays in reach and returns to the page it was opened from, however deep the check went. On phones the round button is its door: a blue ring travels out from it with Check inside (400ms), each car on the list answers with a small ring as it passes, and leaving shrinks the same circle back into the button (320ms) as the tab bar slides up. The first row, "I got a quote", goes to the quote checker without a diagnosis first. A "Fix now" answer saves itself to the car with an Undo; other answers still wait for the button. Moving `clip-path` here is the one exception for a page. Inside Check, steps slide as usual. Computers keep the rail and melt.
- **Every tap answers at once** (top of `motion.css`). The browser's gray tap flash is off, so anything tappable must show its own press: solid buttons and small controls shrink to 0.96, wide cards to 0.98 (`--press`, `--press-card`, no other sizes), rows inside a card darken to the card's edges (5%, fading over 350ms, and staying dark on the page that slides away, so a quick tap never blinks), everything else dims to 55%. A new control gets the dim for free. Holding a finger on a control never selects its text. A hover style always sits in `@media (hover: hover) and (pointer: fine)`, or it sticks after a tap.
- **Sheets follow the finger.** They can be pulled down from the header, or from anywhere in the form once it is scrolled to its top. They can be caught mid-flight, also on their way out, close on a long drag or a short flick, and resist an upward pull. A flick back up keeps them open, however far down they were. Their top edge glides when the content changes size. The photo viewer on a phone works the same way.
- **A deleted row folds away** (`foldAway` in `motion/leave.ts`, `removes` on `ConfirmButton`, `useDeleteRow` when Delete is inside the row's edit form), so the rows below glide up instead of jumping.
- **The mileage rolls like an odometer** (`components/motion/Rolling.tsx`) when it changes on the car page. Each digit is a wheel. It never plays just because a page opened.
- **Done is a ring that fills into a check** (`RingCheck`): the message after saving, "Checked, OK" and "Serviced" on a checkup, saved tags. It is Coast's own ring. (Both from a list David sent, 2026-12-30. Left out of that list: edge glow, arc paths, squash and stretch, genie, icon to search bar.)
- **A filtered list rearranges itself** (`components/motion/Reflow.tsx`, in Docs): files that stay glide to their new place (300ms), the others fade where they were (140ms). It follows fast typing without waiting.
- **A sign-in code that arrives whole signs in by itself** (`codeArrived` in `domain/signIn.ts`): filled in by the phone or pasted. Typed by hand, it waits for the button, because Coast does not know how long the code is. One box, not one per digit. (Both from a second list David sent, 2026-12-31. Already there: sheet, accordion, scroll reveal, underline sweep as the tab highlight. Left out: spotlight border, floating label, sticky header shrink, badge pop.)
- **Tapping the tab you are on** scrolls its page to the top.
- **"Increase contrast" on the phone** makes the tab bar solid, lines darker and secondary text full strength.
- **Swiping back on an iPhone** (`motion/swipeBack.ts`). Only the page follows the finger; the tab bar never moves (it is hidden inside Check) (David, 2026-12-29: the iPhone's own swipe slides a photo of the whole screen, so the bar flickers). An open popup or a step inside a page still uses the iPhone's own swipe.
- **Popups leave as well as arrive**, back to where they came from. `useLeave(ref, 'is-leaving')` handles anything its parent removes at once, and starts from where the popup is, also halfway in.
- **Opening the app** (`motion/scene.ts`, `motion/splash.ts`). The ring draws itself over a car on a hill, then lands on the header's logo while the hill rises into the page. A fresh open plays the entrance in full, about 2.2 s until the page is clear (David, 2026-12-29: faster was "way too fast"); a tap or a key skips the rest. A reload, such as pull to refresh, leaves the moment the page has content. No dot may show in the middle of the ring as it draws (David, 2026-12-29). The sign-in screen is the same drawing. The car appears only on these two screens.
- **The capybara pit stop** (`motion/pitStop.ts`, `motion/pitStopScene.ts`; David and his brother, 2026-12-29). Off by default: the short opening plays unless someone turns this on in Settings › Opening, per device. Then, on a phone, a fresh open of the home page carries on into it, about 12.5 s in all until the page is clear. It is the one deliberate joke, and an exception to "never decorates": a tap skips it, a reload, another page, a wide screen, iPhone Safari (it plays from the Home Screen) or Reduce Motion never shows it. The capybara is a plain white figure with one eye and no other details. Captions read ZZZZ. A "Tap for sound" button sits on the hill, because iPhones allow no sound before a tap; a tap anywhere else skips, and a line under it says so.
- **A light along the bottom of Home's navy band** (`components/motion/Light.tsx`; David, 2026-12-30: "a slight moving gradient" like a light source, "along the bottom of the navy banner"). It drifts from side to side, 9 s each way, behind the words and buttons. Home only. With the capybara, it is the other exception to "never decorates". Keep it dim enough that the button labels stay easy to read.
- **Timing.** Presses show instantly and ease back in 120 to 180ms. Small things 140 to 260ms, pages and sheets 300 to 400ms. Folds and the sliding switches take 250ms. Leaving is quicker than arriving, and never starts slowly (no ease-in). Curves: `--ease-glide`, and `--ease-leave` for small popups going.
- **Only `transform` and `opacity`**, except folds, a deleted row, the ruler pin, Check's opening, the strokes of a ring or check as it draws, and the meters below. No bounce, no confetti, and no counting numbers beyond the ones there.
- **Reduce Motion** turns page and popup motion off. New motion goes inside the `prefers-reduced-motion: no-preference` block in `motion.css`.

Progress and health meters (`.health-fill`, `.vh-fill`) animate via `transition: width` rather than `transform: scaleX`, since their fill sits inside a fixed-radius rounded track and a scale transform would distort the corner radius at partial fill. This is an intentional, narrow exception to "animate transform/opacity" — reserved for literal fill-bar meters only, never for cards, panels, or anything that moves/resizes as a whole.

## 6. Do's and Don'ts

### Do:
- **Do** lead every surface with one verdict in signage voice; put detail one tap below.
- **Do** use the four-signal bands for all status everywhere — same hue, same meaning, no new status colors.
- **Do** set explanatory sentences in regular Overpass and all numbers in Overpass Mono with tabular figures.
- **Do** keep controls sturdy and plain: solid fills, 10px radius, 42px touch targets, visible focus ring.
- **Do** hold text contrast at WCAG 2.1 AA (≥4.5:1); in the light theme Muted Slate (#5a6167) is the lightest allowed text color, and it must clear 4.5:1 on the *darkest* surface it lands on (the concrete canvas and inset wells, not just white cards).

### Don't:
- **Don't** build "the generic SaaS dashboard" — no stat-tile grids, no density for its own sake (PRODUCT.md anti-reference, verbatim). A restrained gradient is allowed as a deliberate emphasis device (e.g. overdue rows) — the ban is on decoration-for-its-own-sake, not the technique itself.
- **Don't** add "parts-store / service-lane upsell energy" — no banners, badges, or urgency theater that monetizes uncertainty (PRODUCT.md anti-reference).
- **Don't** be "the fear-mongering car app" — Signal Red only for genuinely-stop-now; never dramatize a book-soon into red (PRODUCT.md anti-reference).
- **Don't** show "Can coast" for a vehicle without real logged history (The Earned Coast Rule).
- **Don't** stack two solid-fill buttons of equal weight; one primary per group.
- **Don't** warm the neutrals — the canvas is cool daylight concrete, not cream or parchment.
- **Don't** use side-stripe borders, gradient text, or nested cards, ever.

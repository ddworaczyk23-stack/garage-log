# Garage Log architecture (moved from CLAUDE.md)

- **`src/types.ts`** — the full data model. One shared `category` vocabulary
  (`MaintenanceCategory`) ties `MaintenanceEvent` to `ReminderRule`.
- **`src/db/db.ts`** — single Dexie DB with the `dexieCloud` addon attached,
  schema at **version 6**, seven tables: `vehicles, odometerReadings, events,
  documents, reminderRules, appMeta, concerns`. Index strings list only indexed
  keys. **`orderBy(field)` requires `field` indexed** (this bit us once;
  `vehicles: 'id, name'` exists so lists sort by name). Change schema only by
  adding a new `.version(n).stores()` block — never edit an existing version.
  Adding a NON-indexed field (e.g. `ReminderRule.templateKey`,
  `VehicleDocument.tags`) needs no bump — seed.ts backfills those. Three onboarding
  "reference" cache tables (`factoryMaintenanceData`, `consensusData`,
  `costEstimateData`) were added and later removed (see git history) — all three
  only ever held sample/mock data with no feasible free real source, and showing
  fabricated-looking placeholders was misleading rather than useful.
- **`src/db/cloud.ts`** — Dexie Cloud config + auth glue. `db.cloud.configure()`
  runs only when `VITE_DEXIE_CLOUD_URL` is set. `logout()`/`useCloudUser()`.
  Signing out CLEARS every local table (the addon's behavior). `appMeta` is the one `unsyncedTables` entry (local-only
  bookkeeping, deterministic key).
- **`src/db/openOffline.ts`** — wraps the Dexie Cloud addon so opening the
  database never waits for the internet. Until a device's first sync finishes,
  the addon runs it inside Dexie's "ready" step, which holds every read and
  write, also when a phone drops the connection and Dexie reopens it.
- **`src/db/signIn.ts`** — state behind Coast's own sign-in screen
  (`components/SignIn.tsx`, words in `domain/signIn.ts`). `customLoginGui: true`
  turns the addon's pop-ups off, so every `db.cloud.userInteraction` question
  must be answered or shown here; an ignored one leaves `login()` hanging.
  Home offers it once a car exists, until answered (`offerSignIn`,
  `components/SignInOffer.tsx`), never in iPhone Safari. The empty first screen
  only has a quiet "Already use Coast? Sign in" link.
- **`src/components/HomeOffers.tsx`** — one offer at a time on Home: reminders
  once a service is logged (`offerReminders`), otherwise sign-in. Each is asked
  until answered, then only lives in Settings.
- **`src/components/InstallGuide.tsx` + `AndroidInstallCard.tsx`** — Home Screen
  steps with pictures. Android shows one button instead when Chrome offers it
  (`installPrompt.ts`), and shares its data with the browser; iPhone does not.
- **`src/motion/scene.ts` + `splash.ts`** — the loading screen. `vite.config.ts`
  writes the drawing into `index.html` so it shows before any code; `splash.ts`
  hands it to the header once the entrance has
  played (`HOLD_MS`), or as soon as the page has content on a reload or a tap.
- **`src/motion/pitStopScene.ts` + `pitStop.ts` + `opening.ts`** — the capybara
  pit stop between the entrance and the hand-off. The scene is a canvas drawing
  that depends only on the time given; `pitStop.ts` plays it with
  `src/assets/pit-stop.mp3` (made for Coast, no film audio) and is a separate
  chunk; `opening.ts` decides when (never in iPhone Safari, which gets the short
  opening), and keeps the on/off choice (off by default) in
  localStorage. iPhones allow no sound without a tap, so the opening
  shows a "Tap for sound" button (it joins in where the picture is); Settings ›
  Opening plays it with sound from the start. The mp3 is timed to
  `PACE` in the scene: change one and the other needs redoing.
- **`src/db/seed.ts`** — seeds the two vehicles on a fresh DB only
  (`seedIfEmpty`). Vehicle ids are fresh `veh-<uuid>` (globally unique — required
  for Dexie Cloud; the old `f150-2020`/`rogue-2020` would collide across users).
  Fixed template lookup lives on `ReminderRule.templateKey` instead; backfills it
  for pre-existing rules. Reconciles rules ADDITIVELY by id (never overwrites user edits).
- **`src/db/useQuery.ts`** — reactive hook over Dexie `liveQuery`. `undefined` =
  loading; return `null` for "loaded but not found". Resets to `undefined` on dep
  change so a heavier query doesn't briefly render the previous vehicle's stale data.
- **`src/db/events.ts`** — event/odometer CRUD, the only place real-history
  writes happen:
  - `recordCompletedEvent(input, files?, ruleOverride?)` — inserts the immutable
    `MaintenanceEvent`, stores attached files via `attachEventDocument`, syncs the
    rule's cached `lastDoneDate/Miles` via `applyEventToRule` (adopt-if-newer),
    optionally applies a rule override/custom-interval.
  - `updateEvent`/`deleteEvent` — call `syncRuleFromHistory` (recompute lastDone
    from ALL remaining matching events, not adopt-if-newer) — can correctly
    REGRESS the cache or null it. `deleteEvent` also bulk-deletes attached docs.
  - `getCurrentMileageEstimate()` — newest of odometer readings and service
    events; same-day ties go to HIGHER mileage (dates are day-only). Tested.
    This is the last REAL reading. `getProjectedMileage()` (summary.ts) rolls it
    forward to today at the effective mi/yr (custom > history > 12k default)
    and is what reminders, the odometer gauge and the dashboard use. Form
    defaults and cost-per-mile stay on the real reading.
  - `getMileagePoints()` feeds `mileageClash()` (`domain/mileage.ts`), the "is that
    right?" question both log forms ask before saving a mileage that looks like a
    typo (`components/mileageQuestion.tsx`). Old services with old dates pass.
- **`src/db/documents.ts`** — the SINGLE attachment write path. `prepareDocument`
  re-encodes large raster images to downscaled JPEG via canvas, best-effort (any
  failure, or <10% smaller, stores the original). `attachEventDocument` /
  `attachVehicleDocument` / `deleteDocument` / `getVehicleLevelDocuments` /
  `buildDocumentIndex()` (joins docs×vehicles×events, reactive) /
  `reassignDocument` (moves ONLY attachment pointers — no reminder recompute) /
  `setDocumentTags`.
- **`src/db/summary.ts`** — `getProjectedMileage()`, `getVehicleReminders()` (the ONE shared
  rules+events+mileage → `computeVehicleReminders` composition; don't re-duplicate
  this query shape), `getGarageSummary()` (per-vehicle `VehicleSummary` + capped
  `AttentionItem[]` feed), `getGarageCostSummary()`. Reads every table inside the
  caller's liveQuery so the dashboard recomputes on any write.
- **`src/db/milestones.ts`** — milestone checkup writes (Checked OK, Serviced,
  notes, complete, skip, reopen) + `getMilestoneContext()`. Progress lives on
  `Vehicle.milestones` (non-indexed, no schema bump, syncs/backs up with the
  vehicle). Never writes rules directly. Two links to the schedule, both via
  `events.ts`: "Checked, OK" on brakes/tires/battery (`INSPECTION_ITEMS`) logs
  that inspection and undo deletes the same event (`inspectionEvents`); "Log
  service" opens `EventForm` prefilled (`MILESTONE_ITEM_CATEGORY`, else
  `other` + the item label) and then marks the item `serviced`.
- **`src/db/vehicleOnboarding.ts`** — `addVehicle()` (dedup-checked via
  `matchesExistingVehicle`; creates the vehicle + its trait schedule in one
  transaction, applying the "Add a car" step-2 review edits and an optional
  current-miles reading). Review edits are pure in `domain/scheduleReview.ts`:
  off = `not-needed` override, last done = `already-replaced` override,
  interval = `customInterval*` (only when it differs from suggested). UI:
  `components/ScheduleReview.tsx`.
- **`src/db/traitChange.ts`** — `changeVehicleTraits()`: re-keys a car's rules
  to new trait answers ("Maintenance type" sheet on the car page,
  `components/TraitChangeSheet.tsx`). Kept rules keep settings, removed rules
  are deleted (events stay), added rules take last done from events. All rules
  must share one `templateKey` (seed.ts reconciles one key per car). Pure diff +
  "Not sure" read-back in `domain/traitChange.ts`. Hidden for the hand-built
  F-150/Rogue keys. Trait chips shared via `components/TraitPickers.tsx`.
- **`src/domain/`** — PURE logic, all unit-tested:
  - `reminderEngine.ts` — `computeReminder(rule, inputs)` + `computeVehicleReminders`.
    `rankReminders` puts overdue safety items ("fix now") above every other
    overdue item, however late.
  - `reminderStatus.ts` — `resolveInterval(rule)`, `resolveLastDone()`.
  - `vehicleRanking.ts` — lexicographic `compareVehicleUrgency` + `vehicleBadges`.
  - `milestones.ts` — 30k/60k/90k/100k/120k/150k (+every 30k) checklists,
    tailored by `componentProfile()` (turbo/4WD/CVT/etc. inferred from engine,
    drivetrain and the vehicle's schedule categories). General guidance only.
    `MILESTONE_ITEM_LEVEL` tags Safety/Important items (listed first, word
    labels only, no red/amber: those colors mean status).
  - `serviceHistory.ts` — per-service history/stats for `#/service/<id>`.
  - `calendar.ts` — .ics export for "Add reminders to Calendar"
    (`components/CalendarExport.tsx`, on Dashboard + schedule card). No server:
    the phone's Calendar delivers the alerts (one alert, 9am on the due day). A
    car's services due within `VISIT_WINDOW_DAYS` (7) of the first share one
    event on the first due date; an event whose day passed stays put while a
    service in it is still ahead (no new alert for the leftovers). Phone alerts
    use the same events. Never-logged items excluded; 12-month horizon.
    Verified on iPhone 2026-10-13 (open the .ics, tap "Add All").
  - `repairPrices.ts` — the only prices Check and shop briefs may show, each with its source
    page and date. An outcome in `playbooks.ts` lists ids from it, or `[]` for
    no price. Never type a price into a playbook.
  - `documents.ts`, `cost.ts`, `backup.ts`, `format.ts`, `vehicle.ts`,
    `vehicleIdentity.ts`, `importHistory.ts`, `practicalTiming.ts`.
- **"When was it last done?"** (`pages/CatchUp.tsx`, `domain/catchUp.ts`,
  `db/catchUp.ts`), shown once after a car is added. A rough answer only sets a
  rule's last-done, flagged by `ReminderRule.lastDoneGuessFrom`; it is never an
  event, and any real visit from that date on replaces it. Services read from a
  Carfax screenshot are logged as real events.
- **`src/components/screenReader.ts`** reads a screenshot on the device with
  Tesseract: about 5 MB, served by Coast itself, downloaded on first use only.
- **`src/db/calendarFeed.ts`** — live calendar feed. Uploads the .ics to the
  Worker in `worker/calendar-feed/` (Cloudflare Worker + D1, stores bytes
  only) so Apple/Google Calendar subscribe and get date changes by themselves.
  Off unless `VITE_CALENDAR_FEED_URL` is set at build time. Credentials in
  `appMeta['calendarFeed']` (local, device-only: never exported, and a restore
  keeps the device's copy). Pushes on start, after data writes (5 s debounce),
  and on return to foreground; skips if items unchanged. Push/enable/disable
  run one at a time. Subscribed calendars drop alerts by default (iOS "Remove
  Alerts", Google ignores VALARM), so the sheet tells the user how to keep them.
  Verified on iPhone 2026-10-14 (Apple subscription updated by itself after a
  logged service).
  `db/calendarExport.ts` (`collectCalendarItems`) is the one item source for
  the download, the text copy and the feed. Worker live at
  `https://coast-calendar-feed.calendar-feed.workers.dev`; deploys
  and going back: `docs/worker-updates.md`.
  Downloads have soft limits (Cloudflare's rate limit binding, set in its
  `wrangler.toml`): per feed, and per caller address for made-up ids.
- **`src/db/push.ts`** (+ pure `domain/push.ts`, `components/NotificationsCard.tsx`,
  `public/push-sw.js`) — web push. Settings card turns notifications on
  (permission, `pushManager.subscribe` with the VAPID public key), registers
  the subscription with `worker/push/` (Cloudflare Worker + D1, VAPID + RFC 8291
  encryption via WebCrypto in `worker/push/src/webpush.ts`, checked against the
  RFC's test vector), and can send a test. Off unless `VITE_PUSH_URL` and
  `VITE_VAPID_PUBLIC_KEY` are set at build time. Device record (id, key, switch
  prefs, last upload hash) in `appMeta['pushSub']` (device-only, kept out of
  backups). `push-sw.js` is pulled into the generated service worker with
  `workbox.importScripts`. iPhone needs Coast on the Home Screen (iOS 16.4+).
  Setup steps are in `worker/push/wrangler.toml`.
  **Alerts:** `buildUploadAlerts()` (pure) turns calendar items, odometer
  readings, last backup and prefs into a short dated list; `startPushSync()`
  uploads it (PUT /sub/<id>/alerts, debounced, skipped if unchanged) on start,
  on data change and on foreground. An hourly cron in the Worker
  (`sendDueAlerts`) sends alerts dated today (or up to 2 days back) between 9
  and noon America/New_York, at most 5 per device per run, once each (`sent`
  survives re-uploads of the same key+date). Five switches in Settings: service
  due dates, safety only, confirm mileage, monthly backup nudge, monthly
  summary (due and mileage on by default). Repeating nudges (mileage, backup)
  use `nextRepeat`: the next date on their cycle that is today or later.
  The Worker holds car and service names with dates, keyed by the device's
  private id; "Turn off" deletes them. Deploys and going back:
  `docs/worker-updates.md`.
- **Popups:** every way out of `Sheet` (ui.tsx) goes through `requestClose()`,
  which asks before dropping typed text; `useBackCloses()` makes the phone's
  Back close a popup. **Network calls** go through `services/timedFetch.ts`
  (15 s limit), never bare `fetch`.
- **`src/services/`** — `vinDecode.ts` (REAL NHTSA vPIC `decodevinvalues` call,
  no key). "Add a car" manual pickers: `catalogBundle.ts` reads
  `public/catalog/<make>.json`, built at deploy time by
  `scripts/build-vehicle-catalog.mjs` (`npm run catalog`) from the EPA's full
  vehicle CSV, so models and trims fill instantly and offline (service worker
  runtime cache). If EPA is down, the deploy reuses the live site's copy
  (listed in `catalog/index.json`). Gitignored; absent in local dev unless you run the script.
  The live lookups fill gaps: `vehicleCatalog.ts` (NHTSA models; merges in
  models EPA doesn't rate, e.g. heavy-duty pickups) and `trimCatalog.ts`
  (EPA menus, used only when a year isn't bundled). EPA has no badge
  trims (SL, STX) and no free official source does, so the form's Trim is
  typed; EPA versions fill a separate "Engine & drive" picker. The onboarding
  "reference data" adapters that used to live here
  (`maintenanceProvider.ts`, mock-only) were removed — see git history.
- **`src/components/pageEnd.ts`** — phones: stops a drag past the last line of a
  page, and turns the color behind the app from navy (pull-down area) to the
  page color in the lower half, for the bounce a flick still makes.
- **`src/components/`** — `EventForm` (shared maintenance+repair, add+edit via
  `kind`/`existing`; owns attachment picker + next-due override; service order and grouping
  come from `domain/serviceGroups.ts`), `OdometerForm`,
  `EventListItem`/`OdometerListItem`, `DocumentGrid`, `DocumentPreviewModal`,
  `VehicleDocuments` (Glovebox), `NicknameEditor`, `ui.tsx`
  (`Loading`, `EmptyState`, `ConfirmButton`, `ErrorBoundary`).
- **`src/app.tsx`** — shell + a tiny **hash router** (`#/`, `#/vehicles`,
  `#/vehicle/<id>`, `#/service/<vehicleId:category>`,
  `#/milestone/<vehicleId>/<miles>`, `#/documents`, `#/costs`, `#/settings`, `#/backup`, `#/add-vehicle`,
  `#/import/<id>`, `#/debug`, `#/template`, `#/reminders-debug`). Hash routing is
  deliberate — deep-links on static hosts with no 404-rewrite, survives
  `base: './'`. Don't swap in a History-API router without a Pages fallback.
- **`src/pages/`** — `Dashboard`, `Vehicles`, `VehicleDetail` (main CRUD hub),
  `Documents`, `Costs`, `Settings` (sync account + link to Backup; the bottom-nav tab), `Backup`, `AddVehicle`, `ImportHistory`, `Debug`,
  `TemplateAdmin`, `ReminderDebug` (read-only inspection — don't re-add input
  forms, it'd duplicate `EventForm`/`OdometerForm`).
- **`vite.config.ts`** — `base: './'` (domain root AND `/garage-log/` subpath).
  PWA manifest + SW here; `registerType: 'autoUpdate'`, SW enabled in dev.

## Where else to look (short list)

Files the notes above don't name. Each one opens with a comment that says more.

- **Styles:** `src/styles/app.css` lists the style files, one per screen or part;
  `motion.css` holds all movement and loads last; `fonts.ts` bundles the fonts.
- **Pages:** `ServiceDetail` (`#/service/…`), `MilestoneDetail` (`#/milestone/…`),
  `ShopBrief` (`#/brief/…`, drawn by `components/ShopBriefView`), `Check` (`#/check`).
- **Car page parts** (`src/components/`): `ScheduleRow` with `RuleOverrideEditor`
  (interval, not needed, already done), `MilestoneCard`, `MileageHistory`,
  `AnnualMileageEditor`, `VehicleSpecsEditor`, `ConcernList` (saved Check answers).
- **Shared parts:** `VerdictPanel` (the colored sign and its ruler), `VehicleRow`
  (the one car row), `Nav` (tab bar), `icons`, `saveFile` (download, or share sheet
  in the store app), `briefShare`, `pullGuard` (when pull-to-refresh may run).
- **`src/pages/Legal.tsx`**: `#/privacy` and `#/terms`, linked from Settings and the
  sign-in screen. Public addresses (store listings will use them), so keep them
  working. Change what Coast stores or sends, and change the policy and its date.
- **`public/404.html`**: GitHub Pages shows it for a mistyped address. The service
  worker only answers Coast's own address (`navigateFallbackAllowlist`), so it
  works for people who already use Coast too. A new domain changes both.
- **Visit counter** (`src/services/visitCount.ts`, `worker/push/src/visits.ts`): once
  a day per device, totals per day only. Never add an id, a car or a page to it.
  The totals are at `/visits` on the push Worker. Live site only, never the store build.
- **Settings cards:** `ThemeCard`, `OpeningCard`, `NotificationsCard`. Home's
  reminders offer is `RemindersOffer`.
- **Domain:** `verdict` (bands and wording), `playbooks` (Check's questions and
  answers), `shopBrief`, `quoteCheck`, `bundles` (jobs for the same visit),
  `quickEntry` (one typed line into the log form), `concerns`.
- **Db:** `traitTemplates` (schedules built from a car's traits), `localReminders`
  (store app alerts).
- **Movement** (`src/motion/`): `route` (which way a page moves), `pageMotion`
  (page slides), `swipeBack`, `sheetMotion` (dragging pop-ups), `checkOpening`,
  `leave` (animate out), `light` (Home's drifting light), `theme` (light or dark),
  `hooks` (reduced motion, reveal, count up). `components/motion/` has the pieces:
  `Collapsible`, `Instrument` (odometer), `BulletTrack`, `Rolling`, `RingCheck`,
  `Reveal`, `Reflow`, `Light`.

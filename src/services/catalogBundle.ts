import { timedFetch } from './timedFetch'
import { toTrimVersion, uniqueVersions, type TrimVersion } from './trimCatalog'

// Make/model/trim lists bundled at deploy time from the EPA's full vehicle list
// (scripts/build-vehicle-catalog.mjs), one static file per make. A make's file
// is one same-origin request, cached by the service worker, so the model and
// trim pickers fill instantly and work offline. Anything the bundle lacks (no
// file in local dev, a model year EPA hasn't published, heavy-duty trucks EPA
// doesn't rate) falls back to the live lookups.

// [id, displ, cylinders, trany, drive, turbo, supercharged, atvType, fuelType]
export type BundleRow = [number, number | null, number | null, string, string, 0 | 1, 0 | 1, string, string]

export interface MakeBundle {
  make: string
  years: Record<string, Record<string, BundleRow[]>>
}

/** Same rule as catalogSlug() in scripts/build-vehicle-catalog.mjs. */
export function catalogSlug(make: string): string {
  return make.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const loads = new Map<string, Promise<MakeBundle | null>>()

/** The make's bundle, or null when there isn't one (or it can't load). */
export function loadMakeBundle(make: string): Promise<MakeBundle | null> {
  const slug = catalogSlug(make)
  if (!slug) return Promise.resolve(null)
  let load = loads.get(slug)
  if (!load) {
    // A missing file can come back as the dev server's index.html, so a parse
    // failure counts as "no bundle" too.
    load = timedFetch(`./catalog/${slug}.json`)
      .then((res) => (res.ok ? (res.json() as Promise<MakeBundle>) : null))
      .then((bundle) => (bundle?.years ? bundle : null))
      .catch(() => null)
    loads.set(slug, load)
    // Don't remember a failure: the next pick retries (e.g. back online).
    load.then((bundle) => {
      if (!bundle) loads.delete(slug)
    })
  }
  return load
}

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

// Ignores punctuation so EPA's "F150" sorts among NHTSA's "F-250", "F-350"
// instead of after every hyphenated name.
const byName = (a: string, b: string) =>
  squash(a).localeCompare(squash(b), undefined, { numeric: true }) || a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/** Models EPA rated for this year, sorted; empty when the year isn't bundled. */
export function bundleModels(bundle: MakeBundle, year: number): string[] {
  return Object.keys(bundle.years[year] ?? {}).sort(byName)
}

/** Same model name, ignoring punctuation ("F-150" is EPA's "F150"). */
export function sameModel(a: string, b: string): boolean {
  return squash(a) === squash(b)
}

/** Takes either spelling: the picker shows NHTSA's once its list arrives. */
export function bundleTrims(bundle: MakeBundle, year: number, model: string): TrimVersion[] {
  const models = bundle.years[year] ?? {}
  const key = model in models ? model : Object.keys(models).find((name) => sameModel(name, model))
  const rows = key ? models[key] : []
  return uniqueVersions(
    rows.map(([id, displ, cylinders, trany, drive, turbo, supercharged, atvType, fuelType]) =>
      toTrimVersion({ id, displ, cylinders, trany, drive, tCharger: turbo === 1, sCharger: supercharged ? 'S' : null, atvType, fuelType }),
    ),
  )
}

/**
 * Adds NHTSA models EPA doesn't rate (F-250, Ram 2500) to the bundled list,
 * and uses NHTSA's spelling for models both have ("F-150" over EPA's "F150"),
 * so the list reads one way and matches what a VIN decode stores.
 */
export function mergeModelNames(bundled: string[], live: string[]): string[] {
  const names = new Map(bundled.map((name) => [squash(name), name]))
  for (const name of live) names.set(squash(name), name)
  return [...names.values()].sort(byName)
}

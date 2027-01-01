import type { MaintenanceCategory, ReminderRule } from '../types'

/** The services in the order people look for them, for the log form's list and
 * chips. Everything but "Other" is in exactly one group (a test checks). */
export const SERVICE_GROUPS: { title: string; categories: MaintenanceCategory[] }[] = [
  { title: 'Oil and filters', categories: ['oil-change', 'engine-air-filter', 'cabin-air-filter', 'fuel-filter'] },
  {
    title: 'Tires and wheels',
    categories: ['tire-rotation', 'tire-balancing', 'wheel-alignment', 'tire-inspection', 'tire-replacement'],
  },
  {
    title: 'Fluids',
    categories: [
      'brake-fluid',
      'coolant',
      'transmission-fluid',
      'cvt-fluid',
      'power-steering-fluid',
      'transfer-case-fluid',
      'differential-fluid',
    ],
  },
  { title: 'Checks', categories: ['brake-inspection', 'battery-check', 'multi-point-inspection'] },
  { title: 'Plugs, belts and wipers', categories: ['spark-plugs', 'timing-belt', 'serpentine-belt', 'wiper-blades'] },
]

/** Parts only some cars have. The rest (tires, alignment...) fit every car. */
const ONLY_SOME_CARS = new Set<MaintenanceCategory>([
  'oil-change',
  'engine-air-filter',
  'fuel-filter',
  'transmission-fluid',
  'cvt-fluid',
  'power-steering-fluid',
  'transfer-case-fluid',
  'differential-fluid',
  'spark-plugs',
  'timing-belt',
  'serpentine-belt',
])

/** Services this car may not have: parts only some cars have that are not on its
 * schedule, or are marked not needed. No schedule at all tells us nothing. */
export function notOnSchedule(rules: Pick<ReminderRule, 'category' | 'override'>[]): Set<MaintenanceCategory> {
  if (!rules.length) return new Set()
  const has = new Set(rules.filter((r) => r.override?.kind !== 'not-needed').map((r) => r.category))
  return new Set([...ONLY_SOME_CARS].filter((c) => !has.has(c)))
}

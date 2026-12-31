// ---------------------------------------------------------------------------
// The only prices Coast may show: in Check, and in the shop brief of a repair
// or a scheduled service. PURE data.
//
// The rule (David, 2026-12-30): no price without a source we can name.
//  - Every figure is RepairPal's published US average range for that exact job,
//    parts and labor, before tax and fees. Each page read "Estimates last
//    updated September 3, 2026". Page: https://repairpal.com/estimator/<page>
//  - Where another national source covers the same job, the two have to land
//    near each other: Kelley Blue Book (dealer repair orders, March 2025, and
//    its undated guide pages), CarMD (2024), AAA (October 2026). A job is left
//    out when RepairPal starts about 1.7 times or more above the other's top.
//    Left out on purpose: battery, oxygen sensor, thermostat, catalytic
//    converter, EVAP purge valve, oil change, coolant change, fuel filter,
//    wiper blades.
//  - No national figure found for exactly this job: tire replacement, brake
//    fluid flush, CVT fluid, power steering fluid, transfer case fluid.
//  - No dealer or DIY parts prices: no source gives those as national figures
//    for these jobs.
//
// Refreshing: re-read each page, change the numbers and PRICE_SOURCE together.
// ---------------------------------------------------------------------------

export const PRICE_SOURCE = { name: 'RepairPal', updated: 'September 2026' } as const

export interface RepairPrice {
  /** The job as a shop would name it on a quote. */
  label: string
  low: number
  high: number
  /** The last part of the RepairPal address the figure came from. */
  page: string
}

export const REPAIR_PRICES = {
  'brake-pads': { label: 'Brake pads', low: 335, high: 394, page: 'brake-pad-replacement-cost' },
  'brake-rotors': { label: 'Brake rotors', low: 574, high: 698, page: 'brake-rotor-replacement-cost' },
  'brake-caliper': { label: 'Brake caliper', low: 898, high: 968, page: 'brake-caliper-replacement-cost' },
  'brake-hose': { label: 'Brake hose', low: 204, high: 266, page: 'brake-hose-replacement-cost' },
  'master-cylinder': { label: 'Brake master cylinder', low: 656, high: 796, page: 'brake-master-cylinder-replacement-cost' },
  'wheel-bearing': { label: 'Wheel bearing', low: 346, high: 504, page: 'wheel-bearing-replacement-cost' },
  'cv-axle': { label: 'CV axle', low: 1283, high: 1381, page: 'cv-axle-replacement-cost' },
  'drive-belt': { label: 'Drive belt', low: 154, high: 212, page: 'serpentine-belt-replacement-cost' },
  'u-joint': { label: 'U-joint', low: 331, high: 406, page: 'u-joint-replacement-cost' },
  'engine-mount': { label: 'Engine mount', low: 643, high: 798, page: 'engine-mount-replacement-cost' },
  'code-diagnosis': { label: 'Check engine diagnosis', low: 125, high: 183, page: 'check-engine-light-diagnosis-testing-cost' },
  'ignition-coil': { label: 'Ignition coil', low: 238, high: 320, page: 'ignition-coil-replacement-cost' },
  'spark-plugs': { label: 'Spark plugs', low: 288, high: 399, page: 'spark-plug-replacement-cost' },
  'fuel-pump': { label: 'Fuel pump', low: 1344, high: 1513, page: 'fuel-pump-replacement-cost' },
  'oil-pressure-sensor': { label: 'Oil pressure sensor', low: 207, high: 261, page: 'oil-pressure-sensor-replacement-cost' },
  'valve-cover-gasket': { label: 'Valve cover gasket', low: 375, high: 514, page: 'valve-cover-gasket-replacement-cost' },
  'oil-pan-gasket': { label: 'Oil pan gasket', low: 583, high: 798, page: 'oil-pan-gasket-replacement-cost' },
  'radiator-hose': { label: 'Radiator hose', low: 498, high: 558, page: 'radiator-hose-replacement-cost' },
  'water-pump': { label: 'Water pump', low: 891, high: 1135, page: 'water-pump-replacement-cost' },
  radiator: { label: 'Radiator', low: 1368, high: 1550, page: 'radiator-replacement-cost' },
  'head-gasket': { label: 'Head gasket', low: 2572, high: 3386, page: 'head-gasket-replacement-cost' },
  alternator: { label: 'Alternator', low: 809, high: 1088, page: 'alternator-replacement-cost' },
  starter: { label: 'Starter', low: 565, high: 796, page: 'starter-replacement-cost' },
  'wheel-speed-sensor': { label: 'Wheel speed sensor', low: 234, high: 310, page: 'wheel-speed-sensor-replacement-cost' },
  'tire-pressure-sensor': { label: 'Tire pressure sensor', low: 240, high: 299, page: 'tpms-sensor-replacement-cost' },
  'tie-rod': { label: 'Tie rod', low: 258, high: 300, page: 'tie-rod-replacement-cost' },
  'ball-joint': { label: 'Ball joint', low: 307, high: 452, page: 'suspension-ball-joint-replacement-cost' },
  'power-steering-pump': { label: 'Power steering pump', low: 841, high: 940, page: 'power-steering-pump-replacement-cost' },
  alignment: { label: 'Wheel alignment', low: 186, high: 273, page: 'wheel-alignment-cost' },
  'ac-recharge': { label: 'AC recharge', low: 285, high: 369, page: 'ac-recharge-cost' },
  'ac-compressor': { label: 'AC compressor', low: 1081, high: 1463, page: 'ac-compressor-replacement-cost' },
  'cabin-filter': { label: 'Cabin air filter', low: 91, high: 114, page: 'cabin-air-filter-replacement-cost' },
  'blower-motor': { label: 'Blower motor', low: 383, high: 435, page: 'blower-motor-replacement-cost' },
  'blend-door-actuator': { label: 'Blend door actuator', low: 452, high: 592, page: 'hvac-blend-door-actuator-replacement-cost' },
  'transmission-fluid': { label: 'Transmission fluid change', low: 294, high: 356, page: 'transmission-fluid-change-cost' },
  'transmission-replacement': { label: 'Transmission replacement', low: 6238, high: 6764, page: 'transmission-replacement-cost' },
  'tire-rotation': { label: 'Tire rotation', low: 49, high: 72, page: 'tire-rotation-cost' },
  'engine-air-filter': { label: 'Engine air filter', low: 79, high: 99, page: 'air-filter-replacement-cost' },
  'timing-belt': { label: 'Timing belt', low: 918, high: 1338, page: 'timing-belt-replacement-cost' },
  'differential-fluid': { label: 'Differential fluid change', low: 144, high: 179, page: 'drive-axle-assembly-drain-refill-cost' },
  'battery-test': { label: 'Battery test', low: 49, high: 72, page: 'battery-test-cost' },
} as const satisfies Record<string, RepairPrice>

export type RepairId = keyof typeof REPAIR_PRICES

export function pricesFor(ids: readonly RepairId[]): RepairPrice[] {
  return ids.map((id) => REPAIR_PRICES[id])
}

/** Says what the figures are and where they came from. Shown under them. */
export const PRICE_NOTE = `US averages for parts and labor, before tax. Your car and area can differ. Source: ${PRICE_SOURCE.name}, ${PRICE_SOURCE.updated}.`

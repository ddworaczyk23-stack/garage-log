import { timedFetch } from './timedFetch'
import { canonicalVehicleId } from '../domain/vehicleIdentity'
import type { VehicleIdentity } from '../types'
import type { VehicleTraits } from '../db/traitTemplates'

// VIN -> vehicle identity, via NHTSA's free vPIC "decodevinvalues" API. Real
// network call (no key, CORS-enabled). NOTE: this endpoint's `Results` is a
// single flat object with named fields (Make/Model/ModelYear/Trim/...) — not
// the `{Variable, Value}[]` shape used by vPIC's plain `/decodevin/` endpoint.
interface VpicDecodedVehicle {
  ModelYear?: string
  Make?: string
  Model?: string
  Trim?: string
  Series?: string
  BodyClass?: string
  DisplacementL?: string
  EngineCylinders?: string
  FuelTypePrimary?: string
  DriveType?: string
  Turbo?: string
  ElectrificationLevel?: string
  TransmissionStyle?: string
  /** Comma-separated codes, "0" when clean. */
  ErrorCode?: string
}

// A VIN carries a check digit, so vPIC can tell when a character is wrong. It
// still answers with its best guess: 1 = check digit doesn't match, 2-5 = it
// corrected or found wrong characters, 400 = characters no VIN has.
const TYPO_CODES = ['1', '2', '3', '4', '5', '400']

export interface VinDecodeError {
  ok: false
  error: string
}

export interface VinDecodeSuccess {
  ok: true
  identity: VehicleIdentity
  /** A warning, not an error: some real VINs fail the check too. */
  looksMistyped: boolean
  // Best-effort prefill only — vPIC's free-text fields vary in completeness
  // and phrasing, so the Add Car form still shows these as editable, not final.
  suggestedEngine?: string
  suggestedDrivetrain?: string
  suggestedTraits?: Partial<VehicleTraits>
}

export type VinDecodeResult = VinDecodeSuccess | VinDecodeError

export async function decodeVin(vin: string): Promise<VinDecodeResult> {
  const trimmed = vin.trim().toUpperCase()
  if (trimmed.length !== 17) {
    return { ok: false, error: 'A VIN is 17 characters.' }
  }

  let body: { Results?: VpicDecodedVehicle[] }
  try {
    const res = await timedFetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${encodeURIComponent(trimmed)}?format=json`,
    )
    if (!res.ok) {
      return { ok: false, error: `The VIN lookup isn’t working right now (error ${res.status}). Try again, or use Manual entry.` }
    }
    body = (await res.json()) as { Results?: VpicDecodedVehicle[] }
  } catch {
    return {
      ok: false,
      error: 'Couldn’t reach the VIN lookup. Check your connection and try again, or use Manual entry.',
    }
  }
  const result = body.Results?.[0]
  const year = Number(result?.ModelYear)
  const make = result?.Make?.trim() || ''
  const model = result?.Model?.trim() || ''
  const trim = result?.Trim?.trim() || result?.Series?.trim() || 'Base'
  const style = result?.BodyClass?.trim() || undefined

  if (!year || !make || !model) {
    return { ok: false, error: 'We couldn’t find a car for that VIN. Check it for a typo, or use Manual entry.' }
  }

  const identity: VehicleIdentity = {
    vin: trimmed,
    year,
    make,
    model,
    trim,
    style,
    canonicalVehicleId: canonicalVehicleId({ year, make, model, trim }),
  }

  const displacement = result?.DisplacementL?.trim()
  const cylinders = result?.EngineCylinders?.trim()
  const fuelType = result?.FuelTypePrimary?.trim()
  const suggestedEngine =
    [displacement && `${Number(displacement).toFixed(1)}L`, cylinders && `${cylinders}-cyl`, fuelType]
      .filter(Boolean)
      .join(' ') || undefined
  const suggestedDrivetrain = result?.DriveType?.trim() || undefined
  const electrification = result?.ElectrificationLevel?.toLowerCase() ?? ''
  const turbo = result?.Turbo?.toLowerCase() ?? ''
  const transmission = result?.TransmissionStyle?.toLowerCase() ?? ''
  const drive = suggestedDrivetrain?.toLowerCase() ?? ''
  const suggestedTraits: Partial<VehicleTraits> = {}
  // Hybrid first: vPIC hybrids read "HEV (Strong Hybrid Electric Vehicle)",
  // which also contains "electric".
  if (electrification.includes('hybrid')) suggestedTraits.power = 'hybrid'
  else if (electrification.includes('bev') || fuelType?.toLowerCase() === 'electric') suggestedTraits.power = 'ev'
  else if (fuelType?.toLowerCase().includes('diesel')) suggestedTraits.power = 'diesel'
  else if (turbo === 'yes' || turbo === 'true') suggestedTraits.power = 'turbo'
  else if (fuelType) suggestedTraits.power = 'gas'
  if (transmission.includes('cvt')) suggestedTraits.trans = 'cvt'
  else if (transmission.includes('dual') || transmission.includes('dct') || transmission.includes('dsg')) suggestedTraits.trans = 'dct'
  else if (transmission.includes('manual')) suggestedTraits.trans = 'manual'
  else if (transmission.includes('automatic')) suggestedTraits.trans = 'auto'
  if (drive.includes('4wd') || drive.includes('4x4') || drive.includes('4-wheel')) suggestedTraits.drive = '4wd'
  else if (drive.includes('awd') || drive.includes('all-wheel')) suggestedTraits.drive = 'awd'
  else if (drive.includes('fwd') || drive.includes('front-wheel')) suggestedTraits.drive = 'fwd'
  else if (drive.includes('rwd') || drive.includes('rear-wheel')) suggestedTraits.drive = 'rwd'

  const codes = (result?.ErrorCode ?? '').split(',').map((c) => c.trim())
  const looksMistyped = codes.some((c) => TYPO_CODES.includes(c))

  return { ok: true, identity, looksMistyped, suggestedEngine, suggestedDrivetrain, suggestedTraits }
}

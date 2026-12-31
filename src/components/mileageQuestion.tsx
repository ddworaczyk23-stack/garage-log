import { useState } from 'preact/hooks'
import { getMileagePoints } from '../db/events'
import { formatMiles, formatShortDate } from '../domain/format'
import { mileageClash } from '../domain/mileage'

/**
 * One question before a mileage that looks like a typo is saved. `ask` is true
 * when the form should stop and show `note`; pressing save again with the same
 * numbers goes through.
 */
export function useMileageQuestion(vehicleId: string, existing?: { id: string; date: string; miles: number }) {
  const [asked, setAsked] = useState<{ date: string; miles: number; text: string } | null>(null)

  async function ask(date: string, miles: number): Promise<boolean> {
    if (existing && existing.date === date && existing.miles === miles) return false
    if (asked && asked.date === date && asked.miles === miles) return false
    const clash = mileageClash({ date, miles }, await getMileagePoints(vehicleId, existing?.id))
    if (!clash) {
      setAsked(null)
      return false
    }
    setAsked({
      date,
      miles,
      text: `${formatMiles(miles)} is much ${clash.kind === 'low' ? 'lower' : 'higher'} than the ${formatMiles(clash.than.miles)} logged for ${formatShortDate(clash.than.date)}. Is that right?`,
    })
    return true
  }

  /** Whether the numbers in the form are the ones the question is about. */
  const pending = (date: string, miles: number | null) => asked != null && asked.date === date && asked.miles === miles
  return { ask, pending, text: asked?.text }
}

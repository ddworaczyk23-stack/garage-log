import { db } from './db'
import { getVehicleReminders } from './summary'
import { getMilestoneContext } from './milestones'
import {
  milestoneEntry,
  reminderEntries,
  visitCalendarItems,
  type CalendarItem,
} from '../domain/calendar'
import { milestoneOverview } from '../domain/milestones'
import { vehicleLabel } from '../domain/vehicle'

/**
 * Gather the current device's upcoming calendar items. Kept outside the UI so
 * the future live feed can reuse the exact same selection and projection.
 *
 * `since`: the day this calendar or these alerts were switched on. An event
 * whose day has passed is only kept (visitCalendarItems) when it was announced,
 * so its day must be later than that. Left out when nothing was announced
 * before (a downloaded file): what is still ahead then gets its own event.
 */
export async function collectCalendarItems(
  vehicleId: string | undefined,
  asOf: Date,
  since?: string,
): Promise<CalendarItem[]> {
  const vehicles = vehicleId
    ? [await db.vehicles.get(vehicleId)].filter((v) => !!v)
    : await db.vehicles.toArray()
  const appUrl = `${location.origin}${location.pathname}`
  const out: CalendarItem[] = []
  for (const v of vehicles) {
    if (!v) continue
    const name = vehicleLabel(v)
    const [reminders, ctx] = await Promise.all([getVehicleReminders(v.id), getMilestoneContext(v.id)])
    const mileage = ctx?.mileage
    const entries = reminderEntries(reminders, asOf, mileage?.annualMileage)
    if (mileage) {
      const { next } = milestoneOverview(mileage.miles, ctx.profile, v.milestones)
      const checkup = milestoneEntry(v.id, next, mileage.annualMileage, asOf)
      if (checkup) entries.push(checkup)
    }
    const logged = mileage?.lastActual.asOfDate
    const changedOn = since != null && logged ? (logged > since ? logged : since) : undefined
    out.push(...visitCalendarItems({ id: v.id, name, changedOn }, entries, asOf, appUrl))
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
}

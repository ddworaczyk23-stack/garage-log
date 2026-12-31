import { db } from './db'
import { importServiceRecords, type ImportableRecord } from './importHistory'
import type { RoughBaseline } from '../domain/catchUp'
import type { MaintenanceCategory } from '../types'

/**
 * Save the answers to "When was it last done?". Rough ones only set where the
 * reminder counts from, flagged as a guess: they never become history entries.
 * Services read from Carfax are real, so they are logged like any import. All
 * or nothing.
 */
export async function saveCatchUp(
  vehicleId: string,
  rough: { category: MaintenanceCategory; baseline: RoughBaseline }[],
  records: ImportableRecord[],
): Promise<void> {
  await db.transaction('rw', [db.events, db.reminderRules, db.concerns], async () => {
    for (const { category, baseline } of rough) {
      await db.reminderRules.update(`${vehicleId}:${category}`, {
        lastDoneDate: baseline.date,
        lastDoneMiles: baseline.miles,
        lastDoneGuessFrom: baseline.guessFrom,
      })
    }
    await importServiceRecords(vehicleId, records)
  })
}

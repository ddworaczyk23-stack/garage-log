import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { saveCatchUp } from '../src/db/catchUp'
import { deleteEvent, recordCompletedEvent } from '../src/db/events'
import { getVehicleReminders } from '../src/db/summary'
import { addVehicle } from '../src/db/vehicleOnboarding'
import { catchUpQuestions, latestServices, LONG_AGO, roughBaseline, roughDate } from '../src/domain/catchUp'
import { looksLikeCarfaxDashboard, parseHistoryText } from '../src/domain/importHistory'
import { serviceVerdict } from '../src/domain/verdict'

const TODAY = new Date('2026-12-31T12:00:00')
const MILEAGE = { miles: 48000, annualMileage: 12000 }

// The Carfax app's History screen as a picture reader returns it: icons become
// stray marks, and the app's bottom bar hides part of the last visit.
const SCREEN = `10:12 # 1:03 8 &®
{ Garage History CHS
Add Service Record
Main Street Garage >
10/21/2026 - 47,349 mi
Services Completed
Vehicle serviced
Antifreeze/coolant flushed/changed
Cooling system serviced
and 1 more service.
@ Upload Receipt S¢ Rate Service
Quick Instant Oil Change >
10/13/2026 - 47,258 mi
Services Completed
Vehicle serviced
Oil and filter changed
@® Upload Receipt S’¢ Rate Service
Sl, Corner Tire >
08/27/2026 - 45,530 mi
Services Completed
Brakes checked
Tires rotated
Oil and filter changed
(5% 1} FP) [re
Dashboard History Schedule Costs Shops`

describe('one Carfax screenshot', () => {
  it('gives the newest visit for each service and says what Carfax left out', () => {
    const { found, shortened } = latestServices(parseHistoryText(SCREEN), '2026-12-31')
    expect(found.map((f) => [f.category, f.date, f.miles])).toEqual([
      ['coolant', '2026-10-21', 47349],
      ['oil-change', '2026-10-13', 47258],
      ['brake-inspection', '2026-08-27', 45530],
      ['tire-rotation', '2026-08-27', 45530],
    ])
    expect(shortened).toEqual(['2026-10-21'])
  })

  it('leaves out a date that has not happened yet, and asks for a missing mileage', () => {
    const { found } = latestServices(parseHistoryText(SCREEN), '2026-10-01')
    expect(found.map((f) => f.category)).toEqual(['brake-inspection', 'tire-rotation', 'oil-change'])
    const text = 'Corner Tire\n08/27/2026 - Not reported\nServices Completed\nTires rotated'
    expect(latestServices(parseHistoryText(text), '2026-12-31').found[0]).toMatchObject({ date: '2026-08-27', miles: null })
  })

  it('finds nothing on the dashboard, and knows it is the dashboard', () => {
    const text = 'Dashboard\n103,266\nOil Change 2\nV0nths Left\nTread Life Remaining 2\nBrake Inspection 6'
    expect(latestServices(parseHistoryText(text), '2026-12-31').found).toEqual([])
    expect(looksLikeCarfaxDashboard(text)).toBe(true)
  })
})

describe('rough answers', () => {
  it('uses the middle of the range, and counts the mileage back', () => {
    expect(roughBaseline('quarter', TODAY, MILEAGE)).toEqual({ date: '2026-10-31', miles: 46000, guessFrom: '2026-10-01' })
    expect(roughBaseline('older', TODAY, { miles: 5000, annualMileage: 12000 })).toMatchObject({ miles: 0, guessFrom: LONG_AGO })
    expect(roughBaseline('month', TODAY, null).miles).toBeNull()
  })
  it('are worded as rough', () => {
    expect(roughDate('2026-10-31', '2026-10-01')).toBe('around Oct 2026')
    expect(roughDate('2025-07-01', LONG_AGO)).toBe('over a year ago')
  })
})

describe('saving', () => {
  let id: string
  const oil = async () => (await db.reminderRules.get(`${id}:oil-change`))!
  const log = (date: string, odometerMiles: number) =>
    recordCompletedEvent({ vehicleId: id, kind: 'maintenance', date, odometerMiles, category: 'oil-change', title: 'Oil' })
  const guess = () =>
    saveCatchUp(id, [{ category: 'oil-change', baseline: roughBaseline('quarter', TODAY, MILEAGE) }], [])

  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    const { vehicle } = await addVehicle({
      identity: { year: 2019, make: 'Toyota', model: 'Camry', trim: '' } as never,
      engine: '',
      drivetrain: '',
      currentMiles: 48000,
    })
    id = vehicle.id
  })

  it('sets the reminder without adding a made-up visit, and says it is an estimate', async () => {
    await guess()
    expect(await db.events.count()).toBe(0)
    expect(await oil()).toMatchObject({ lastDoneDate: '2026-10-31', lastDoneMiles: 46000 })
    const r = (await getVehicleReminders(id)).find((x) => x.rule.category === 'oil-change')!
    expect(serviceVerdict(r).sentence).toBe('Last done around Oct 2026, by your own estimate.')
    expect(catchUpQuestions(await db.reminderRules.toArray()).map((q) => q.category)).not.toContain('oil-change')
  })

  it('skips a job already answered on the schedule step', async () => {
    const answered = (await db.reminderRules.toArray()).map((rule) => rule.category === 'oil-change'
      ? { ...rule, override: { kind: 'already-replaced' as const, note: null, atDate: null, atMiles: 45000 } }
      : rule)
    expect(catchUpQuestions(answered).map((q) => q.category)).toEqual(['tire-rotation', 'brake-inspection'])
  })

  it('never states an exact overdue amount from a guess', async () => {
    await saveCatchUp(id, [{ category: 'oil-change', baseline: roughBaseline('older', new Date(), MILEAGE) }], [])
    const r = (await getVehicleReminders(id)).find((x) => x.rule.category === 'oil-change')!
    expect(serviceVerdict(r)).toMatchObject({
      headline: 'Likely past due.',
      sentence: 'Last done over a year ago, by your own estimate.',
    })
  })

  it('gives way to a real visit it could have meant, even a slightly older one', async () => {
    await guess()
    await log('2026-10-05', 45100)
    expect(await oil()).toMatchObject({ lastDoneDate: '2026-10-05', lastDoneMiles: 45100 })
    expect((await oil()).lastDoneGuessFrom).toBeUndefined()
  })

  it('outlasts older history being logged and deleted', async () => {
    await guess()
    const old = await log('2025-03-01', 30000)
    expect((await oil()).lastDoneDate).toBe('2026-10-31')
    await deleteEvent(old)
    expect((await oil()).lastDoneDate).toBe('2026-10-31')
  })

  it('logs services from a screenshot as real visits', async () => {
    const { found } = latestServices(parseHistoryText(SCREEN), '2026-12-31')
    await saveCatchUp(id, [], found.map((f) => ({ ...f, miles: f.miles! })))
    expect(await db.events.count()).toBe(3) // brakes and tires were one visit
    expect(await oil()).toMatchObject({ lastDoneDate: '2026-10-13', lastDoneMiles: 47258 })
  })
})

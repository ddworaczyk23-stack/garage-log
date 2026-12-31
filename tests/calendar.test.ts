import { describe, it, expect } from 'vitest'
import {
  buildCalendar,
  localAlerts,
  MAX_LOCAL_ALERTS,
  calendarText,
  milestoneEntry,
  reminderDueDate,
  reminderEntries,
  visitCalendarItems,
} from '../src/domain/calendar'
import type { ComputedReminder } from '../src/domain/reminderEngine'
import type { MilestoneView } from '../src/domain/milestones'

const asOf = new Date('2026-10-13T12:00:00')

function rem(over: Partial<ComputedReminder> & { id?: string; label?: string } = {}): ComputedReminder {
  const { id = 'veh-1:oil-change', label = 'Engine oil & filter', ...rest } = over
  return {
    rule: { id, label, vehicleId: id.split(':')[0] } as ComputedReminder['rule'],
    status: 'completed',
    interval: { miles: 5000, months: 6, conditionBased: false } as ComputedReminder['interval'],
    lastDone: { date: null, miles: null },
    dueAtMiles: 45000,
    dueAtDate: null,
    milesRemaining: 3000,
    daysRemaining: null,
    odometerStale: false,
    projectedDueDate: null,
    reason: 'On track.',
    ...rest,
  }
}

describe('reminderDueDate', () => {
  it('takes the earlier of the date-based and projected due dates', () => {
    expect(reminderDueDate(rem({ dueAtDate: '2027-01-01', projectedDueDate: '2026-12-01' }), asOf)).toBe('2026-12-01')
    expect(reminderDueDate(rem({ dueAtDate: '2026-11-01', projectedDueDate: '2026-12-01' }), asOf)).toBe('2026-11-01')
  })
  it('skips not-applicable and undated items', () => {
    expect(reminderDueDate(rem({ status: 'not-applicable', dueAtDate: '2027-01-01' }), asOf)).toBeNull()
    expect(reminderDueDate(rem(), asOf)).toBeNull()
  })
  it('works out the day the miles ran out', () => {
    expect(reminderDueDate(rem({ milesRemaining: -100 }), asOf, 36500)).toBe('2026-10-12')
    expect(reminderDueDate(rem({ milesRemaining: 0 }), asOf, 36500)).toBe('2026-10-13')
  })
})

const logged = { lastDone: { date: '2026-06-01', miles: 40000 } }
const events = (reminders: ComputedReminder[], over: { changedOn?: string; at?: Date; url?: string } = {}) =>
  visitCalendarItems(
    { id: 'veh-1', name: 'F-150', changedOn: over.changedOn },
    reminderEntries(reminders, over.at ?? asOf),
    over.at ?? asOf,
    over.url,
  )
const rotation = (date: string) => rem({ ...logged, id: 'veh-1:tire-rotation', label: 'Tire rotation', projectedDueDate: date, dueAtMiles: 103530 })
const inspection = (date: string) => rem({ ...logged, id: 'veh-1:multi-point-inspection', label: 'Multi-point inspection', projectedDueDate: date })
const oil = (date: string) => rem({ ...logged, projectedDueDate: date })

describe('visitCalendarItems', () => {
  it('puts three services due within 4 days in one event on the first due date', () => {
    const items = events([oil('2027-02-03'), rotation('2027-01-31'), inspection('2027-02-01')], { url: 'https://x/' })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      uid: 'veh-1:2027-01-31@garage-log',
      date: '2027-01-31',
      title: 'F-150: Tire rotation + 2 more (est.)',
      url: 'https://x/#/vehicle/veh-1',
    })
    expect(items[0].description.split('\n')).toEqual([
      'Tire rotation (by Jan 31, due at 103,530 mi)',
      'Multi-point inspection (by Feb 1, due at 45,000 mi)',
      'Engine oil & filter (by Feb 3, due at 45,000 mi)',
      'Dates estimated from your average mileage.',
    ])
  })

  it('measures 7 days from the first service, so events never chain', () => {
    const items = events([rotation('2027-01-01'), inspection('2027-01-08'), oil('2027-01-09')])
    expect(items.map((it) => [it.date, it.services?.length ?? 1])).toEqual([['2027-01-01', 2], ['2027-01-09', 1]])
  })

  it('skips never-logged, past and out-of-horizon items', () => {
    expect(
      events([
        rem({ id: 'veh-1:brake-inspection', projectedDueDate: '2026-11-01' }), // never logged
        rem({ ...logged, dueAtDate: '2026-10-01' }),
        rem({ ...logged, id: 'veh-1:coolant', dueAtDate: '2028-01-01' }),
      ]),
    ).toEqual([])
  })

  it('a single item links straight to its service page', () => {
    const [item] = events([rem({ ...logged, dueAtDate: '2027-01-05' })], { url: 'https://x/' })
    expect(item).toMatchObject({ title: 'F-150: Engine oil & filter', url: 'https://x/#/service/veh-1:oil-change' })
    expect(item.description).toBe('Engine oil & filter (due at 45,000 mi)')
  })

  it('an ignored event stays on its day instead of coming back as a new one', () => {
    const services = [rotation('2027-01-31'), inspection('2027-02-01'), oil('2027-02-03')]
    const at = new Date('2027-02-01T12:00:00')
    expect(events(services, { at, changedOn: '2026-12-01' })).toEqual(events(services))
    // Gone once everything in it is past.
    expect(events(services, { at: new Date('2027-02-04T12:00:00'), changedOn: '2026-12-01' })).toEqual([])
  })

  it('what is left gets a new event when something was logged since', () => {
    const at = new Date('2027-02-01T12:00:00')
    const items = events([rotation('2027-01-31'), inspection('2027-02-02'), oil('2027-02-03')], { at, changedOn: '2027-02-01' })
    expect(items.map((it) => [it.date, it.services?.length])).toEqual([['2027-02-02', 2]])
  })

  it('takes in a checkup due around the same time', () => {
    const items = visitCalendarItems(
      { id: 'veh-1', name: 'F-150' },
      [
        ...reminderEntries([oil('2027-01-31')], asOf),
        { uid: 'c', date: '2027-02-05', label: '60k checkup', detail: '15 items', estimated: true, hash: '#/milestone/veh-1/60000' },
      ],
      asOf,
    )
    expect(items).toHaveLength(1)
    expect(items[0].description).toContain('60k checkup (by Feb 5, 15 items)')
  })
})

describe('milestoneEntry', () => {
  const next: MilestoneView = { miles: 60000, name: '60k checkup', state: 'upcoming', milesAway: 6000, checkedCount: 0, totalCount: 15 }
  it('projects the next upcoming milestone', () => {
    const it = milestoneEntry('veh-2', next, 12000, asOf)
    expect(it?.uid).toBe('veh-2:milestone-60000@garage-log')
    expect(it?.date.startsWith('2027-04')).toBe(true) // ~half a year out
  })
  it('keeps its date once the app calls it due, 3,000 miles early, through the day itself', () => {
    const due = (milesAway: number) => milestoneEntry('v', { ...next, state: 'due', milesAway }, 36500, asOf)
    expect(due(2000)?.date).toBe('2026-11-02')
    expect(due(0)?.date).toBe('2026-10-13')
    // Passed: no event of its own.
    expect(visitCalendarItems({ id: 'v', name: 'F-150', changedOn: '2026-09-01' }, [due(-500)!], asOf)).toEqual([])
  })
  it('skips finished or unprojectable milestones', () => {
    expect(milestoneEntry('v', { ...next, state: 'done' }, 12000, asOf)).toBeNull()
    expect(milestoneEntry('v', { ...next, state: 'skipped' }, 12000, asOf)).toBeNull()
    expect(milestoneEntry('v', null, 12000, asOf)).toBeNull()
  })
})

describe('buildCalendar', () => {
  const ics = buildCalendar(
    [{ uid: 'a@garage-log', date: '2026-12-31', title: 'Truck: Oil, filter; check', description: 'Line one\nmore '.repeat(10) }],
    asOf,
  )

  it('produces a CRLF iCalendar with an all-day event and two alarms', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n')
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n')
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1)
    expect(ics).toContain('TRIGGER:PT9H')
    expect(ics).not.toMatch(/[^\r]\n/)
  })

  it('escapes text and folds long lines to 75 octets', () => {
    expect(ics).toContain('SUMMARY:Truck: Oil\\, filter\\; check')
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(ics).toContain('\\n')
  })
})

describe('calendarText', () => {
  it('renders one item per line, grouped by vehicle name', () => {
    expect(
      calendarText([
        { uid: 'rogue', date: '2026-11-02', title: 'Rogue: Tire rotation', description: '' },
        { uid: 'f150-later', date: '2026-11-04', title: 'F-150: Brakes', description: '' },
        { uid: 'f150-first', date: '2026-10-30', title: 'F-150: Oil change (est.)', description: '' },
      ]),
    ).toBe('Oct 30 - F-150: Oil change (est.)\nNov 4 - F-150: Brakes\nNov 2 - Rogue: Tire rotation')
  })

  it('does not mutate the supplied item array', () => {
    const items = [
      { uid: 'later', date: '2026-11-02', title: 'Rogue: Tires', description: '' },
      { uid: 'first', date: '2026-10-30', title: 'F-150: Oil', description: '' },
    ]
    calendarText(items)
    expect(items.map((item) => item.uid)).toEqual(['later', 'first'])
  })
})

describe('localAlerts', () => {
  const item = (date: string, title = date, url?: string) => ({ uid: date, date, title, description: 'd', url })

  it('alerts at 9am local on the due day, earliest first, with the in-app route', () => {
    const alerts = localAlerts(
      [item('2026-12-01', 'later'), item('2026-11-01', 'sooner', 'capacitor://localhost/#/service/veh-1:oil-change')],
      asOf,
    )
    expect(alerts.map((a) => a.title)).toEqual(['sooner', 'later'])
    expect(alerts[0]).toMatchObject({ id: 1, hash: '#/service/veh-1:oil-change' })
    expect(alerts[0].at.getHours()).toBe(9)
    expect(alerts[1].hash).toBeUndefined()
  })

  it("drops alerts whose 9am has passed, and caps the set for iOS's 64-pending limit", () => {
    // asOf is noon on 2026-10-13: today's 9am alert is gone, tomorrow's stays.
    expect(localAlerts([item('2026-10-13'), item('2026-10-14')], asOf).map((a) => a.title)).toEqual(['2026-10-14'])
    const many = Array.from({ length: 80 }, (_, i) => item(`2027-01-${String((i % 28) + 1).padStart(2, '0')}`))
    expect(localAlerts(many, asOf)).toHaveLength(MAX_LOCAL_ALERTS)
  })
})

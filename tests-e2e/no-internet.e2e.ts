import { addCar, expect, logForm, openCar, save, section, test } from './app'

test('with no internet, Coast opens and saves', async ({ page, context }) => {
  await page.goto('/')
  await addCar(page, { year: '2021', make: 'Honda', model: 'Civic', miles: '30000' })
  // The first visit has to finish storing the app on the phone.
  await page.evaluate(() => navigator.serviceWorker.ready)

  await context.setOffline(true)
  await page.reload()
  await openCar(page, 'Civic')
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  await logForm(page).getByLabel('Date').fill('2026-01-15')
  await logForm(page).getByLabel('Odometer').fill('29000')
  await save(page)

  await page.reload()
  await openCar(page, 'Civic')
  await section(page, 'Maintenance log').click()
  await expect(page.locator('.event-row')).toContainText('29,000 mi')
})

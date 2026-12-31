import { addCar, expect, openCar, section, test } from './app'

const HISTORY = [
  'Valvoline', 'Date', '06/23/2024', 'Odometer', '45,170 mi', 'Services Performed',
  'Vehicle serviced', 'Oil and filter changed', 'Tires rotated',
  'Take 5 Oil Change', 'Date', '12/23/2023', 'Odometer', 'Not reported', 'Services Performed',
  'Brakes checked',
].join('\n')

test('import a pasted history, fix a missing mileage, and import it again without doubles', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.getByRole('link', { name: 'Import service history' }).click()

  const paste = async () => {
    await page.locator('.import-textarea').fill(HISTORY)
    await page.getByRole('button', { name: 'Preview' }).click()
  }
  await paste()
  await expect(page.getByRole('button', { name: 'Import 2 services' })).toBeVisible()
  await page.getByRole('button', { name: /^Edit date and mileage for Brakes checked/ }).click()
  await page.getByLabel('Mileage for Brakes checked').fill('38000')
  await page.getByRole('button', { name: 'Import 3 services' }).click()
  await expect(page.getByText('Imported 2 visits')).toBeVisible()

  await page.getByRole('button', { name: 'Import more' }).click()
  await paste()
  await expect(page.getByText('Already logged')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Import 0 services' })).toBeDisabled()

  await openCar(page, 'Camry')
  await section(page, 'Maintenance log').click()
  await expect(page.locator('.event-row')).toHaveCount(2)
})

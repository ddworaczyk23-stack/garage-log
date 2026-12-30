import { addCar, daysAgo, expect, logForm, openCar, photos, save, section, tab, test } from './app'

const CAMRY = { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' }

test('add a car, log an oil change with two photos, and find it all after a restart', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)

  await page.getByRole('button', { name: 'Log last oil change' }).click()
  const form = logForm(page)
  await form.getByLabel('Date').fill(daysAgo(10))
  await form.getByLabel('Odometer').fill('47500')
  await form.getByLabel('Cost').fill('64.50')
  // One at a time, like a phone's camera: the second must not replace the first.
  for (const photo of await photos(page, 'receipt.png', 'sticker.png')) {
    await form.locator('input[type=file]').setInputFiles(photo)
  }
  await save(page)

  await page.reload()
  await openCar(page, 'Camry')
  await section(page, 'Maintenance log').click()
  const entry = page.locator('.event-row')
  await expect(entry).toHaveCount(1)
  await expect(entry).toContainText('47,500 mi')
  await expect(entry).toContainText('Files: 2')
  await expect(entry).toContainText('$64.50')

  await section(page, 'Glovebox').click()
  await page.getByTitle(/^sticker/).click()
  const picture = page.getByRole('dialog').getByRole('img', { name: /sticker/ })
  await expect(picture).toBeVisible()
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
})

test('an old oil change shows up as due on Home, and logging a new one clears it', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)
  const log = async (days: number, miles: string) => {
    const form = logForm(page)
    await form.getByLabel('Date').fill(daysAgo(days))
    await form.getByLabel('Odometer').fill(miles)
    await save(page)
  }
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  await log(700, '20000')

  await tab(page, 'Home').click()
  await expect(page.locator('.app-main')).toContainText(/book soon/i)

  await openCar(page, 'Camry')
  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page.locator('#vd-log-sheet').getByRole('button', { name: 'Service' }).click()
  await log(0, '48000')

  await tab(page, 'Home').click()
  await expect(page.locator('.app-main')).toContainText('Camry')
  await expect(page.locator('.app-main')).not.toContainText(/book soon/i)
})

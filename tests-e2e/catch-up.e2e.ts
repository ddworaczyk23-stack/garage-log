import type { Page } from '@playwright/test'
import { daysAgo, expect, openCar, section, tab, test } from './app'

/** Add a Camry and stop on "When was it last done?". */
async function addCamry(page: Page) {
  await page.goto('/')
  await tab(page, 'Vehicles').click()
  await page.getByRole('link', { name: 'Add a car' }).click()
  await page.getByRole('button', { name: 'Manual entry' }).click()
  await page.getByLabel(/^Year/).selectOption('2019')
  await page.locator('select', { hasText: 'Choose make' }).selectOption({ label: 'Other (type it in)' })
  await page.getByRole('textbox', { name: 'Make' }).fill('Toyota')
  await page.getByRole('textbox', { name: 'Model' }).fill('Camry')
  await page.getByRole('button', { name: 'Next: review schedule' }).click()
  await page.getByLabel('Current miles').fill('48000')
  await page.getByRole('button', { name: 'Add car' }).click()
  await expect(page.getByRole('heading', { name: 'When was it last done?' })).toBeVisible()
}

/** A picture laid out like the Carfax app's History screen. */
async function historyScreenshot(page: Page) {
  const us = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8)}/${iso.slice(0, 4)}`
  const visits = [
    ['Main Street Garage', daysAgo(60), '46,349', 'Vehicle serviced', 'Antifreeze/coolant flushed/changed', 'and 1 more service.'],
    ['Quick Instant Oil Change', daysAgo(75), '46,258', 'Vehicle serviced', 'Oil and filter changed'],
    ['Corner Tire', daysAgo(120), '44,530', 'Brakes checked', 'Tires rotated'],
  ]
  const list = await page.context().newPage()
  await list.setContent(`<meta name="viewport" content="width=device-width"><body style="margin:0;background:#000;color:#fff;font:17px Arial;padding:14px">${visits
    .map(
      ([shop, date, miles, ...services]) => `<div style="background:#1c1c1e;margin-bottom:14px;padding:18px 14px;line-height:22px">
        <div style="color:#6b9bf4">${shop}</div><p>${us(date)} - ${miles} mi</p><b>Services Completed</b>
        ${services.map((s) => `<div>${s}</div>`).join('')}
        <div style="color:#6b9bf4;margin-top:16px">Upload Receipt &nbsp; &nbsp; Rate Service</div></div>`,
    )
    .join('')}</body>`)
  const buffer = await list.screenshot()
  await list.close()
  return { name: 'history.png', mimeType: 'image/png', buffer }
}

test('rough answers set the reminders without inventing visits', async ({ page }) => {
  await addCamry(page)
  await page.getByRole('group', { name: 'Oil change' }).getByRole('button', { name: '1 to 3 mo ago' }).click()
  await page.getByRole('group', { name: 'Tire rotation' }).getByRole('button', { name: 'Over a year' }).click()
  await page.getByRole('group', { name: 'Brakes checked' }).getByRole('button', { name: 'Not sure' }).click()
  await page.getByRole('button', { name: 'Save 2 answers' }).click()

  await expect(page.locator('.vd-masthead')).toContainText('Camry')
  await expect(page.getByRole('button', { name: 'Log last oil change' })).toHaveCount(0)
  await expect(page.getByText('from your estimate').first()).toBeVisible()
  await page.reload()
  await openCar(page, 'Camry')
  await section(page, 'Maintenance log').click()
  await expect(page.locator('.event-row')).toHaveCount(0)
})

test('one Carfax screenshot fills the answers in and logs the visits', async ({ page }) => {
  await addCamry(page)
  await page.getByLabel('Use a screenshot').setInputFiles(await historyScreenshot(page))
  await expect(page.getByText('Filled in from your screenshot.')).toBeVisible({ timeout: 25_000 })
  await expect(page.getByRole('button', { name: /^Change Oil change: .* 46,258 mi/ })).toBeVisible()
  await expect(page.getByText(/Carfax left some services out/)).toBeVisible()
  await page.getByRole('button', { name: 'Save 4 answers' }).click()

  await expect(page.locator('.vd-masthead')).toContainText('Camry')
  await section(page, 'Maintenance log').click()
  await expect(page.locator('.event-row')).toHaveCount(3)
})

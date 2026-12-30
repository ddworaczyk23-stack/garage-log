import { addCar, expect, openCar, photos, section, test } from './app'

test('a backup brings cars and photos back on an empty phone', async ({ page, browser }, testInfo) => {
  await page.goto('/')
  await addCar(page, { year: '2017', make: 'Subaru', model: 'Outback', miles: '90000' })
  await section(page, 'Glovebox').click()
  await page.getByLabel('Add vehicle document').setInputFiles(await photos(page, 'insurance.png'))
  await expect(page.getByTitle(/^insurance/)).toBeVisible()

  await page.goto('/#/backup')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download backup' }).click()
  const file = testInfo.outputPath('backup.json')
  await (await downloading).saveAs(file)

  const other = await browser.newContext({ ...testInfo.project.use, ...testInfo.project.use.contextOptions })
  await other.route((url) => url.hostname !== 'localhost', (route) => route.abort())
  const phone = await other.newPage()
  await phone.goto('/#/backup')
  await phone.locator('input[type=file]').setInputFiles(file)
  await phone.getByRole('button', { name: 'Replace all data & restore' }).click()
  // It saves a copy of what is there before it replaces anything.
  const copy = phone.waitForEvent('download')
  await phone.getByRole('button', { name: 'Yes, save a copy first' }).click()
  await copy
  await phone.getByRole('button', { name: 'I saved it, restore now' }).click()
  await phone.getByRole('button', { name: 'Yes, replace everything now' }).click()
  await expect(phone.getByText(/Restore complete/)).toBeVisible()

  await phone.reload()
  await openCar(phone, 'Outback')
  await expect(phone.getByText('90,000 mi').first()).toBeVisible()
  await section(phone, 'Glovebox').click()
  const thumb = phone.getByRole('img', { name: /insurance/ })
  await expect(thumb).toBeVisible()
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await other.close()
})

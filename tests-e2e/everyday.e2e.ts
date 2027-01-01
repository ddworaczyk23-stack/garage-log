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
  await expect(entry).toContainText('2 files')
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

test('a mileage that looks like a typo is asked about once, then saved', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)
  const log = page.getByRole('button', { name: 'Log', exact: true })
  await log.click()
  await page.locator('#vd-log-sheet').getByRole('button', { name: 'Service' }).click()
  const form = logForm(page)
  await form.getByLabel('Odometer').fill('480')
  await form.locator('button[type=submit]').click()
  await expect(form.getByRole('alert')).toContainText('480 mi is much lower than the 48,000 mi')

  // Fixing it clears the question; the wrong number can still be kept on purpose.
  await form.getByLabel('Odometer').fill('48010')
  await expect(form.getByRole('alert')).toBeHidden()
  await form.getByLabel('Odometer').fill('480')
  await form.getByRole('button', { name: 'Yes, save it' }).click()
  await expect(page.getByRole('status').filter({ hasText: /logged/ })).toBeAttached()
  await expect(log).toBeFocused()
})

test('an empty Documents page takes a first file', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)
  await tab(page, 'Docs').click()
  const [card] = await photos(page, 'insurance.png')
  // By name: the car page, still there for a moment, has a file button too.
  await page.getByLabel('Add a file').setInputFiles(card)
  await expect(page.locator('.app-main')).toContainText('insurance')
})

test('Documents names the file that could not be saved, even after others were', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)
  // The phone runs out of room after the first file.
  await page.evaluate(() => {
    const put = (name: 'add' | 'put') => {
      const real = IDBObjectStore.prototype[name]
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, value: { name?: string }, ...rest: [IDBValidKey?]) {
        if (JSON.stringify(value).includes('second')) throw new DOMException('full', 'QuotaExceededError')
        return real.call(this, value, ...rest)
      }
    }
    put('add')
    put('put')
  })
  await tab(page, 'Docs').click()
  await page.getByLabel('Add a file').setInputFiles(await photos(page, 'first.png', 'second.png'))
  await expect(page.getByRole('alert')).toContainText('second.png')
  await expect(page.locator('.app-main')).toContainText('first')
})

test('a service page shows its schedule once and names each visit by date', async ({ page }) => {
  await page.goto('/')
  await addCar(page, CAMRY)
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  await logForm(page).getByLabel('Date').fill(daysAgo(10))
  await logForm(page).getByLabel('Odometer').fill('47500')
  await save(page)

  await page.reload()
  await openCar(page, 'Camry')
  await page.goto((await page.locator('a[href^="#/service/"][href$=":oil-change"]').first().getAttribute('href'))!)
  const facts = page.locator('.sd-facts')
  await expect(facts).toContainText('Next due')
  await expect(facts).not.toContainText('Last done')
  const visit = page.locator('.sd .event-row')
  await expect(visit).toHaveCount(1)
  await expect(visit).toContainText('47,500 mi')
  await expect(visit).not.toContainText('—')

  // Edit opens the interval in place, and the new one shows straight away.
  await page.getByRole('button', { name: 'Edit schedule' }).click()
  await page.getByLabel('Custom interval (mi)').fill('4321')
  await page.locator('.vd-rule-editor button[type=submit]').click()
  await expect(facts).toContainText('4,321 mi')
})

test('one visit, several services: fill in from one line, add a service, edit it later', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page.locator('#vd-log-sheet').getByRole('button', { name: 'Service' }).click()
  const form = logForm(page)

  // Enter fills in the fields and saves nothing yet.
  await form.getByLabel('Quick fill').fill('Tire rotation at Jiffy Lube, $45.99')
  await form.getByLabel('Quick fill').press('Enter')
  await expect(form.getByLabel('What was done')).toHaveValue('tire-rotation')
  await expect(form.getByLabel('Cost')).toHaveValue('45.99')
  await expect(form.getByLabel('Shop', { exact: true })).toHaveValue('Jiffy Lube')

  // Only what fits this car, until the rest is asked for.
  const also = form.getByRole('button', { name: /Also done in this visit/ })
  await also.click()
  await expect(form.getByRole('button', { name: 'Timing belt' })).toHaveCount(0)
  await form.getByRole('button', { name: /not on this car/ }).click()
  await expect(form.getByRole('button', { name: 'Timing belt' })).toBeVisible()
  await form.getByRole('button', { name: 'Brake inspection' }).click()
  await also.click()
  await expect(also).toContainText('Brake inspection')
  await save(page)

  // Editing opens the folds that hold something.
  await section(page, 'Maintenance log').click()
  await page.getByRole('button', { name: /^Edit Tire rotation at Jiffy/ }).click()
  await expect(logForm(page).getByRole('button', { name: 'Brake inspection', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(logForm(page).getByLabel('Name in your history')).toHaveValue('Tire rotation at Jiffy Lube, $45.99')
})

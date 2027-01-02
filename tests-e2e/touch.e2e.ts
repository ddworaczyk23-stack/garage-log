import type { Page } from '@playwright/test'
import { addCar, daysAgo, expect, logForm, openCar, photos, save, tab, test } from './app'

// How the app answers a finger. Real touches, not the shortcuts the other
// tests use, so the browser decides between scrolling and pulling.

test.use({ contextOptions: { reducedMotion: 'no-preference' } })

/** Drag one finger from a point straight down (or up, if `by` is negative). */
async function drag(page: Page, x: number, y: number, by: number, { steps = 12, hold = 0, back = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page)
  const at = (now: number) => [{ x, y: now, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y) })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + (by * i) / steps) })
    await page.waitForTimeout(16)
  }
  // A quick flick the other way, right before letting go.
  if (back) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + by - back) })
  if (hold) await page.waitForTimeout(hold)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

const sheet = (page: Page) => page.locator('dialog.sheet:not(.is-leaving)')

async function openLogForm(page: Page) {
  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page.locator('#vd-log-sheet').getByRole('button', { name: 'Service' }).click()
  // Before it starts to rise it also reads 0, so wait for the rise first.
  await expect(sheet(page)).toHaveClass(/is-in/)
  await expect.poll(() => sheet(page).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)).toBe(0)
}

/** A spot in the form itself, well below its header. */
async function inForm(page: Page) {
  const box = (await sheet(page).locator('.sheet-body').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + 90 }
}

test('the log form can be pulled shut from anywhere, but not by accident', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await openLogForm(page)
  const spot = await inForm(page)

  // A short pull, held still: it settles back.
  await drag(page, spot.x, spot.y, 60, { hold: 150 })
  await expect.poll(() => sheet(page).evaluate((el) => el.style.transform)).toBe('')
  await expect(sheet(page)).toBeVisible()

  // Scrolled down, the same pull scrolls the form.
  await sheet(page).getByRole('button', { name: /Also done in this visit/ }).click()
  const body = sheet(page).locator('.sheet-body')
  // The fold opens over a moment, so there is not enough to scroll right away.
  await expect.poll(() => body.evaluate((el) => (el.scrollTop = 200) && el.scrollTop)).toBeGreaterThan(100)
  await drag(page, spot.x, spot.y, 80, { hold: 150 })
  await expect(sheet(page)).toBeVisible()
  expect(await sheet(page).evaluate((el) => el.style.transform)).toBe('')

  // From the top, a long pull that is flicked back up at the end stays open,
  // and the page behind is dim again. (The speed itself: motion.test.ts.)
  await body.evaluate((el) => (el.scrollTop = 0))
  await drag(page, spot.x, spot.y, 380, { steps: 6, back: 24 })
  await page.waitForTimeout(450)
  await expect(sheet(page)).toBeVisible()
  expect(await sheet(page).evaluate((el) => getComputedStyle(el, '::backdrop').opacity)).toBe('1')

  // Without the flick back, it closes.
  await drag(page, spot.x, spot.y, 380)
  await expect(sheet(page)).toHaveCount(0)

  // With something typed in, it asks first.
  await openLogForm(page)
  await sheet(page).getByLabel('Cost').filter({ visible: true }).fill('12')
  await drag(page, spot.x, spot.y, 380)
  await expect(page.getByText('Discard what you entered?')).toBeVisible()
})

test('tapping the tab you are on goes back to the top', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 420 })
  await page.goto('/')
  await tab(page, 'Settings').click()
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  await page.waitForTimeout(500)
  await page.evaluate(() => scrollTo(0, 300))
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
  await tab(page, 'Settings').click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
})

test('deleting an entry takes it off the list', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.reload()
  await openCar(page, 'Camry')
  await page.getByRole('button', { name: 'Maintenance log' }).click()
  await expect(page.locator('.odometer-row')).toHaveCount(1)
  await page.locator('.odometer-row').getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Delete this reading' }).click()
  await page.getByRole('button', { name: 'Yes, delete it' }).click()
  await expect(page.locator('.odometer-row')).toHaveCount(0)
})

test('a photo can be pulled shut, unless its tags were typed in', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  const form = logForm(page)
  await form.getByLabel('Date').fill(daysAgo(10))
  await form.getByLabel('Odometer').fill('47500')
  await form.locator('input[type=file]').setInputFiles((await photos(page, 'receipt.png'))[0])
  await save(page)
  await tab(page, 'Docs').click()

  const viewer = page.locator('dialog.modal-backdrop:not(.is-leaving)')
  const pull = async () => {
    await page.getByRole('button', { name: /receipt/ }).click()
    await page.waitForTimeout(500)
    const box = (await viewer.locator('.modal-preview').boundingBox())!
    return () => drag(page, box.x + box.width / 2, box.y + 30, 330)
  }
  await (await pull())()
  await expect(viewer).toHaveCount(0)

  const again = await pull()
  await viewer.getByPlaceholder('e.g. warranty, receipt').fill('oil')
  await viewer.locator('.modal-panel').evaluate((el) => (el.scrollTop = 0))
  await again()
  await page.waitForTimeout(500)
  await expect(viewer).toBeVisible()
})

test('a tapped row stays shaded while the next page slides in', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.getByRole('button', { name: 'Estimated schedule' }).click()
  await page.waitForTimeout(500)
  // The old page is a picture that lasts under half a second: note it as it goes up.
  await page.evaluate(() => {
    new MutationObserver(() => {
      const row = document.querySelector<HTMLElement>('.page-ghost [data-pressed]')
      if (row) document.body.dataset.shade = getComputedStyle(row).backgroundColor
    }).observe(document.querySelector('.page-ghost-slot')!, { childList: true })
  })
  await page.locator('.vd-row-hit').first().tap({ position: { x: 200, y: 14 } })
  await expect(page.locator('body')).toHaveAttribute('data-shade', /0\.0[1-5]/)
})

test('the light on Home does not jump when leaving and coming back', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  const starts = () =>
    page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'light-drift').map((a) => a.startTime))
  await expect(page.locator('.light')).toHaveCount(0)
  await tab(page, 'Home').click()
  await expect.poll(starts).toEqual([0])
  // While Home fades out, its picture carries the light on from the same point.
  const during = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('.bottom-nav a[href="#/vehicles"]')!.click()
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame)
      const light = document.querySelector('.page-ghost .light > i')
      if (light) return light.getAnimations().map((a) => a.startTime)
    }
    return null
  })
  expect(during).toEqual([0])
})

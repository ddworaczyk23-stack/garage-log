import { addCar, daysAgo, expect, logForm, openCar, save, tab, test } from './app'

test('Check is its own screen, and the X goes back to where it was opened', async ({ page }) => {
  const bar = page.locator('.bottom-nav')
  const close = page.getByRole('button', { name: 'Close Check' })
  const vehicles = page.getByRole('heading', { name: 'Vehicles', exact: true })

  await page.goto('/')
  await addCar(page, { year: '2020', make: 'Ford', model: 'F-150', miles: '61000' })
  // One car: nothing to choose, so it opens on the first question.
  await tab(page, 'Start a check').click()
  await expect(page.getByRole('heading', { name: 'What’s going on?' })).toBeVisible()
  await page.getByRole('button', { name: /A dashboard light/ }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'What’s going on?' })).toBeVisible()
  await close.click()
  await expect(bar).toBeVisible()

  await addCar(page, { year: '2020', make: 'Nissan', model: 'Rogue', miles: '48000' })
  await tab(page, 'Home').click()
  await tab(page, 'Vehicles').click()
  await expect(vehicles).toBeVisible()
  await tab(page, 'Start a check').click()
  await expect(page.getByRole('heading', { name: 'Which car?' })).toBeVisible()
  await expect(bar).toBeHidden()

  // Straight out again.
  await close.click()
  await expect(vehicles).toBeVisible()
  await expect(bar).toBeVisible()

  // From deep inside: one tap still leaves, and Back does not lead into Check again.
  await tab(page, 'Start a check').click()
  await page.locator('.app-main .vehicle-row').first().click()
  await page.getByRole('button', { name: /A dashboard light/ }).click()
  await page.getByRole('button', { name: /Check engine/ }).click()
  await close.click()
  await expect(vehicles).toBeVisible()
  await expect(close).toBeHidden()
  await page.goBack()
  await expect(page).toHaveURL(/\/#?\/?$/)
  await expect(bar).toBeVisible()
})

test('after a reload inside Check, the X goes Home', async ({ page }) => {
  await page.goto('/#/check')
  await expect(page.getByRole('heading', { name: 'Which car?' })).toBeVisible()
  await page.getByRole('button', { name: 'Close Check' }).click()
  await expect(page.locator('.bottom-nav')).toBeVisible()
  await expect(page).toHaveURL(/#\/$/)
})

const TRUCK = { year: '2020', make: 'Ford', model: 'F-150', miles: '61000' }

test('a "Fix now" answer is saved even when Check is closed right away', async ({ page }) => {
  await page.goto('/')
  await addCar(page, TRUCK)
  const ask = async () => {
    await tab(page, 'Start a check').click()
    await page.getByRole('button', { name: /A braking noise/ }).click()
    await page.getByRole('button', { name: /grind/i }).click()
    await expect(page.getByText('Saved to F-150.')).toBeVisible()
    // A screen reader starts at the answer, not back at the top of the app.
    await expect(page.locator('.page-title')).toBeFocused()
  }
  await ask()
  await page.getByRole('button', { name: 'Close Check' }).click()
  await openCar(page, 'F-150')
  await expect(page.locator('.app-main')).toContainText(/fix now/i)

  // The same answer again is not listed twice, and there is nothing to undo.
  await ask()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeHidden()
})

test('Undo takes a saved "Fix now" answer off the car', async ({ page }) => {
  await page.goto('/')
  await addCar(page, TRUCK)
  await tab(page, 'Start a check').click()
  await page.getByRole('button', { name: /A braking noise/ }).click()
  await page.getByRole('button', { name: /grind/i }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Saved to F-150.')).toBeHidden()
  await page.getByRole('button', { name: 'Close Check' }).click()
  await openCar(page, 'F-150')
  await expect(page.locator('.vd-rail')).not.toContainText(/needs attention now/i)
})

test('a quote can be checked from the first screen, and Back retraces it', async ({ page }) => {
  await page.goto('/')
  await addCar(page, TRUCK)
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  await logForm(page).getByLabel('Date').fill(daysAgo(700))
  await logForm(page).getByLabel('Odometer').fill('40000')
  await save(page)

  await tab(page, 'Start a check').click()
  await page.getByRole('button', { name: /I got a quote/ }).click()
  await expect(page.getByRole('heading', { name: 'What is the quote for?' })).toBeFocused()
  await page.getByRole('button', { name: /A braking noise/ }).click()
  await page.getByRole('button', { name: /grind/i }).click()
  await expect(page.getByText('Got a quote? Check it.')).toBeVisible()
  await page.goBack()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'What is the quote for?' })).toBeVisible()

  await page.getByRole('link', { name: /oil/i }).click()
  await expect(page.getByRole('heading', { name: 'Check the quote.' })).toBeVisible()
  await expect(page).toHaveTitle('Check the quote · Coast')
  // Back returns to the list, to pick another job, and once more to the start.
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'What is the quote for?' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'What’s going on?' })).toBeVisible()
})

import { addCar, expect, tab, test } from './app'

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

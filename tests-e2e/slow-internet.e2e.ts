import { addCar, expect, openCar, tab, test } from './app'

// On 2026-12-29 a phone whose sync server never answered sat on the loading
// screen, "Adding…" never ended, and car pages stayed empty. This is a new
// phone in exactly that spot, with the opening animation on.
test.use({ internet: 'never answers', contextOptions: { reducedMotion: 'no-preference' } })

test('a sync server that never answers does not hold up opening, adding or showing a car', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#splash')).toHaveCount(0, { timeout: 8000 })
  await expect(tab(page, 'Vehicles')).toBeVisible()

  await addCar(page, { year: '2018', make: 'Mazda', model: 'CX-5', miles: '61000' })
  await page.reload()
  await openCar(page, 'CX-5')
  await expect(page.getByText('61,000 mi').first()).toBeVisible()
})

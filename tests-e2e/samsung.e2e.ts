import { expect, test } from './app'

const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)'

test.describe('in Samsung’s browser', () => {
  test.use({ userAgent: `${ANDROID} SamsungBrowser/31.0 Chrome/143.0.0.0 Mobile Safari/537.36` })

  test('Settings says how to stop it changing the colors', async ({ page }) => {
    await page.goto('/#/settings')
    await page.getByText('Colors look wrong?').click()
    await expect(page.getByText('Turn off “Force dark mode for web content”.')).toBeVisible()
  })
})

test('other browsers don’t get the Samsung tip', async ({ page }) => {
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: 'Theme' })).toBeVisible()
  await expect(page.getByText('Colors look wrong?')).toHaveCount(0)
})

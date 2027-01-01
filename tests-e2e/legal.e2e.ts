import { expect, test } from './app'

test('the privacy policy and terms open from Settings and by their own address', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('link', { name: 'Privacy policy' }).click()
  await expect(page.getByRole('heading', { name: 'How to delete your data' })).toBeVisible()
  await page.getByRole('link', { name: '‹ Settings' }).click()
  await page.getByRole('link', { name: 'Terms', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Coast is a guide, not a mechanic' })).toBeVisible()
  await page.goto('/#/privacy')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible()
})

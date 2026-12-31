import type { Page } from '@playwright/test'
import { addCar, daysAgo, expect, logForm, photos, save, tab, test } from './app'

// Two things that should feel finished: filtering Docs, and the emailed code.

test.use({ contextOptions: { reducedMotion: 'no-preference' }, permissions: ['clipboard-read', 'clipboard-write'] })

test('filtering Docs glides the files that stay and lands right', async ({ page }) => {
  await page.goto('/')
  await addCar(page, { year: '2019', make: 'Toyota', model: 'Camry', miles: '48000' })
  await page.getByRole('button', { name: 'Log last oil change' }).click()
  await logForm(page).getByLabel('Date').fill(daysAgo(10))
  await logForm(page).getByLabel('Odometer').fill('47500')
  await logForm(page).locator('input[type=file]').setInputFiles(await photos(page, 'tires.png', 'oil.png', 'brakes.png'))
  await save(page)
  await tab(page, 'Docs').click()
  const rows = page.locator('.doc-result-list > li')
  await expect(rows).toHaveCount(3)
  await page.waitForTimeout(500)

  // Look at the rows in the very moment the list changes.
  const last = (await rows.last().locator('.doc-result-name').textContent())!
  const from = (await rows.last().boundingBox())!.y
  const search = page.getByRole('searchbox', { name: 'Search documents' })
  const seen = await search.evaluate(async (el: HTMLInputElement, name) => {
    el.value = name
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((r) => requestAnimationFrame(r))
    return {
      top: document.querySelector('.doc-result-list > li')!.getBoundingClientRect().top,
      going: document.querySelectorAll('.reflow-gone > *').length,
    }
  }, last)
  expect(seen.going).toBe(2)
  expect(Math.abs(seen.top - from)).toBeLessThan(60) // it starts where it was

  await expect(rows).toHaveCount(1)
  await expect(page.locator('.reflow-gone > *')).toHaveCount(0)
  await expect.poll(async () => from - (await rows.first().boundingBox())!.y).toBeGreaterThan(100)

  await search.fill('nothing like this')
  await expect(page.getByText('No documents match these filters')).toBeVisible()
  await search.fill('')
  await expect(rows).toHaveCount(3)
})

/** A pretend sync server that takes any address and only the code 482913. */
async function pretendServer(page: Page) {
  const tried: string[] = []
  await page.route('https://sync.coast.test/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    const url = route.request().url()
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers })
    if (!url.endsWith('/token')) return route.fulfill({ status: 404, headers })
    const { otp } = route.request().postDataJSON() as { otp?: string }
    if (otp === undefined) return route.fulfill({ headers, json: { type: 'otp-sent', otp_id: '1' } })
    tried.push(otp)
    if (otp !== '482913') return route.fulfill({ status: 401, headers, body: 'Wrong code' })
    // Right code: hold the answer, the test ends here.
  })
  return tried
}

test('a pasted sign-in code signs in by itself, a typed one waits', async ({ page }) => {
  const tried = await pretendServer(page)
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByLabel('Email').fill('someone@example.com')
  await page.getByRole('button', { name: 'Email me a code' }).click()
  const box = page.getByLabel('Code')
  await expect(box).toBeFocused()

  await box.pressSequentially('1111')
  await page.waitForTimeout(300)
  expect(tried).toEqual([])
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('That code didn’t work')).toBeVisible()

  await page.evaluate(() => navigator.clipboard.writeText('482913'))
  await box.press('ControlOrMeta+a')
  await box.press('ControlOrMeta+v')
  await expect(page.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
  expect(tried).toEqual(['1111', '482913'])
})

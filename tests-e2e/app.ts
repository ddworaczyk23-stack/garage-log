import { test as base, expect, type Page } from '@playwright/test'

/** How everything outside Coast itself behaves (sync server, car lookups). */
type Internet = 'down' | 'never answers'

// Every test gets an empty phone. It fails if the app throws an error, and it
// can't reach the real internet.
export const test = base.extend<{ internet: Internet; errors: void }>({
  internet: ['down', { option: true }],
  context: async ({ context, internet }, use) => {
    await context.route(
      (url) => url.hostname !== 'localhost',
      (route) => (internet === 'down' ? route.abort() : new Promise<void>(() => {})),
    )
    await use(context)
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(String(error.stack ?? error)))
      await use()
      expect(errors, 'errors thrown by the app').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** YYYY-MM-DD, this many days ago, on the phone's own calendar. */
export function daysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/** Two real, different pictures, drawn by the browser. */
export async function photos(page: Page, ...names: string[]) {
  return Promise.all(
    names.map(async (name, i) => {
      const base64 = await page.evaluate((hue) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64
        const pen = canvas.getContext('2d')!
        pen.fillStyle = `hsl(${hue} 80% 50%)`
        pen.fillRect(0, 0, 64, 64)
        return canvas.toDataURL('image/png').split(',')[1]
      }, i * 120)
      return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
    }),
  )
}

export const tab = (page: Page, name: string) => page.locator('.bottom-nav').getByRole('link', { name })

/** Add a car by hand, from the Vehicles page to its own page. */
export async function addCar(page: Page, car: { year: string; make: string; model: string; miles: string }) {
  await tab(page, 'Vehicles').click()
  await page.getByRole('link', { name: 'Add a car' }).click()
  await page.getByRole('button', { name: 'Manual entry' }).click()
  await page.getByLabel(/^Year/).selectOption(car.year)
  // Typed in, so the test needs no car lookup.
  await page.locator('select', { hasText: 'Choose make' }).selectOption({ label: 'Other (type it in)' })
  await page.getByRole('textbox', { name: 'Make' }).fill(car.make)
  await page.getByRole('textbox', { name: 'Model' }).fill(car.model)
  await page.getByRole('button', { name: 'Next: review schedule' }).click()
  await page.getByLabel('Current miles').fill(car.miles)
  await page.getByRole('button', { name: 'Add car' }).click()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByText(`${car.model} is in your garage.`)).toBeVisible()
}

/** Open a car from the Vehicles list. */
export async function openCar(page: Page, model: string) {
  await tab(page, 'Vehicles').click()
  // Home links to cars too, and is still there for a moment after the tap.
  await expect(page.getByRole('heading', { name: 'Vehicles', exact: true })).toBeVisible()
  await page.locator('a[href^="#/vehicle/"]', { hasText: model }).click()
  await expect(page.locator('.vd-masthead')).toContainText(model)
}

/** Press Log in the open form and wait until Coast says it is saved. */
export async function save(page: Page) {
  await logForm(page).locator('button[type=submit]').click()
  await expect(page.getByRole('status').filter({ hasText: /logged · next due/ })).toBeAttached()
}

export const logForm = (page: Page) => page.locator('.event-form:visible')
export const section = (page: Page, title: string) => page.getByRole('button', { name: title })

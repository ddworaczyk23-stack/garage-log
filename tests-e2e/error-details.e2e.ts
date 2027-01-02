import { expect, test } from './app'

test('a broken screen offers its error details to copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Once `broken` is set, reading a car fails, like on a damaged database.
  await page.addInitScript(() => {
    for (const read of ['get', 'getAll', 'openCursor'] as const) {
      const real = IDBObjectStore.prototype[read] as (...args: unknown[]) => IDBRequest
      IDBObjectStore.prototype[read] = function (this: IDBObjectStore, ...args: unknown[]) {
        if (this.name === 'vehicles' && 'broken' in window) throw new Error('the disk said no')
        return real.apply(this, args)
      } as never
    }
  })
  await page.goto('/')
  await expect(page.locator('.bottom-nav')).toBeVisible()
  await page.evaluate(() => {
    Object.assign(window, { broken: true })
    location.hash = '#/vehicle/veh-3f2504e0-4f89-41d3-9a0c-0305e82c3301'
  })
  await expect(page.getByText('Something went wrong')).toBeVisible()
  await page.getByRole('button', { name: 'Copy error details' }).click()
  await expect(page.getByText('Copied. Paste it in an email to')).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('Screen: /vehicle/…')
  expect(copied).toContain('the disk said no')
})

test('when Coast cannot start, the details can be copied too', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new Error('storage is off') }
  })
  await page.goto('/')
  await expect(page.getByText("Coast couldn't start")).toBeVisible()
  await page.getByRole('button', { name: 'Copy error details' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('storage is off')
})

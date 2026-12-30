import { describe, expect, it } from 'vitest'
import { browserName, describeOpening } from '../src/motion/openingTimes'

describe('opening times', () => {
  it('gives each step its own time', () => {
    expect(describeOpening({ at: 0, saved: true, steps: { page: 200, code: 600, database: 900, cars: 1000, done: 2400 } }))
      .toBe('2.4 s: page 0.2 s, app 0.4 s, database 0.3 s, cars 0.1 s, opening screen 1.4 s')
  })
  it('says where an opening stopped, and that it came over the internet', () => {
    expect(describeOpening({ at: 0, saved: false, steps: { page: 200, code: 9000 } }))
      .toBe('Did not finish, waiting for database: page 0.2 s, app 8.8 s, from the internet')
  })
  it('copes with a screen that left before the database answered', () => {
    expect(describeOpening({ at: 0, steps: { page: 100, code: 200, done: 2900, database: 9000, cars: 9100 } }))
      .toBe('9.1 s: page 0.1 s, app 0.1 s, opening screen 2.7 s, database 6.1 s, cars 0.1 s')
  })
})

describe('browserName', () => {
  it('tells Samsung Internet from Chrome', () => {
    const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)'
    expect(browserName(`${android} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`)).toBe('Samsung Internet 28')
    expect(browserName(`${android} Chrome/143.0.0.0 Mobile Safari/537.36`)).toBe('Chrome 143')
    expect(browserName('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile Safari/604.1')).toBe('Safari 26')
  })
})

import { expect, it, describe } from 'vitest'
import { browserName } from '../src/domain/browser'

describe('browserName', () => {
  it('tells Samsung Internet from Chrome', () => {
    const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)'
    expect(browserName(`${android} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`)).toBe('Samsung Internet 28')
    expect(browserName(`${android} Chrome/143.0.0.0 Mobile Safari/537.36`)).toBe('Chrome 143')
    expect(browserName('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile Safari/604.1')).toBe('Safari 26')
  })
})

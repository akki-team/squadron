import { describe, expect, it } from 'vitest'
import { lateBy } from './slowness'

describe('lateBy', () => {
  it('ignores normal ticks and small jitter', () => {
    expect(lateBy(0, 100)).toBe(0)
    expect(lateBy(0, 299)).toBe(0)
  })
  it('reports a freeze', () => {
    expect(lateBy(0, 1100)).toBe(1000)
  })
  it('ignores a system sleep', () => {
    expect(lateBy(0, 3_600_000)).toBe(0)
  })
})

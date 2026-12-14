import { describe, expect, it } from 'vitest'
import { during, lateBy } from './slowness'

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

describe('during', () => {
  it('sums up what happened inside the freeze, in order', () => {
    const notes = [
      { at: 5, text: 'before' },
      { at: 10, text: 'event agent' },
      { at: 12, text: 'load_entries 300 ms' },
      { at: 15, text: 'event agent' },
      { at: 30, text: 'after' },
    ]
    expect(during(notes, 10, 20)).toBe('event agent ×2, load_entries 300 ms')
    expect(during(notes, 40, 50)).toBe('')
  })
})

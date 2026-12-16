import { describe, expect, it, vi } from 'vitest'
import { during, lateBy, mounting, notes } from './slowness'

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
  it('ignores the wake from a system sleep, whose clock only counts the resume', () => {
    expect(lateBy(0, 2351, 4_380_000)).toBe(0)
    expect(lateBy(0, 2351, 2360)).toBe(2251)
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

describe('mounting', () => {
  it('notes only a mount slow enough to matter', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const quick = mounting('Quick')
    const slow = mounting('Slow')
    now.mockReturnValue(1020)
    quick()
    now.mockReturnValue(1145)
    slow()
    now.mockRestore()
    expect(during(notes, 990, 1010)).toBe('mount Slow 145 ms')
  })
})

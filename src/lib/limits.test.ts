import { describe, expect, it, vi } from 'vitest'

vi.mock('./accounts.svelte', () => ({ OWN: 'claude' }))

const { exhausted, limitHit, limitsOf, track } = await import('./limits.svelte')

describe('limitHit', () => {
  it('reads the limit Claude Code names, not the one that resets', () => {
    expect(limitHit("You've hit your session limit · resets 2:20pm (Europe/Paris)")).toBe('session')
    expect(limitHit("You've hit your 5-hour limit · resets 3:50pm (Europe/Paris)")).toBe('session')
    expect(limitHit("You've hit your weekly limit · resets 10am (Europe/Paris)")).toBe('week')
    expect(limitHit("You've hit your org's monthly spend limit · run /usage-credits · your session limit resets 10:50am")).toBe('plan')
    expect(limitHit('API Error: 529 Overloaded')).toBeNull()
  })
})

describe('limits', () => {
  it('keeps the usage of each account apart', () => {
    track({ five_hour: { utilization: 1, resetsAt: 2000 } })
    track({ five_hour: { utilization: 0.2, resetsAt: 2000 } }, 'b')
    expect(limitsOf().five_hour?.utilization).toBe(1)
    expect(limitsOf('b').five_hour?.utilization).toBe(0.2)
    expect(exhausted('claude', 1_000_000)).toBe(true)
    expect(exhausted('b', 1_000_000)).toBe(false)
    expect(exhausted('claude', 3_000_000)).toBe(false)
  })
})

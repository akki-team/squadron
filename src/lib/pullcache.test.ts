import { describe, expect, it } from 'vitest'
import { markOf, stale, type Known } from './pullcache'
import type { Pull } from './pulls.svelte'

const pull = (fields: Partial<Pull> = {}) => ({ state: 'open', head: 'abc', updated: '1', approvals: 0, comments: 0, changes_requested: false, draft: false, title: 'T', checks: 'passing', ...fields }) as Pull
const known = (found: Pull | null, listed: Pull | null | undefined, at = 0): Known => ({ pull: found, mark: markOf(listed), at })

describe('stale', () => {
  it('asks the forge the first time', () => expect(stale(undefined, null, 0)).toBe(true))
  it('waits a minute when the lists of the project are missing', () => {
    expect(stale(known(pull(), undefined), undefined, 59_000)).toBe(false)
    expect(stale(known(pull(), undefined), undefined, 60_000)).toBe(true)
  })
  it('keeps an open pull request the lists show unchanged', () => expect(stale(known(pull(), pull()), pull(), 1e9)).toBe(false))
  it('asks again when the listed pull request moved', () => expect(stale(known(pull(), pull()), pull({ head: 'def' }), 0)).toBe(true))
  it('asks again while its checks are pending', () => expect(stale(known(pull({ checks: 'pending' }), pull()), pull(), 0)).toBe(true))
  it('asks once when it leaves the open lists', () => {
    expect(stale(known(pull(), pull()), null, 0)).toBe(true)
    expect(stale(known(pull({ state: 'merged' }), null), null, 1e9)).toBe(false)
  })
  it('never asks again for a branch without a pull request until one opens', () => {
    expect(stale(known(null, null), null, 1e9)).toBe(false)
    expect(stale(known(null, null), pull(), 0)).toBe(true)
  })
})

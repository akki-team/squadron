import { appendFileSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { instanceOf, limits, running, takeSlot } from './app.mjs'
import { answer, since, wrap } from './drive.mjs'

describe('dev instance names', () => {
  it('names an instance after its worktree, or after its checkout folder', () => {
    expect(instanceOf('/home/q/Projects/squadron/.claude/worktrees/pulls-review')).toBe('pulls-review')
    expect(instanceOf('/home/q/Projects/squadron-browser')).toBe('squadron-browser')
    expect(instanceOf('/home/q/Projects/Squadron Fix_2')).toBe('squadron-fix-2')
  })
})

describe('headless slots', () => {
  it('hand out free slots, refuse when live processes hold them all, and reclaim dead ones', () => {
    const dir = mkdtempSync(join(tmpdir(), 'slots-'))
    expect(takeSlot(dir, 2, 'a')).toBe(join(dir, '0'))
    expect(takeSlot(dir, 2, 'b')).toBe(join(dir, '1'))
    expect(takeSlot(dir, 2, 'c')).toBeUndefined()
    expect(running(dir)).toEqual(['a', 'b'])
    writeFileSync(join(dir, '1'), `${2 ** 30} b`)
    expect(running(dir)).toEqual(['a'])
    expect(takeSlot(dir, 2, 'c')).toBe(join(dir, '1'))
    expect(readdirSync(dir).sort()).toEqual(['0', '1'])
  })

  it('scale the slots and the free memory needed with the machine, unless set', () => {
    const GB = 2 ** 30
    expect(limits(4 * GB, {})).toEqual({ slots: 1, minFree: 1 * GB })
    expect(limits(8 * GB, {})).toEqual({ slots: 1, minFree: 2 * GB })
    expect(limits(26 * GB, {})).toEqual({ slots: 3, minFree: 4 * GB })
    expect(limits(64 * GB, {})).toEqual({ slots: 8, minFree: 4 * GB })
    expect(limits(64 * GB, { SQUADRON_DEV_SLOTS: '2', SQUADRON_DEV_MIN_FREE_GB: '6' })).toEqual({ slots: 2, minFree: 6 * GB })
  })
})

describe('drive scripts', () => {
  it('leave their value or their error under their id', async () => {
    const window: { __drive?: object[] } = {}
    await new Function('window', `return ${wrap('return 1 + 1', 'a1').slice(1)}`)(window)
    await new Function('window', `return ${wrap('throw new Error("no button")', 'a2').slice(1)}`)(window)
    const lines = `${JSON.stringify(window.__drive)}\n`
    expect(answer(lines, 'a1')).toEqual({ id: 'a1', value: 2 })
    expect(answer(lines, 'a2')?.error).toMatch(/^Error: no button/)
    expect(answer(lines, 'a3')).toBeUndefined()
  })

  it('find their answer after an earlier answer with multi-byte text', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'drive-')), 'answers')
    writeFileSync(file, `${JSON.stringify([{ id: 'b1', value: 'dev· ünïcødé 🚀' }])}\n`)
    const from = statSync(file).size
    appendFileSync(file, `${JSON.stringify([{ id: 'b2', value: 'ok' }])}\n`)
    expect(answer(since(file, from), 'b2')).toEqual({ id: 'b2', value: 'ok' })
  })
})

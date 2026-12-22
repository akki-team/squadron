import { beforeEach, expect, it, vi } from 'vitest'
import { copyKeys } from './clipboard'

const invoke = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

const press = (selection: string, init: Partial<KeyboardEvent>) => {
  let handler = (_: KeyboardEvent) => true
  copyKeys({ attachCustomKeyEventHandler: (h) => (handler = h), getSelection: () => selection })
  return handler({ type: 'keydown', key: 'C', ctrlKey: true, shiftKey: true, preventDefault: () => {}, ...init } as KeyboardEvent)
}

beforeEach(() => invoke.mockClear())

it('copies the terminal selection with Ctrl+Shift+C, once per press', () => {
  expect(press('ls -la', {})).toBe(false)
  expect(press('ls -la', { type: 'keyup' })).toBe(false)
  expect(invoke.mock.calls).toEqual([['copy_text', { text: 'ls -la' }]])
})

it('keeps the clipboard when nothing is selected', () => {
  expect(press('', {})).toBe(false)
  expect(invoke).not.toHaveBeenCalled()
})

it('leaves Ctrl+C and the paste keys to the terminal', () => {
  expect(press('ls -la', { key: 'c', shiftKey: false })).toBe(true)
  expect(press('ls -la', { key: 'V' })).toBe(true)
  expect(invoke).not.toHaveBeenCalled()
})

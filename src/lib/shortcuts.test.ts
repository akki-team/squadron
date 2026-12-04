import { describe, expect, it } from 'vitest'
import { binding, combo, defaultKeys, label, native, pressed, primary, usable } from './shortcuts'

const key = (key: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
})

describe('shortcuts', () => {
  it('reads a key combination', () => {
    expect(combo(key('e', { ctrlKey: true }))).toBe('Ctrl+E')
    expect(combo(key('K', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+K')
    expect(combo(key('Escape'))).toBe('Escape')
    expect(combo(key('Control', { ctrlKey: true }))).toBe('')
  })

  it('finds the quick open action and its override', () => {
    expect(pressed(key('f', { ctrlKey: true, shiftKey: true }), {}, false)).toBe('quickOpen')
    expect(pressed(key('f', { ctrlKey: true, shiftKey: true }), { quickOpen: 'Ctrl+P' }, false)).toBeUndefined()
  })

  it('finds the action, with overrides first', () => {
    expect(pressed(key('d', { ctrlKey: true }), {}, false)).toBe('diff')
    expect(pressed(key('d', { ctrlKey: true }), { diff: 'Alt+D' }, false)).toBeUndefined()
    expect(pressed(key('d', { altKey: true }), { diff: 'Alt+D' }, false)).toBe('diff')
    expect(pressed(key('k', { ctrlKey: true, shiftKey: true }), {}, false)).toBeUndefined()
    expect(binding({}, 'interrupt', false)).toBe('Escape')
    expect(pressed(key('ArrowLeft', { altKey: true }), {}, false)).toBe('back')
    expect(pressed(key('ArrowRight', { altKey: true }), {}, false)).toBe('forward')
  })

  it('uses Command on macOS', () => {
    expect(native('Ctrl+Shift+F', true)).toBe('Shift+Meta+F')
    expect(native('Ctrl+S', false)).toBe('Ctrl+S')
    expect(native('Ctrl+Meta+S', true)).toBe('Ctrl+Meta+S')
    expect(native('Escape', true)).toBe('Escape')
    expect(defaultKeys('newAgent', true)).toBe('Meta+N')
    expect(defaultKeys('quickOpen', true)).toBe('Shift+Meta+F')
    expect(defaultKeys('search', true)).toBe('Ctrl+Space')
    expect(defaultKeys('back', true)).toBe('Meta+ArrowLeft')
    expect(pressed(key('n', { metaKey: true }), {}, true)).toBe('newAgent')
    expect(pressed(key('F', { metaKey: true, shiftKey: true }), {}, true)).toBe('quickOpen')
    expect(pressed(key('n', { ctrlKey: true }), {}, true)).toBeUndefined()
    expect(pressed(key('n', { ctrlKey: true }), { newAgent: 'Ctrl+N' }, true)).toBe('newAgent')
    expect(primary({ ctrlKey: false, metaKey: true }, true)).toBe(true)
    expect(primary({ ctrlKey: true, metaKey: false }, true)).toBe(false)
    expect(primary({ ctrlKey: true, metaKey: false }, false)).toBe(true)
    expect(label('Shift+Meta+F', true)).toBe('⇧ ⌘ F')
  })

  it('refuses keys that would fire while typing', () => {
    expect(usable('Ctrl+E')).toBe(true)
    expect(usable('F5')).toBe(true)
    expect(usable('E')).toBe(false)
    expect(usable('Shift+E')).toBe(false)
    expect(usable('Shift+Meta+E')).toBe(true)
  })
})

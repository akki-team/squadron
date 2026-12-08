import { describe, expect, it } from 'vitest'
import { binding, clash, clicked, combo, defaultKeys, held, label, native, pressed, primary, usable } from './shortcuts'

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

  it('keeps contextual shortcuts out of the global ones', () => {
    expect(pressed(key('ArrowRight'), {}, false)).toBeUndefined()
    expect(pressed(key('Enter', { ctrlKey: true }), {}, false)).toBeUndefined()
    expect(binding({}, 'guess', false)).toBe('ArrowRight')
    expect(defaultKeys('comment', true)).toBe('Meta+Enter')
    expect(defaultKeys('selectCards', true)).toBe('Meta+Click')
  })

  it('accepts keys according to where the shortcut fires', () => {
    expect(usable('Tab', 'guess')).toBe(true)
    expect(usable('ArrowRight', 'newAgent')).toBe(false)
    expect(usable('G', 'guess')).toBe(false)
    expect(usable('Shift+G', 'send')).toBe(false)
    expect(usable('Alt+G', 'guess')).toBe(true)
    expect(usable('J', 'nextSubagent')).toBe(true)
    expect(usable('Alt+Click', 'link')).toBe(true)
    expect(usable('Shift+Click', 'selectAgents')).toBe(false)
    expect(usable('Ctrl+Click', 'send')).toBe(false)
    expect(usable('Enter', 'link')).toBe(false)
  })

  it('reports clashes inside a place and with global keys fired while typing', () => {
    expect(clash('send', 'guess')).toBe(true)
    expect(clash('comment', 'task')).toBe(false)
    expect(clash('newAgent', 'send')).toBe(true)
    expect(clash('forward', 'cardRight')).toBe(false)
    expect(clash('send', 'send')).toBe(false)
  })

  it('reads clicks with their modifiers', () => {
    expect(clicked(key('', { ctrlKey: true }))).toBe('Ctrl+Click')
    expect(held(key('', { altKey: true, shiftKey: true }), 'Alt+Click')).toBe(true)
    expect(held(key('', { ctrlKey: true }), 'Alt+Click')).toBe(false)
  })
})

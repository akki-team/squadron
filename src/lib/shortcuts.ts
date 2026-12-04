import { t, type Key } from './i18n/index.svelte'

export type Action = 'newAgent' | 'jump' | 'kanban' | 'editor' | 'terminal' | 'diff' | 'quickOpen' | 'sidebar' | 'find' | 'interrupt' | 'back' | 'forward' | 'search' | 'projects' | 'dictate' | 'quit'

export const ACTIONS: [Action, Key, string][] = [
  ['newAgent', 'common.newAgent', 'Ctrl+N'],
  ['jump', 'settings.actionJump', 'Ctrl+J'],
  ['kanban', 'settings.actionKanban', 'Ctrl+K'],
  ['editor', 'settings.actionEditor', 'Ctrl+E'],
  ['terminal', 'settings.actionTerminal', 'Ctrl+T'],
  ['diff', 'settings.actionDiff', 'Ctrl+D'],
  ['quickOpen', 'settings.actionQuickOpen', 'Ctrl+Shift+F'],
  ['sidebar', 'settings.actionSidebar', 'Ctrl+B'],
  ['find', 'settings.actionFind', 'Ctrl+F'],
  ['interrupt', 'settings.actionInterrupt', 'Escape'],
  ['back', 'settings.actionBack', 'Alt+ArrowLeft'],
  ['forward', 'settings.actionForward', 'Alt+ArrowRight'],
  ['search', 'settings.actionSearch', 'Ctrl+Space'],
  ['projects', 'settings.actionProjects', 'Ctrl+P'],
  ['dictate', 'settings.actionDictate', 'Ctrl+Shift+Space'],
  ['quit', 'settings.actionQuit', 'Ctrl+Q'],
]

export const MAC = typeof navigator !== 'undefined' && navigator.platform.startsWith('Mac')

const MAC_DEFAULTS: Partial<Record<Action, string>> = {
  search: 'Ctrl+Space',
  dictate: 'Ctrl+Shift+Space',
  back: 'Meta+ArrowLeft',
  forward: 'Meta+ArrowRight',
}

export const native = (keys: string, mac = MAC) => {
  const parts = keys.split('+')
  if (!mac || parts[0] !== 'Ctrl' || parts.length < 2 || parts.includes('Meta')) return keys
  const key = parts.pop()!
  return [...parts.slice(1), 'Meta', key].join('+')
}

export const defaultKeys = (action: Action, mac = MAC) => {
  const keys = ACTIONS.find(([id]) => id === action)![2]
  return mac ? (MAC_DEFAULTS[action] ?? native(keys, true)) : keys
}

export const primary = (e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>, mac = MAC) => (mac ? e.metaKey : e.ctrlKey)

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

export function combo(e: Keys) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return ''
  const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', key].filter(Boolean).join('+')
}

export const usable = (value: string) => /(^|\+)(Ctrl|Alt|Meta)\+/.test(value) || /^(Escape|F\d{1,2})$/.test(value)

export const binding = (keys: Record<string, string>, action: Action, mac = MAC) => keys[action] || defaultKeys(action, mac)

export const pressed = (e: Keys, keys: Record<string, string>, mac = MAC) => {
  const value = combo(e)
  return value ? ACTIONS.find(([id]) => binding(keys, id, mac) === value)?.[0] : undefined
}

const KEYS: Record<string, Key> = {
  Shift: 'settings.keyShift',
  Escape: 'settings.keyEscape',
  Space: 'settings.keySpace',
  Enter: 'settings.keyEnter',
  Backspace: 'settings.keyBackspace',
  Delete: 'settings.keyDelete',
  Click: 'settings.keyClick',
}

const MAC_MODIFIERS: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' }

const ARROWS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑' }

export const label = (value: string, mac = MAC) =>
  value
    .split('+')
    .map((name) => (mac && MAC_MODIFIERS[name]) || (KEYS[name] ? t(KEYS[name]) : (ARROWS[name] ?? name)))
    .join(' ')

export const MOD = MAC ? 'Meta' : 'Ctrl'

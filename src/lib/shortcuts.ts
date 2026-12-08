import { t, type Key } from './i18n/index.svelte'

export type Action =
  | 'newAgent' | 'jump' | 'kanban' | 'editor' | 'terminal' | 'diff' | 'quickOpen' | 'sidebar' | 'find' | 'interrupt' | 'back' | 'forward' | 'search' | 'projects' | 'dictate' | 'quit'
  | 'send' | 'newLine' | 'previous' | 'suggestion' | 'guess' | 'link'
  | 'save' | 'nextSpot' | 'previousSpot' | 'comment'
  | 'task' | 'editCard' | 'cardLeft' | 'cardRight' | 'selectCards'
  | 'start' | 'rename' | 'selectAgents' | 'nextSubagent' | 'previousSubagent' | 'subagentFull'

export type Scope = 'global' | 'composer' | 'editor' | 'kanban' | 'agents'

const SCOPES: [Scope, Action[], Action[]][] = [
  ['composer', ['send', 'newLine', 'previous', 'suggestion', 'guess', 'link'], ['send', 'newLine', 'previous', 'suggestion', 'guess']],
  ['editor', ['save', 'nextSpot', 'previousSpot', 'comment'], ['save', 'comment']],
  ['kanban', ['task', 'editCard', 'cardLeft', 'cardRight', 'selectCards'], ['task']],
  ['agents', ['start', 'rename', 'selectAgents', 'nextSubagent', 'previousSubagent', 'subagentFull'], ['start']],
]

export const scopeOf = (action: Action): Scope => SCOPES.find(([, actions]) => actions.includes(action))?.[0] ?? 'global'

const typing = (action: Action) => scopeOf(action) === 'global' || SCOPES.some(([, , fields]) => fields.includes(action))

export const isClick = (action: Action) => ['link', 'selectCards', 'selectAgents'].includes(action)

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
  ['send', 'settings.actionSend', 'Enter'],
  ['newLine', 'settings.actionNewLine', 'Shift+Enter'],
  ['previous', 'settings.actionPrevious', 'ArrowUp'],
  ['suggestion', 'settings.actionSuggestion', 'Tab'],
  ['guess', 'settings.actionGuess', 'ArrowRight'],
  ['link', 'settings.actionLink', 'Ctrl+Click'],
  ['save', 'settings.actionSave', 'Ctrl+S'],
  ['nextSpot', 'settings.actionNextSpot', 'N'],
  ['previousSpot', 'settings.actionPreviousSpot', 'Shift+N'],
  ['comment', 'settings.actionComment', 'Ctrl+Enter'],
  ['task', 'settings.actionTask', 'Ctrl+Enter'],
  ['editCard', 'settings.actionEditCard', 'Enter'],
  ['cardLeft', 'settings.actionCardLeft', 'Alt+ArrowLeft'],
  ['cardRight', 'settings.actionCardRight', 'Alt+ArrowRight'],
  ['selectCards', 'settings.actionSelectCards', 'Ctrl+Click'],
  ['start', 'settings.actionStart', 'Ctrl+Enter'],
  ['rename', 'settings.actionRename', 'F2'],
  ['selectAgents', 'settings.actionSelectAgents', 'Ctrl+Click'],
  ['nextSubagent', 'settings.actionNextSubagent', 'J'],
  ['previousSubagent', 'settings.actionPreviousSubagent', 'K'],
  ['subagentFull', 'settings.actionSubagentFull', 'F'],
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

const modified = (value: string) => /(^|\+)(Ctrl|Alt|Meta)\+/.test(value)

export const clicked = ({ ctrlKey, altKey, shiftKey, metaKey }: Omit<Keys, 'key'>) => combo({ ctrlKey, altKey, shiftKey, metaKey, key: 'Click' })

export const held = (e: Omit<Keys, 'key'>, value: string) =>
  value
    .split('+')
    .slice(0, -1)
    .every((name) => e[`${name.toLowerCase()}Key` as 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'])

export function usable(value: string, action: Action = 'newAgent') {
  if (isClick(action)) return value.endsWith('+Click') && modified(value)
  if (value.endsWith('Click')) return false
  if (scopeOf(action) === 'global') return modified(value) || /^(Escape|F\d{1,2})$/.test(value)
  return !typing(action) || modified(value) || !/(^|\+)(.|Space)$/.test(value)
}

export const clash = (a: Action, b: Action) =>
  a !== b && (scopeOf(a) === scopeOf(b) || (scopeOf(a) === 'global' && typing(b)) || (scopeOf(b) === 'global' && typing(a)))

export const binding = (keys: Record<string, string>, action: Action, mac = MAC) => keys[action] || defaultKeys(action, mac)

export const pressed = (e: Keys, keys: Record<string, string>, mac = MAC) => {
  const value = combo(e)
  return value ? ACTIONS.find(([id]) => scopeOf(id) === 'global' && binding(keys, id, mac) === value)?.[0] : undefined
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

const ARROWS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' }

export const label = (value: string, mac = MAC) =>
  value
    .split('+')
    .map((name) => (mac && MAC_MODIFIERS[name]) || (KEYS[name] ? t(KEYS[name]) : (ARROWS[name] ?? name)))
    .join(' ')

export const MOD = MAC ? 'Meta' : 'Ctrl'

import { invoke } from '@tauri-apps/api/core'
import { emitTo } from '@tauri-apps/api/event'
import { locale, setLanguage, type Language } from './i18n/index.svelte'
import { label, pressed, binding, combo, held, type Action } from './shortcuts'
import type { DictationConfig } from './dictation'
import type { Follow } from './plugins'
import type { Options } from './stream'
import type { OwnTheme } from './themes'

export const COMPACT_WINDOWS = [0, 600_000, 400_000, 200_000]

export const COLD_TOKENS = [20_000, 50_000, 100_000, 200_000, 0]

export type TabEffect = 'pulse' | 'snake' | 'sweep' | 'comet' | 'breathe'

export type ProjectsEffect = 'snake' | 'bar' | 'sweep' | 'pulse' | 'comet' | 'breathe'

export type AgentEffect = 'snake' | 'sweep' | 'ping' | 'comet' | 'breathe' | 'off'

export type ChipsMotion = 'off' | 'fade' | 'down' | 'up'

export type TabRing = 'off' | 'shake' | 'sound'

export type TabOrder = 'manual' | 'name' | 'activity'

export type App = { name: string; command: string }

export type PagesMode = 'button' | 'last' | 'pinned'

export type NotifyWhen = 'background' | 'always' | 'never'

export type NotifyRuns = 'all' | 'failures' | 'never'

export type NotifyRemote = 'keep' | 'skip' | 'background'

export type Config = {
  claude: string
  defaults: Options
  tab_effect: TabEffect
  projects_effect: ProjectsEffect
  agent_effect: AgentEffect
  tab_ring: TabRing
  tab_order: TabOrder
  tab_hours: number
  overview_tab: boolean
  keys: Record<string, string>
  editors: App[]
  pilot: boolean
  pilot_all: boolean
  browser: boolean
  archive_after_days: number
  artifacts_after_days: number
  artifacts_since: number
  artifacts_extensions: Record<string, number>
  compact_window: number
  cold_tokens: number
  steps: 'grouped' | 'detailed'
  thinking: 'hidden' | 'duration' | 'summary' | 'shown'
  language: Language
  runs: boolean
  runs_linger: number
  runs_hidden: string[]
  review_prompt: string
  auto_prompt: string
  conversation_width: number
  sidebar: 'pinned' | 'peek'
  plugin_lines: 'off' | 'tag' | 'card' | 'gutter'
  plugin_card: 'normal' | 'minimal'
  plugin_projects: Record<string, string[]>
  item_projects: Record<string, string[]>
  plugin_groups: Record<string, Follow>
  notify_when: NotifyWhen
  notify_off: string[]
  banners_off: string[]
  extensions_auto_update: string[]
  extension_places_off: Record<string, string[]>
  notify_sound: string[]
  notify_turn_secs: number
  notify_runs: NotifyRuns
  notify_remote: NotifyRemote
  remote_new_agents: boolean
  badge: boolean
  badge_sources: string[]
  merge_others: 'second' | 'menu' | 'hidden'
  merge_review: 'banner' | 'header'
  merge_method: 'repo' | MergeMethod
  pulls_others: boolean
  auto_continue: boolean
  pin_new_agents: boolean
  chips_motion: ChipsMotion
  chips_every: 2 | 3 | 5
  chips_scope: 'all' | 'selected'
  ago_style: 'days' | 'weeks' | 'date'
  theme: string
  themes: OwnTheme[]
  pages_mode: PagesMode
  pages_logos: boolean
  pages_badges: boolean
  pages_pins: 3 | 5 | 8
  pages_pinned: string[]
  pages_windowed: string[]
  background: boolean
  artifacts_window: boolean
  tour_offered: boolean
  dictation: DictationConfig
}

export type MergeMethod = 'merge' | 'squash' | 'rebase'

export const settings = $state<Config>({
  claude: 'claude',
  defaults: { model: 'opus', effort: 'high', mode: 'auto' },
  tab_effect: 'pulse',
  projects_effect: 'snake',
  agent_effect: 'snake',
  tab_ring: 'shake',
  tab_order: 'manual',
  tab_hours: 4,
  overview_tab: true,
  keys: {},
  editors: [],
  pilot: true,
  pilot_all: false,
  browser: true,
  archive_after_days: 0,
  artifacts_after_days: 30,
  artifacts_since: 0,
  artifacts_extensions: {},
  compact_window: 0,
  cold_tokens: 50_000,
  steps: 'grouped',
  thinking: 'hidden',
  language: 'system',
  runs: true,
  runs_linger: 10,
  runs_hidden: [],
  review_prompt: '',
  auto_prompt: '',
  conversation_width: 740,
  sidebar: 'pinned',
  plugin_lines: 'tag',
  plugin_card: 'normal',
  plugin_projects: {},
  item_projects: {},
  plugin_groups: {},
  notify_when: 'background',
  notify_off: [],
  banners_off: [],
  extensions_auto_update: [],
  extension_places_off: {},
  notify_sound: ['question', 'permission', 'plan', 'password', 'push'],
  notify_turn_secs: 60,
  notify_runs: 'failures',
  notify_remote: 'keep',
  remote_new_agents: false,
  badge: true,
  badge_sources: ['waiting', 'turn'],
  merge_others: 'menu',
  merge_review: 'banner',
  merge_method: 'repo',
  pulls_others: false,
  auto_continue: false,
  pin_new_agents: false,
  chips_motion: 'down',
  chips_every: 3,
  chips_scope: 'all',
  ago_style: 'days',
  theme: '',
  themes: [],
  pages_mode: 'button',
  pages_logos: true,
  pages_badges: true,
  pages_pins: 5,
  pages_pinned: [],
  pages_windowed: [],
  background: false,
  artifacts_window: false,
  tour_offered: false,
  dictation: { engine: 'local', server_url: '', server_model: 'whisper-1', input: '', words: [], project_words: {} },
})

export const shortcut = (event: KeyboardEvent) => pressed(event, settings.keys)

export const hint = (action: Action) => label(binding(settings.keys, action))

export const is = (event: KeyboardEvent, action: Action) => combo(event) === binding(settings.keys, action)

export const holds = (event: MouseEvent, action: Action) => held(event, binding(settings.keys, action))

function speak() {
  setLanguage(settings.language)
  invoke('set_locale', { locale: locale() }).catch(() => {})
}

export async function loadSettings() {
  Object.assign(settings, await invoke<Config>('get_settings'))
  speak()
}

export async function saveSettings(config: Config) {
  await invoke('set_settings', { config })
  Object.assign(settings, config)
  speak()
  emitTo('board', 'settings-changed').catch(() => {})
}

export const patchSettings = (patch: Partial<Config>) => saveSettings({ ...$state.snapshot(settings), ...patch })

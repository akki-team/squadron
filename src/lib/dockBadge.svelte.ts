import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { agents, calling } from './agents.svelte'
import { extensionName } from './cleanup.svelte'
import { isDemo } from './demoId'
import { EXTENSION_SLOTS, text } from './extensions'
import { extensionItems, extensions } from './extensions.svelte'
import { locale } from './i18n/index.svelte'
import { noticeOf } from './pages'
import { projects } from './projects.svelte'
import { lists, waitsFor } from './pulls.svelte'
import { settings } from './settings.svelte'
import type { Agent } from './stream'

export const AGENT_BADGES = ['waiting', 'turn', 'error'] as const
export const PULL_BADGES = ['review', 'changes'] as const
export const EXT = 'ext:'

const AGENT_TEST: Record<(typeof AGENT_BADGES)[number], (a: Agent) => boolean> = {
  waiting: (a) => calling(a) && a.status !== 'error',
  turn: (a) => !!a.unread && !a.attention,
  error: (a) => a.status === 'error' && !a.errorSeen,
}

const live = () => agents.list.filter((a) => !isDemo(a.id))

export const agentCount = (source: (typeof AGENT_BADGES)[number]) => live().filter(AGENT_TEST[source]).length

export function pullCount(source: (typeof PULL_BADGES)[number]) {
  let count = 0
  for (const { path } of projects.list) {
    const found = lists[path]
    if (isDemo(path) || !found || found.error) continue
    count += source === 'review' ? found.review.filter((p) => waitsFor(path, p)).length : found.mine.filter((p) => p.changes_requested).length
  }
  return count
}

export function itemCount(key: string) {
  const shown = extensions.shown[key]
  return noticeOf(shown)?.count ?? Object.values(shown?.badges ?? {}).reduce((sum, badge) => sum + (noticeOf({ badge })?.count ?? 0), 0)
}

export function badgeItems() {
  const items = new Map<string, { extension: string; name: string }>()
  for (const slot of EXTENSION_SLOTS)
    for (const item of extensionItems(slot))
      if (!items.has(item.key) && (itemCount(item.key) || settings.badge_sources.includes(EXT + item.key))) items.set(item.key, { extension: extensionName(item.extension), name: text(item.label, locale()) })
  return [...items].map(([key, names]) => ({ key, ...names, count: itemCount(key) }))
}

export function badgeTotal() {
  if (!settings.badge) return 0
  const on = settings.badge_sources
  const tests = AGENT_BADGES.filter((s) => on.includes(s)).map((s) => AGENT_TEST[s])
  const agentsCounted = live().filter((a) => tests.some((test) => test(a))).length
  const pulls = PULL_BADGES.filter((s) => on.includes(s)).reduce((sum, s) => sum + pullCount(s), 0)
  const items = on.filter((s) => s.startsWith(EXT)).reduce((sum, s) => sum + itemCount(s.slice(EXT.length)), 0)
  return agentsCounted + pulls + items
}

export function watchDockBadge() {
  if (getCurrentWindow().label !== 'main') return
  let last = -1
  $effect.root(() => {
    $effect(() => {
      const count = badgeTotal()
      if (count === last) return
      last = count
      invoke('set_badge_count', { count }).catch(() => {})
    })
  })
}

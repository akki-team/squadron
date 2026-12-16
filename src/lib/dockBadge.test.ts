import { describe, expect, it, vi } from 'vitest'

const agent = (fields: object) => ({ id: crypto.randomUUID(), status: 'done', attention: '', unread: false, errorSeen: false, ...fields })
const list = [agent({ attention: 'ask', status: 'waiting' }), agent({ unread: true }), agent({ status: 'error', attention: 'boom' }), agent({ id: 'demo-1', unread: true })]
const settings = { badge: true, badge_sources: ['waiting', 'turn', 'review', 'ext:mail.inbox'] }

vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => null }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }))
vi.mock('./demoId', () => ({ isDemo: (v: unknown) => typeof v === 'string' && v.startsWith('demo') }))
vi.mock('./agents.svelte', () => ({ agents: { list }, calling: (a: { attention: string }) => !!a.attention }))
vi.mock('./cleanup.svelte', () => ({ extensionName: (id: string) => id }))
vi.mock('./extensions.svelte', () => ({
  extensions: { shown: { 'mail.inbox': { badge: '12' }, 'jira.mine': { badges: { '/a': '3', '/b': 'new' } } } },
  extensionItems: (slot: string) => (slot === 'header.pages' ? [{ key: 'mail.inbox', extension: 'mail', label: { en: 'Inbox' } }, { key: 'jira.mine', extension: 'jira', label: { en: 'Mine' } }, { key: 'jira.quiet', extension: 'jira', label: { en: 'Quiet' } }] : []),
}))
vi.mock('./i18n/index.svelte', () => ({ locale: () => 'en' }))
vi.mock('./projects.svelte', () => ({ projects: { list: [{ path: '/a' }, { path: 'demo-p' }] } }))
vi.mock('./pulls.svelte', () => ({
  lists: { '/a': { review: [{ number: 1 }, { number: 2 }], mine: [{ changes_requested: true }] }, 'demo-p': { review: [{ number: 3 }], mine: [] } },
  waitsFor: (_: string, p: { number: number }) => p.number !== 2,
}))
vi.mock('./settings.svelte', () => ({ settings }))

const { agentCount, badgeItems, badgeTotal, pullCount } = await import('./dockBadge.svelte')

describe('the dock badge', () => {
  it('counts each source apart, without demo agents or projects', () => {
    expect([agentCount('waiting'), agentCount('turn'), agentCount('error')]).toEqual([1, 1, 1])
    expect([pullCount('review'), pullCount('changes')]).toEqual([1, 1])
  })

  it('lists the extension items that show a count, with per-project badges added up', () => {
    expect(badgeItems()).toEqual([
      { key: 'mail.inbox', extension: 'mail', name: 'Inbox', count: 12 },
      { key: 'jira.mine', extension: 'jira', name: 'Mine', count: 4 },
    ])
  })

  it('adds up the chosen sources, and is 0 when turned off', () => {
    expect(badgeTotal()).toBe(1 + 1 + 1 + 12)
    settings.badge = false
    expect(badgeTotal()).toBe(0)
  })
})

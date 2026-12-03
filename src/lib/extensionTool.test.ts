import { beforeEach, describe, expect, it, vi } from 'vitest'

const handlers: Record<string, (event: { payload: unknown }) => Promise<unknown>> = {}
const window = { label: 'main' }
const invoke = vi.fn(async (command: string, _args?: unknown): Promise<unknown> => (command === 'extension_exec' ? [true, 'ok'] : null))
const known = { id: 'a1', name: 'Agent', project: '/p', worktree: null }

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1.0.0' }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async (name: string, handler: never) => ((handlers[name] = handler), () => {}), emit: async () => {}, emitTo: async () => {} }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => window }))
vi.mock('./agents.svelte', () => ({ agents: { list: [] }, find: (id: string) => (window.label === 'main' && id === known.id ? known : undefined) }))
vi.mock('./actions.svelte', () => ({ ui: {} }))
vi.mock('./artifacts.svelte', () => ({ pointed: {} }))
vi.mock('./drafts.svelte', () => ({ drafts: {} }))
vi.mock('./projects.svelte', () => ({ projects: { list: [] } }))
vi.mock('./asking.svelte', () => ({}))
vi.mock('./notify.svelte', () => ({}))
vi.mock('./layout.svelte', () => ({ layout: { panels: {} } }))
vi.mock('./terminals.svelte', () => ({}))
vi.mock('./settings.svelte', () => ({ settings: {} }))
vi.mock('./editor.svelte', () => ({}))
vi.mock('./extensions', async (importOriginal) => ({ ...(await importOriginal<object>()), toolsOf: () => [{ name: 'probe', extension: 'x', tool: 'probe', command: 'echo ok' }] }))

await import('./extensions.svelte')

const call = () => handlers['extensions-tool']({ payload: { id: '7', agent: known.id, tool: 'probe', args: {} } })
const replies = () => invoke.mock.calls.filter(([command]) => command === 'extensions_tool_reply')

describe('an extension tool call', () => {
  beforeEach(() => invoke.mockClear())

  it('is left to the main window by a secondary window, which does not know the agents', async () => {
    window.label = 'artifacts-a1'
    await call()
    expect(replies()).toEqual([])
  })

  it('is answered by the main window for an agent it knows', async () => {
    window.label = 'main'
    await call()
    expect(replies()).toEqual([['extensions_tool_reply', { id: '7', ok: true, text: 'ok' }]])
  })
})

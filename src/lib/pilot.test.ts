import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Agent } from './stream'

const handlers: Record<string, (event: { payload: unknown }) => Promise<unknown>> = {}
const own: Record<string, string> = { '/p/.claude/worktrees/x': '/p/.claude/worktrees/x', '/p/../p/.claude/worktrees/x/': '/p/.claude/worktrees/x', '/link/x': '/p/.claude/worktrees/x', '/p/sub/..': '' }
const invoke = vi.fn(async (command: string, args?: Record<string, unknown>): Promise<unknown> => {
  if (command === 'set_workdir') {
    if (!args?.dir) return null
    const dir = own[String(args.dir)]
    if (dir === undefined) throw 'not a worktree'
    return dir || null
  }
  if (command === 'git_branch') return 'feature'
  return null
})
const agent = (id: string, more: Partial<Agent> = {}) => ({ id, name: id, project: '/p', worktree: null, allowEdits: false, entries: [], ...more }) as unknown as Agent
const list: Agent[] = []

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/path', () => ({ homeDir: async () => '/home', join: async (...parts: string[]) => parts.join('/') }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async (name: string, handler: never) => ((handlers[name] = handler), () => {}), emit: async () => {} }))
vi.mock('./agents.svelte', () => ({ find: (id: string) => list.find((a) => a.id === id), persist: vi.fn() }))
vi.mock('./projects.svelte', () => ({ projects: { list: [{ name: 'p', path: '/p', cards: [] }] } }))
vi.mock('./settings.svelte', () => ({ settings: {} }))
vi.mock('./asking.svelte', () => ({}))
vi.mock('./catalogs.svelte', () => ({}))
vi.mock('./ondemand.svelte', () => ({}))
vi.mock('./dossier.svelte', () => ({}))
vi.mock('./layout-slots.svelte', () => ({}))
vi.mock('./pulls.svelte', () => ({}))
vi.mock('./artifacts.svelte', () => ({}))
vi.mock('./extensions.svelte', () => ({}))
vi.mock('./sudo.svelte', () => ({}))
vi.mock('./extensionFeed.svelte', () => ({}))

await import('./pilot.svelte')

async function setWorktree(caller: Agent, args: Record<string, unknown>) {
  invoke.mockClear()
  await handlers['pilot-request']({ payload: { id: '1', agent: caller.id, tool: 'set_worktree', args } })
  return String(invoke.mock.calls.find(([command]) => command === 'pilot_reply')?.[1]?.result)
}

describe('set_worktree', () => {
  let me: Agent
  beforeEach(() => {
    me = agent('a1')
    list.splice(0, list.length, me)
  })

  it('accepts a worktree of the project and keeps the path Squadron resolved', async () => {
    expect(await setWorktree(me, { path: '/p/.claude/worktrees/x' })).toContain('on feature')
    expect(me.worktree).toEqual({ path: '/p/.claude/worktrees/x', branch: 'feature' })
  })

  it('resolves .. and symlinked forms to the worktree they point to', async () => {
    await setWorktree(me, { path: '/p/../p/.claude/worktrees/x/' })
    expect(me.worktree?.path).toBe('/p/.claude/worktrees/x')
    await setWorktree(me, { path: '/link/x' })
    expect(me.worktree?.path).toBe('/p/.claude/worktrees/x')
  })

  it('refuses a foreign repo and leaves the worktree and edits as they were', async () => {
    me.worktree = { path: '/p/.claude/worktrees/x', branch: 'feature' }
    me.allowEdits = true
    expect(await setWorktree(me, { path: '/other/repo' })).toMatch(/^Error: \/other\/repo is neither the project \/p nor one of its git worktrees/)
    expect(me.worktree).toEqual({ path: '/p/.claude/worktrees/x', branch: 'feature' })
    expect(me.allowEdits).toBe(true)
  })

  it('goes back to the main checkout for an empty path or the project itself', async () => {
    me.worktree = { path: '/p/.claude/worktrees/x', branch: 'feature' }
    expect(await setWorktree(me, { path: '/p/sub/..' })).toContain('main checkout')
    expect(me.worktree).toBeNull()
    me.worktree = { path: '/p/.claude/worktrees/x', branch: 'feature' }
    await setWorktree(me, { path: '' })
    expect(me.worktree).toBeNull()
  })

  it('keeps always-allowed edits when entering a worktree from the main checkout, and drops them when switching worktrees', async () => {
    me.allowEdits = true
    await setWorktree(me, { path: '/p/.claude/worktrees/x' })
    expect(me.allowEdits).toBe(true)
    me.worktree = { path: '/p/.claude/worktrees/y', branch: 'other' }
    await setWorktree(me, { path: '/p/.claude/worktrees/x' })
    expect(me.allowEdits).toBe(false)
    expect(me.entries.at(-1)).toMatchObject({ kind: 'decision', detail: '/p/.claude/worktrees/x' })
  })

  it('checks another agent against its own project', async () => {
    const other = agent('a2')
    list.push(other)
    await setWorktree(me, { agent: 'a2', path: '/other/repo' })
    expect(invoke).toHaveBeenCalledWith('set_workdir', { id: 'a2', dir: '/other/repo' })
    expect(other.worktree).toBeNull()
  })
})

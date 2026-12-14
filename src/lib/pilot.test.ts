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
  if (command === 'numbered_pull') return { url: 'u', checks: args?.number === 7 ? 'passing' : null }
  if (command === 'attachment_preview') return 'data:image/png;base64,AAA'
  if (command === 'pull_remarks')
    return [
      { id: '41', author: 'Marc', kind: 'line', reply_to: null },
      { id: '42', author: 'Ann', kind: 'line', reply_to: '41' },
    ]
  return null
})
const agent = (id: string, more: Partial<Agent> = {}) => ({ id, name: id, project: '/p', worktree: null, allowEdits: false, entries: [], ...more }) as unknown as Agent
const list: Agent[] = []

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/path', () => ({ homeDir: async () => '/home', join: async (...parts: string[]) => parts.join('/') }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async (name: string, handler: never) => ((handlers[name] = handler), () => {}), emit: async () => {} }))
vi.mock('./agents.svelte', () => ({ find: (id: string) => list.find((a) => a.id === id), persist: vi.fn() }))
const editProject = vi.fn(async () => {})
const restyleGroup = vi.fn(async () => {})
vi.mock('./projects.svelte', () => ({
  projects: {
    list: [{ name: 'p', path: '/p', cards: [], group: 'g1' }],
    groups: [
      { id: 'g1', name: 'Akki', parent: '' },
      { id: 'g2', name: 'Other', parent: '' },
    ],
  },
  editProject,
  restyleGroup,
}))
vi.mock('./grouptabs', async (actual) => ({ ...(await actual<object>()), readImage: async () => ({ image: 'data:image/png;base64,SMALL', color: '#E08A5B' }) }))
vi.mock('./settings.svelte', () => ({ settings: {} }))
vi.mock('./asking.svelte', () => ({}))
vi.mock('./catalogs.svelte', () => ({}))
vi.mock('./ondemand.svelte', () => ({}))
vi.mock('./dossier.svelte', () => ({}))
vi.mock('./layout-slots.svelte', () => ({}))
const drafts: Record<string, { thread: string; resolve: boolean }[]> = {}
vi.mock('./pulls.svelte', () => ({
  autoMerges: () => false,
  pullOf: () => ({ number: 2176 }),
  threadRoots: (remarks: { id: string; reply_to: string | null }[]) => remarks.filter((r) => !r.reply_to),
  draftAnswer: (key: string, a: { thread: string; resolve: boolean }) => (drafts[key] = [...(drafts[key] ?? []).filter((d) => d.thread !== a.thread), a]).length,
  sendAnswer: async (dir: string, number: number, a: { thread: string; kind: string; body: string; resolve: boolean }) => {
    await invoke('pull_reply', { dir, number, to: a.thread, kind: a.kind, body: a.body })
    if (a.resolve) await invoke('pull_resolve', { dir, number, to: a.thread, kind: a.kind, resolved: true })
    return ''
  },
}))
vi.mock('./artifacts.svelte', () => ({}))
vi.mock('./extensions.svelte', () => ({}))
vi.mock('./sudo.svelte', () => ({}))
vi.mock('./extensionFeed.svelte', () => ({}))

await import('./pilot.svelte')

async function call(caller: Agent, tool: string, args: Record<string, unknown>) {
  invoke.mockClear()
  await handlers['pilot-request']({ payload: { id: '1', agent: caller.id, tool, args } })
  return String(invoke.mock.calls.find(([command]) => command === 'pilot_reply')?.[1]?.result)
}

const setWorktree = (caller: Agent, args: Record<string, unknown>) => call(caller, 'set_worktree', args)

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

describe('set_look', () => {
  const me = agent('a1')
  beforeEach(() => {
    list.splice(0, list.length, me)
    editProject.mockClear()
    restyleGroup.mockClear()
  })

  it('gives a project an icon, dropping its image', async () => {
    expect(await call(me, 'set_look', { project: 'p', icon: 'rocket' })).toBe('p now has the rocket icon.')
    expect(editProject).toHaveBeenCalledWith('/p', { icon: 'rocket', image: '' })
  })

  it('reads an image file, shrinks it and takes its color unless one is given', async () => {
    await call(me, 'set_look', { project: 'p', image: '~/logo.png' })
    expect(invoke).toHaveBeenCalledWith('attachment_preview', { path: '/home/logo.png' })
    expect(editProject).toHaveBeenCalledWith('/p', { icon: '', image: 'data:image/png;base64,SMALL', color: '#E08A5B' })
    await call(me, 'set_look', { project: 'p', image: '/logo.png', color: '#a78bfa' })
    expect(editProject).toHaveBeenLastCalledWith('/p', { color: '#A78BFA', icon: '', image: 'data:image/png;base64,SMALL' })
  })

  it('sets the background behind a project logo, tinted meaning the default', async () => {
    expect(await call(me, 'set_look', { project: 'p', background: 'Light' })).toBe('p now has a light background behind its logo.')
    expect(editProject).toHaveBeenCalledWith('/p', { backdrop: 'light' })
    await call(me, 'set_look', { project: 'p', background: 'tinted', icon: 'star' })
    expect(editProject).toHaveBeenLastCalledWith('/p', { icon: 'star', image: '', backdrop: '' })
    await call(me, 'set_look', { project: 'p', background: '#e8e1ff' })
    expect(editProject).toHaveBeenLastCalledWith('/p', { backdrop: '#E8E1FF' })
    expect(await call(me, 'set_look', { project: 'p', background: 'red' })).toMatch(/^Error: background must be/)
    expect(await call(me, 'set_look', { group: 'akki', background: 'light' })).toMatch(/^Error: Only a project has a background/)
    expect(editProject).toHaveBeenCalledTimes(3)
  })

  it('restyles a group of its own project by name, and refuses another one', async () => {
    expect(await call(me, 'set_look', { group: 'akki', icon: '' })).toBe('The group Akki now has no logo.')
    expect(restyleGroup).toHaveBeenCalledWith('g1', { icon: '', image: '' })
    expect(await call(me, 'set_look', { group: 'Other', color: '#60A5FA' })).toMatch(/^Error: You can only restyle the groups your project/)
    expect(restyleGroup).toHaveBeenCalledTimes(1)
  })

  it('refuses unknown icons, bad colors and ambiguous targets', async () => {
    expect(await call(me, 'set_look', { project: 'p', icon: 'dragon' })).toMatch(/^Error: Unknown icon “dragon”/)
    expect(await call(me, 'set_look', { project: 'p', color: 'red' })).toMatch(/^Error: color must be/)
    expect(await call(me, 'set_look', { project: 'p', color: '' })).toMatch(/^Error: A project always has a color/)
    expect(await call(me, 'set_look', { project: 'p', group: 'Akki', icon: 'star' })).toMatch(/^Error: Give either project or group/)
    expect(await call(me, 'set_look', { project: 'p', icon: 'star', image: '/a.png' })).toMatch(/^Error: Give either icon or image/)
    expect(editProject).not.toHaveBeenCalled()
  })
})

describe('wait_pull', () => {
  it('takes a pull request whose checks have not shown up yet for one still checking', async () => {
    const me = agent('a2')
    list.splice(0, list.length, me)
    await call(me, 'wait_pull', { number: 6, until: 'merged' })
    expect(me.pullWait).toMatchObject({ number: 6, pending: true })
    await call(me, 'wait_pull', { number: 7, until: 'merged' })
    expect(me.pullWait).toMatchObject({ number: 7, pending: false })
  })
})

describe('reply_pull_thread', () => {
  const me = agent('a1')
  beforeEach(() => list.splice(0, list.length, me))
  const sent = (command: string) => invoke.mock.calls.filter(([c]) => c === command).map(([, args]) => args)

  it('keeps the reply as a draft by default, replacing the one already on the thread', async () => {
    expect(await call(me, 'reply_pull_thread', { thread: '41', body: 'Done in 3f2a91c.' })).toContain('1 so far')
    expect(await call(me, 'reply_pull_thread', { thread: '41', body: 'Done.', resolve: true })).toContain('1 so far')
    expect(drafts['/p#2176']).toMatchObject([{ thread: '41', body: 'Done.', kind: 'line', resolve: true, by: 'a1' }])
    expect(sent('pull_reply')).toEqual([])
  })

  it('posts under the thread and resolves it with post', async () => {
    expect(await call(me, 'reply_pull_thread', { thread: '41', body: 'Done.', resolve: true, post: true })).toContain('and resolved it')
    expect(sent('pull_reply')).toEqual([{ dir: '/p', number: 2176, to: '41', kind: 'line', body: 'Done.' }])
    expect(sent('pull_resolve')).toEqual([{ dir: '/p', number: 2176, to: '41', kind: 'line', resolved: true }])
  })

  it('refuses a reply that is not a thread id', async () => {
    expect(await call(me, 'reply_pull_thread', { thread: '42', body: 'Done.' })).toContain('has no thread 42')
    expect(sent('pull_reply')).toEqual([])
  })
})

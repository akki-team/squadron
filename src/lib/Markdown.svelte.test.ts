import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }))
vi.mock('./projects.svelte', () => {
  const projects = $state({ list: [] as any[] })
  return { projects }
})
vi.mock('./linked.svelte', () => ({ isPullLink: () => false }))
vi.mock('./editor.svelte', () => ({ revealFile: vi.fn() }))
vi.mock('./captures.svelte', () => ({ showCapture: vi.fn() }))
vi.mock('./Attachment.svelte', () => ({ default: () => {}, isImage: () => false, preview: vi.fn() }))
for (const name of ['PullCard', 'TaskRef', 'FileCard', 'FileMore', 'TaskDialog']) vi.doMock(`./${name}.svelte`, () => ({ default: () => {} }))

const Markdown = (await import('./Markdown.svelte')).default
const { projects } = await import('./projects.svelte')
const MarkdownIt = (await import('markdown-it')).default

const CODE = '```ts\nconst a = 1\n```\n'

describe('Markdown while streaming', () => {
  let target: HTMLElement
  let shown: ReturnType<typeof mount>
  const props = $state({ text: '', streaming: true })

  beforeEach(() => {
    vi.useFakeTimers()
    target = document.createElement('div')
    document.body.append(target)
    props.text = ''
    props.streaming = true
    shown = mount(Markdown, { target, props })
  })

  afterEach(() => {
    unmount(shown)
    target.remove()
    vi.useRealTimers()
  })

  it('reveals the text at most every 100 ms, even when tokens arrive faster', () => {
    for (let i = 1; i <= 10; i++) {
      props.text = 'word '.repeat(i * 20)
    flushSync()
      vi.advanceTimersByTime(30)
    flushSync()
    }
    const length = target.textContent!.length
    expect(length).toBeGreaterThan(0)
    vi.advanceTimersByTime(99)
    flushSync()
    expect(target.textContent!.length).toBe(length)
    vi.advanceTimersByTime(1)
    flushSync()
    expect(target.textContent!.length).toBeGreaterThan(length)
    vi.advanceTimersByTime(2000)
    flushSync()
    expect(target.textContent!.trim()).toBe(props.text.trim())
  })

  it('leaves code plain until the reply is done, then colors it', async () => {
    vi.useRealTimers()
    const colored = () => target.querySelector('pre span[class^="tok-"]')
    props.streaming = false
    props.text = CODE
    flushSync()
    await vi.waitFor(() => expect(colored()).not.toBeNull(), { timeout: 5000 })
    props.streaming = true
    props.text = CODE + 'more'
    flushSync()
    await vi.waitFor(() => expect(target.textContent).toContain('more'))
    expect(target.querySelector('pre code')!.textContent).toBe('const a = 1\n')
    expect(colored()).toBeNull()
    props.streaming = false
    flushSync()
    expect(colored()).not.toBeNull()
  })

  it('shows the Squadron logo while an html block is written, and keeps the same one as it grows', async () => {
    vi.useRealTimers()
    const logo = () => target.querySelector('.drawing svg.logo.looping')
    props.streaming = false
    flushSync()
    props.streaming = true
    props.text = '```html\n<p>one</p>\n'
    flushSync()
    await vi.waitFor(() => expect(logo()).not.toBeNull())
    const first = logo()
    props.text += '<p>two</p>\n'.repeat(20)
    flushSync()
    await new Promise((r) => setTimeout(r, 300))
    expect(logo()).toBe(first)
    props.streaming = false
    flushSync()
    expect(target.querySelector('svg.logo')).toBeNull()
  })
})

describe('Markdown outside streaming', () => {
  const targets: HTMLElement[] = []
  const shown: ReturnType<typeof mount>[] = []
  const show = (props: Record<string, unknown>) => {
    const target = document.createElement('div')
    document.body.append(target)
    targets.push(target)
    shown.push(mount(Markdown, { target, props: props as { text: string } }))
    flushSync()
    return target
  }

  afterEach(() => {
    shown.splice(0).forEach((s) => unmount(s))
    targets.splice(0).forEach((t) => t.remove())
    projects.list = []
  })

  it('renders again only the messages waiting for a grammar when it loads', async () => {
    const render = vi.spyOn(MarkdownIt.prototype, 'render')
    show({ text: 'plain words' })
    const code = show({ text: '```python\nx = 1\n```\n' })
    render.mockClear()
    await vi.waitFor(() => expect(code.querySelector('pre span[class^="tok-"]')).not.toBeNull(), { timeout: 5000 })
    expect(render.mock.calls.map(([text]) => text)).not.toContain('plain words')
    render.mockRestore()
  })

  it('keeps task chips while another card moves, and updates them when theirs moves', async () => {
    const card = (id: string, title: string) => ({ id, key: id, title, prompt: '', column: 'todo' as const, agent: null })
    projects.list = [{ path: '/p', cards: [card('a', 'ABC-1 — shown'), card('b', 'ABC-2 — elsewhere')] }] as never
    const target = show({ text: 'See ABC-1 now', cards: true, project: '/p' })
    const chip = () => target.querySelector<HTMLElement>('.task-chip')!
    await vi.waitFor(() => expect(chip()).not.toBeNull())
    const first = chip()
    projects.list[0].cards[1].column = 'done'
    flushSync()
    await Promise.resolve()
    expect(chip()).toBe(first)
    projects.list[0].cards[0].column = 'done'
    flushSync()
    await vi.waitFor(() => expect(chip().dataset.column).toBe('done'))
  })
})

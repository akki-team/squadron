import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }))
vi.mock('./projects.svelte', () => ({ projects: { list: [] } }))
vi.mock('./linked.svelte', () => ({ isPullLink: () => false }))
vi.mock('./editor.svelte', () => ({ revealFile: vi.fn() }))
vi.mock('./captures.svelte', () => ({ showCapture: vi.fn() }))
vi.mock('./Attachment.svelte', () => ({ default: () => {}, isImage: () => false, preview: vi.fn() }))
for (const name of ['PullCard', 'TaskRef', 'FileCard', 'FileMore', 'TaskDialog']) vi.doMock(`./${name}.svelte`, () => ({ default: () => {} }))

const Markdown = (await import('./Markdown.svelte')).default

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
})

import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
vi.mock('./agents.svelte', () => ({ find: () => undefined, settleStart: vi.fn() }))
vi.mock('./projects.svelte', () => ({ projects: { list: [] } }))
vi.mock('./stream', () => ({ calls: () => [] }))

const { SETTLE_MS, questions, ask, message } = await import('./asking.svelte')
const { settleStart } = await import('./agents.svelte')
const { asked } = await import('./askpass.svelte')
const Confirm = (await import('./Confirm.svelte')).default
const StartAgentCard = (await import('./StartAgentCard.svelte')).default
const AskpassDialog = (await import('./AskpassDialog.svelte')).default
const { invoke } = await import('@tauri-apps/api/core')

const start = { id: 's', agent: 'a', tool_name: 'squadron:start_agent', tool_use_id: null, input: { caller: 'Lead', from: { name: 'p', color: '#888' }, to: { name: 'q', color: '#999' }, name: 'Helper', mode: 'auto', model: 'opus', effort: 'high', prompt: 'Do it', goal: '' } }
const question = (id: string) => ({ id, agent: 'a', prompt: 'Continue? ', command: '' })

let app: ReturnType<typeof mount> | undefined

function show(component: any, props: Record<string, unknown> = {}) {
  app = mount(component, { target: document.body, props })
  flushSync()
}

const button = (label: RegExp) => [...document.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''))!
const enter = () => document.querySelector('form')!.requestSubmit()

beforeEach(() => {
  vi.useFakeTimers()
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
})

afterEach(() => {
  if (app) unmount(app)
  app = undefined
  questions.length = 0
  asked.list = []
  vi.useRealTimers()
})

describe('Confirm', () => {
  it('opens on Cancel and ignores OK until settled', async () => {
    const answer = ask('Delete?', { okLabel: 'Delete', danger: true })
    show(Confirm)
    expect(document.activeElement).toBe(button(/Cancel/))
    button(/Delete/).click()
    vi.advanceTimersByTime(SETTLE_MS - 1)
    button(/Delete/).click()
    expect(questions).toHaveLength(1)
    vi.advanceTimersByTime(1)
    button(/Delete/).click()
    expect(await answer).toBe(true)
  })

  it('refuses at once with Cancel or Escape', async () => {
    const first = ask('One?')
    const second = ask('Two?')
    show(Confirm)
    button(/Cancel/).click()
    expect(await first).toBe(false)
    flushSync()
    document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(await second).toBe(false)
  })

  it('refocuses Cancel and rearms for the next queued question', async () => {
    const first = ask('One?')
    const second = ask('Two?', { okLabel: 'Allow' })
    show(Confirm)
    vi.advanceTimersByTime(SETTLE_MS)
    button(/OK/).focus()
    button(/OK/).click()
    expect(await first).toBe(true)
    flushSync()
    expect(document.activeElement).toBe(button(/Cancel/))
    button(/Allow/).click()
    expect(questions).toHaveLength(1)
    vi.advanceTimersByTime(SETTLE_MS)
    button(/Allow/).click()
    expect(await second).toBe(true)
  })

  it('focuses OK on a message, which has nothing to refuse', () => {
    message('Saved')
    show(Confirm)
    expect(document.activeElement).toBe(button(/OK/))
  })
})

describe('StartAgentCard', () => {
  it('leaves the focus where it is and starts at once', () => {
    const input = document.body.appendChild(document.createElement('textarea'))
    input.focus()
    show(StartAgentCard, { agent: { id: 'a' }, ask: start })
    expect(document.activeElement).toBe(input)
    button(/Start it/).click()
    expect(settleStart).toHaveBeenLastCalledWith({ id: 'a' }, start, true)
    input.remove()
  })

  it('refuses without an instruction', () => {
    show(StartAgentCard, { agent: { id: 'a' }, ask: start })
    button(/Refuse/).click()
    expect(settleStart).toHaveBeenLastCalledWith({ id: 'a' }, start, '')
  })
})

describe('AskpassDialog', () => {
  it('opens on No and ignores Yes until settled', () => {
    asked.list.push(question('1'))
    show(AskpassDialog)
    expect(document.activeElement).toBe(button(/^No$/))
    enter()
    expect(asked.list).toHaveLength(1)
    vi.advanceTimersByTime(SETTLE_MS)
    enter()
    expect(asked.list).toHaveLength(0)
    expect(invoke).toHaveBeenLastCalledWith('answer_askpass', { id: '1', yes: true })
  })

  it('refuses at once and rearms for the next question', () => {
    asked.list.push(question('2'), question('3'))
    show(AskpassDialog)
    button(/^No$/).click()
    expect(invoke).toHaveBeenLastCalledWith('answer_askpass', { id: '2', yes: false })
    flushSync()
    expect(document.activeElement).toBe(button(/^No$/))
    enter()
    expect(asked.list).toHaveLength(1)
  })
})

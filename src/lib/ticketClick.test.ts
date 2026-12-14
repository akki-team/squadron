import { describe, expect, it, vi } from 'vitest'

const invoke = vi.fn(async (_command: string, _args?: unknown): Promise<unknown> => null)
const projects = { list: [], page: null as string | null, usage: false }

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '1.0.0' }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {}, emit: async () => {}, emitTo: async () => {} }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }))
vi.mock('./agents.svelte', () => ({ agents: { list: [] }, find: () => undefined }))
vi.mock('./actions.svelte', () => ({ ui: {} }))
vi.mock('./artifacts.svelte', () => ({ pointed: {} }))
vi.mock('./drafts.svelte', () => ({ drafts: {} }))
vi.mock('./projects.svelte', () => ({ projects }))
vi.mock('./asking.svelte', () => ({}))
vi.mock('./notify.svelte', () => ({}))
vi.mock('./layout.svelte', () => ({ layout: { panels: {} } }))
vi.mock('./terminals.svelte', () => ({}))
vi.mock('./settings.svelte', () => ({ settings: { pages_windowed: [] } }))
vi.mock('./editor.svelte', () => ({}))
vi.mock('./extensionWindows.svelte', () => ({ windowOpen: () => false, openWindow: () => {} }))
const mount = vi.fn((_component: unknown, _options: { props: Record<string, unknown> }) => ({}))
const unmount = vi.fn()
vi.mock('svelte', async (original) => ({ ...(await original<typeof import('svelte')>()), mount, unmount }))
vi.mock('./TicketPreview.svelte', () => ({ default: 'TicketPreview' }))
vi.stubGlobal('document', { body: 'body' })

const { closeTicketPreview, extensions, openTicket, ticketPage, ticketPreview, ticketShown } = await import('./extensions.svelte')

const gmail = (tickets?: true, preview?: true) => ({
  dir: '/x/gmail',
  linked: false,
  id: 'gmail',
  enabled: true,
  logo: null,
  problems: [],
  commands: [],
  pending: [],
  manifest: {
    id: 'gmail',
    name: { en: 'Gmail' },
    version: '1.0.0',
    wasm: 'gmail.wasm',
    contributes: { panels: [{ id: 'mail', title: { en: 'Mail' }, page: 'mail.html' }, { id: 'thread', title: { en: 'Thread' }, page: 'thread.html', tickets: preview }], items: [{ slot: 'header.pages', id: 'mail', label: { en: 'Mail' }, action: { 'panel.open': 'mail' }, tickets }] },
  },
})

const url = 'https://mail.google.com/mail/#all/1'

describe('a click on a ticket chip', () => {
  it('opens the page of the extension that owns the chip and sends it ticket.clicked', async () => {
    extensions.list = [gmail(true)] as never
    invoke.mockClear()
    await openTicket('gmail', 'Re: devis', url)
    expect(ticketPage('gmail')?.id).toBe('mail')
    expect(projects.page).toBe('gmail.mail')
    expect(invoke.mock.calls).toEqual([['extensions_wasm_event', { id: 'gmail', name: 'ticket.clicked', agent: null, data: JSON.stringify({ page: 'mail', key: 'Re: devis', url }) }]])
  })

  it('opens the browser without such a page, or for the chips of another extension', async () => {
    extensions.list = [gmail()] as never
    invoke.mockClear()
    await openTicket('gmail', 'Re: devis', url)
    extensions.list = [gmail(true)] as never
    await openTicket('jira', 'RING-1', url)
    expect(ticketPage('jira')).toBeNull()
    expect(invoke.mock.calls).toEqual([
      ['open_link', { url }],
      ['open_link', { url }],
    ])
  })

  it('opens the preview panel of the extension in a dialog instead, and tells it which chip once the page is loaded', async () => {
    extensions.list = [gmail(true, true)] as never
    invoke.mockClear()
    mount.mockClear()
    await openTicket('gmail', 'Re: devis', url, 'Thread Jessica')
    expect(invoke).not.toHaveBeenCalled()
    expect(mount).toHaveBeenCalledTimes(1)
    const props = mount.mock.calls[0][1].props
    expect(props).toMatchObject({ key: 'Re: devis', url, title: 'Thread Jessica', panel: { id: 'thread', extension: 'gmail' } })
    expect(ticketPreview('jira')).toBeNull()
    await openTicket('gmail', 'Other', url)
    expect(unmount).toHaveBeenCalledTimes(1)
    closeTicketPreview()
    expect(unmount).toHaveBeenCalledTimes(2)
    await ticketShown(ticketPreview('gmail')!, 'Re: devis', url)
    expect(invoke.mock.calls).toEqual([['extensions_wasm_event', { id: 'gmail', name: 'ticket.preview', agent: null, data: JSON.stringify({ panel: 'thread', key: 'Re: devis', url }) }]])
  })
})

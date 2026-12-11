import { expect, it, vi } from 'vitest'

const setItem = vi.fn()
vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: () => {} })
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }))
vi.mock('./stream', () => ({ known: { terminal: [] } }))

const { remember } = await import('./catalogs.svelte')

const response = (model: string) => ({ commands: [{ name: 'review', description: 'r' }], models: [{ value: model, displayName: model, description: '' }], agents: [] })
const writes = () => setItem.mock.calls.filter(([key]) => key === 'squadron.catalogs').length

it('writes the catalog only when it changes', () => {
  remember('/a', response('opus'))
  remember('/a', response('opus'))
  expect(writes()).toBe(1)
  remember('/a', response('sonnet'))
  expect(writes()).toBe(2)
})

it('still writes the account every time', () => {
  remember('/a', { ...response('sonnet'), account: { email: 'x@y.z' } })
  remember('/a', { ...response('sonnet'), account: { email: 'x@y.z' } })
  expect(setItem.mock.calls.filter(([key]) => key === 'squadron.account')).toHaveLength(2)
})

it('takes models and agent types from the last initialized project and stores it last', async () => {
  const { catalogs, models, agentTypes, newest } = await import('./catalogs.svelte')
  remember('/b', { ...response('haiku'), agents: [{ agentType: 'b' }] })
  remember('/a', { ...response('opus'), agents: [{ agentType: 'a' }] })
  expect(models()[0].value).toBe('opus')
  expect(agentTypes('/unknown')).toEqual([{ agentType: 'a' }])
  expect(newest()[0]).toBe(catalogs['/a'])
  expect(Object.keys(JSON.parse(setItem.mock.calls.findLast(([key]) => key === 'squadron.catalogs')![1])).at(-1)).toBe('/a')
})

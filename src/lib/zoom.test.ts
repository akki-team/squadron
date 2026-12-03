import { expect, test, vi } from 'vitest'

vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: () => ({ setZoom: async () => {} }) }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { nextZoom } = await import('./zoom.svelte')
const key = (key: string, code = '', ctrlKey = true) => ({ key, code, ctrlKey, metaKey: false, altKey: false })

test('steps the zoom with Ctrl and the plus, minus and zero keys', () => {
  expect(nextZoom(1, key('+'))).toBe(1.1)
  expect(nextZoom(1, key('='))).toBe(1.1)
  expect(nextZoom(1, key('-'))).toBe(0.9)
  expect(nextZoom(1.5, key('à', 'Digit0'))).toBe(1)
  expect(nextZoom(2, key('+'))).toBe(2)
  expect(nextZoom(0.67, key('-'))).toBe(0.67)
  expect(nextZoom(1, key('+', '', false))).toBeUndefined()
  expect(nextZoom(1, key('a'))).toBeUndefined()
})

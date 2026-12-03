import { getCurrentWebview } from '@tauri-apps/api/webview'

const KEY = 'squadron.zoom'
const STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

export const zoom = () => Number(localStorage.getItem(KEY)) || 1

export function nextZoom(current: number, e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return
  if (['+', '='].includes(e.key) || e.code === 'NumpadAdd') return STEPS.find((s) => s > current + 0.001) ?? current
  if (e.key === '-' || e.code === 'NumpadSubtract') return STEPS.findLast((s) => s < current - 0.001) ?? current
  if (['Digit0', 'Numpad0'].includes(e.code)) return 1
}

export const applyZoom = () => getCurrentWebview().setZoom(zoom()).catch(() => {})

export function followZoom() {
  applyZoom()
  addEventListener('storage', (e) => e.key === KEY && applyZoom())
  addEventListener(
    'keydown',
    (e) => {
      const next = nextZoom(zoom(), e)
      if (next === undefined) return
      e.preventDefault()
      e.stopPropagation()
      localStorage.setItem(KEY, String(next))
      applyZoom()
    },
    true,
  )
}

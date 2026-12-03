import { getCurrentWebview } from '@tauri-apps/api/webview'

const KEY = 'squadron.zoom'
const STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
export const SIZES = [0.9, 1, 1.1, 1.25, 1.5]

const stored = () => Number(localStorage.getItem(KEY)) || 1
const view = $state({ zoom: stored() })

export const zoom = () => view.zoom

export function nextZoom(current: number, e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return
  if (['+', '='].includes(e.key) || e.code === 'NumpadAdd') return STEPS.find((s) => s > current + 0.001) ?? current
  if (e.key === '-' || e.code === 'NumpadSubtract') return STEPS.findLast((s) => s < current - 0.001) ?? current
  if (['Digit0', 'Numpad0'].includes(e.code)) return 1
}

const apply = () => getCurrentWebview().setZoom(view.zoom).catch(() => {})

export function setZoom(value: number) {
  view.zoom = value
  localStorage.setItem(KEY, String(value))
  apply()
}

export function followZoom() {
  apply()
  addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    view.zoom = stored()
    apply()
  })
  addEventListener(
    'keydown',
    (e) => {
      const next = nextZoom(view.zoom, e)
      if (next === undefined) return
      e.preventDefault()
      e.stopPropagation()
      setZoom(next)
    },
    true,
  )
}

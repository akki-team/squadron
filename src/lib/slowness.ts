import type { invoke as Send } from '@tauri-apps/api/core'

const TICK = 100
const FREEZE = 200

export function lateBy(previous: number, now: number) {
  const late = now - previous - TICK
  return late >= FREEZE && late < 60_000 ? Math.round(late) : 0
}

export function watchSlowness(invoke: typeof Send, window: string) {
  let last = performance.now()
  document.addEventListener('visibilitychange', () => (last = performance.now()))
  setInterval(() => {
    const now = performance.now()
    const late = lateBy(last, now)
    last = now
    if (late && document.visibilityState === 'visible')
      void invoke('log_slow', { text: `ui blocked ${late} ms · window ${window} · ${document.getElementsByTagName('*').length} nodes · up ${Math.round(now / 60_000)} min` }).catch(() => {})
  }, TICK)
}

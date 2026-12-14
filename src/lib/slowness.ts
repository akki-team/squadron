import type { invoke as Send } from '@tauri-apps/api/core'

const TICK = 100
const FREEZE = 200
const KEPT = 200
const MOUNT = 30

type Note = { at: number; text: string }

export const notes: Note[] = []

export function note(text: string, at = performance.now()) {
  notes.push({ at, text })
  if (notes.length > KEPT) notes.shift()
}

export function mounting(name: string) {
  const at = performance.now()
  return () => {
    const ms = performance.now() - at
    if (ms >= MOUNT) note(`mount ${name} ${Math.round(ms)} ms`, at)
  }
}

export function lateBy(previous: number, now: number) {
  const late = now - previous - TICK
  return late >= FREEZE && late < 60_000 ? Math.round(late) : 0
}

export function during(list: Note[], from: number, to: number) {
  const counts = new Map<string, number>()
  for (const n of list) if (n.at >= from && n.at <= to) counts.set(n.text, (counts.get(n.text) ?? 0) + 1)
  return [...counts].map(([text, n]) => (n > 1 ? `${text} ×${n}` : text)).join(', ')
}

export function watchSlowness(invoke: typeof Send, window: string) {
  let last = performance.now()
  document.addEventListener('visibilitychange', () => (last = performance.now()))
  setInterval(() => {
    const now = performance.now()
    const late = lateBy(last, now)
    const seen = during(notes, last - TICK, now)
    last = now
    if (late && document.visibilityState === 'visible')
      void invoke('log_slow', { text: `ui blocked ${late} ms · window ${window} · ${document.getElementsByTagName('*').length} nodes · up ${Math.round(now / 60_000)} min${seen ? ` · ${seen}` : ''}` }).catch(() => {})
  }, TICK)
}

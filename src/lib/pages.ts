export type Notice = { count: number; label: string; tone: 'wait' | 'info'; detail: string }

type Shown = { badge?: string | null; waiting?: { count: number; detail: string } | null } | undefined

export function noticeOf(shown: Shown): Notice | null {
  if (shown?.waiting?.count) return { count: shown.waiting.count, label: String(shown.waiting.count), tone: 'wait', detail: shown.waiting.detail }
  const badge = shown?.badge?.trim()
  return badge ? { count: Math.max(1, Number.parseInt(badge) || 1), label: badge, tone: 'info', detail: '' } : null
}

export function totalOf(notices: (Notice | null)[]): Notice | null {
  const all = notices.filter((n): n is Notice => !!n)
  if (!all.length) return null
  const count = all.reduce((sum, n) => sum + n.count, 0)
  return { count, label: String(count), tone: all.some((n) => n.tone === 'wait') ? 'wait' : 'info', detail: '' }
}

export const pinnedOf = (shown: string[], pinned: string[], max: number) => shown.filter((key) => pinned.includes(key)).slice(0, max)

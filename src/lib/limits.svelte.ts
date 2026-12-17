import { OWN } from './accounts.svelte'

export type Limit = { utilization: number; resetsAt: number }
export type Windows = { five_hour?: Limit; seven_day?: Limit }

const OTHERS = 'squadron.accountLimits'

function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback
  } catch {
    return fallback
  }
}

const limits = $state<Record<string, Windows>>({ ...stored<Record<string, Windows>>(OTHERS, {}), [OWN]: stored<Windows>('limits', {}) })

export const limitsOf = (id = OWN): Windows => limits[id] ?? {}

export function track(windows: Windows, id = OWN) {
  limits[id] = { ...limits[id], ...windows }
  save()
}

export function forgetLimits(id: string) {
  delete limits[id]
  save()
}

function save() {
  const { [OWN]: own, ...others } = $state.snapshot(limits)
  try {
    localStorage.setItem('limits', JSON.stringify(own))
    localStorage.setItem(OTHERS, JSON.stringify(others))
  } catch {}
}

export const usedNow = (limit: Limit | undefined, now: number) => (!limit || limit.resetsAt * 1000 <= now ? 0 : limit.utilization)

export const exhausted = (id: string, now: number) => {
  const { five_hour, seven_day } = limitsOf(id)
  return usedNow(five_hour, now) >= 1 || usedNow(seven_day, now) >= 1
}

export function limitHit(message: string): 'session' | 'week' | 'plan' | null {
  const what = /hit your (.{0,40}?) ?limit/i.exec(message)?.[1]
  if (what === undefined) return null
  return /week|7-day/i.test(what) ? 'week' : /session|5-hour/i.test(what) ? 'session' : 'plan'
}

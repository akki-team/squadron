export type BannerText = string | Record<string, string>

export type BannerAction = { id: string; label: BannerText; url?: string; keep?: boolean }

export type Banner = {
  extension: string
  text: BannerText
  detail?: BannerText
  tone?: 'info' | 'urgent'
  at?: number
  expires?: number
  icon?: string
  actions?: BannerAction[]
  close?: BannerText
  data?: unknown
  since: number
}

export type BannerStyle = 'strip' | 'card'

export const ROLL_EVERY = 6000

export const CARDS = 3

export const urgent = (b: Banner) => b.tone === 'urgent'

export const live = (b: Banner, now: number) => !b.expires || b.expires * 1000 > now

export const orderBanners = (list: Banner[], now: number) => list.filter((b) => live(b, now)).sort((a, b) => Number(urgent(b)) - Number(urgent(a)) || b.since - a.since)

export const rolls = (shown: Banner | undefined, count: number) => count > 1 && !!shown && !urgent(shown)

export const say = (value: BannerText | undefined, locale: string) => (value === undefined ? '' : typeof value === 'string' ? value : (value[locale] ?? value.en ?? Object.values(value)[0] ?? ''))

export function when(at: number, now: number): { key: 'in' | 'now' | 'ago'; minutes: number } {
  const diff = at * 1000 - now
  const minutes = Math.round(Math.abs(diff) / 60000)
  if (minutes < 1) return { key: 'now', minutes: 0 }
  return { key: diff > 0 ? 'in' : 'ago', minutes }
}

export function placed(list: Banner[], banner: Omit<Banner, 'since'>, now: number): Banner[] {
  const old = list.find((b) => b.extension === banner.extension)
  const since = old && (urgent(old) || !urgent(banner as Banner)) ? old.since : now
  return [...list.filter((b) => b.extension !== banner.extension), { ...banner, since }]
}

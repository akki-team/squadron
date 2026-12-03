import { invoke } from '@tauri-apps/api/core'
import { ICONS, LOGO } from './extensions'
import { orderBanners, placed, live, type Banner, type BannerAction, type BannerStyle } from './banners'
import { patchSettings, settings } from './settings.svelte'

const STYLE = 'banner-style'
const CALLERS = 'banner-callers'

const stored = <T>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}

export const banners = $state({
  list: [] as Banner[],
  current: '',
  now: Date.now(),
  style: (stored<string>(STYLE, 'strip') === 'card' ? 'card' : 'strip') as BannerStyle,
  callers: stored<string[]>(CALLERS, []),
})

export function setBannerStyle(style: BannerStyle) {
  banners.style = style
  localStorage.setItem(STYLE, JSON.stringify(style))
}

const tell = (extension: string, name: string, data: unknown) => invoke('extensions_wasm_event', { id: extension, name, agent: null, data: JSON.stringify(data) }).catch(() => {})

const drop = (extension: string) => (banners.list = banners.list.filter((b) => b.extension !== extension))

export function answerBanner(reply: string, extension: string, banner: Omit<Banner, 'extension' | 'since'> | null) {
  const answer = (error: string | null = null) => invoke('extensions_wasm_answer', { reply, value: null, error }).catch(() => {})
  if (!banner) {
    drop(extension)
    return answer()
  }
  if (settings.banners_off.includes(extension)) return answer('banners are off')
  if (banner.icon !== undefined && banner.icon !== LOGO && !ICONS.includes(banner.icon)) return answer(`The icon of a banner is one of ${[...ICONS, LOGO].join(', ')}.`)
  if (!banners.callers.includes(extension)) {
    banners.callers = [...banners.callers, extension]
    localStorage.setItem(CALLERS, JSON.stringify(banners.callers))
  }
  const now = Date.now()
  banners.list = placed(banners.list, { ...banner, extension }, now)
  banners.now = now
  if (orderBanners(banners.list, now)[0]?.extension === extension) banners.current = extension
  answer()
}

export function closeBanner(b: Banner) {
  drop(b.extension)
  tell(b.extension, 'banner.closed', { data: b.data ?? null })
}

export function runBannerAction(b: Banner, action: BannerAction) {
  if (action.url) invoke('open_link', { url: action.url }).catch(() => {})
  if (!action.keep) drop(b.extension)
  tell(b.extension, 'banner.action', { action: action.id, data: b.data ?? null })
}

export async function setBannersOn(extension: string, on: boolean) {
  const rest = settings.banners_off.filter((id) => id !== extension)
  await patchSettings({ banners_off: on ? rest : [...rest, extension] })
  const b = banners.list.find((x) => x.extension === extension)
  if (!on && b) closeBanner(b)
}

export function forgetBanners(enabled: (extension: string) => boolean) {
  if (banners.list.some((b) => !enabled(b.extension))) banners.list = banners.list.filter((b) => enabled(b.extension))
}

$effect.root(() => {
  $effect(() => {
    if (!banners.list.length) return
    const timer = setInterval(() => {
      banners.now = Date.now()
      if (banners.list.some((b) => !live(b, banners.now))) banners.list = banners.list.filter((b) => live(b, banners.now))
    }, 15000)
    return () => clearInterval(timer)
  })
})

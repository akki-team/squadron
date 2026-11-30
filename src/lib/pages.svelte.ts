import { shown } from './layout-slots.svelte'
import { pinnedOf } from './pages'
import { patchSettings, settings } from './settings.svelte'

export const pinnedPages = () => pinnedOf(shown('header.pages'), settings.pages_pinned, settings.pages_pins)

export const pinFull = (key: string) => !settings.pages_pinned.includes(key) && pinnedPages().length >= settings.pages_pins

export function togglePin(key: string) {
  const rest = settings.pages_pinned.filter((k) => k !== key)
  return patchSettings({ pages_pinned: rest.length < settings.pages_pinned.length ? rest : [...rest, key] })
}

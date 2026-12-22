import { settings, patchSettings } from './settings.svelte'
import { OWN_THEME, ownVars, themeVars, type OwnTheme, type Vars } from './themes'

export type Draft = Omit<OwnTheme, 'vars'>

export const editor = $state<{ draft: Draft | null }>({ draft: null })

export async function saveDraft(base: Vars) {
  if (!editor.draft) return
  const draft = $state.snapshot(editor.draft)
  const theme: OwnTheme = { ...draft, name: draft.name.trim(), vars: ownVars(themeVars(draft, base)) }
  const themes = $state.snapshot(settings.themes)
  await patchSettings({
    themes: themes.some((own) => own.id === theme.id) ? themes.map((own) => (own.id === theme.id ? theme : own)) : [...themes, theme],
    theme: OWN_THEME + theme.id,
  })
  editor.draft = null
}

export const deleteTheme = (id: string) =>
  patchSettings({ themes: $state.snapshot(settings.themes).filter((own) => own.id !== id), theme: settings.theme === OWN_THEME + id ? '' : settings.theme })

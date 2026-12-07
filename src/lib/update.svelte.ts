import { getVersion } from '@tauri-apps/api/app'
import { invoke } from '@tauri-apps/api/core'
import { ask, message } from './asking.svelte'
import { relaunch } from '@tauri-apps/plugin-process'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { ui } from './actions.svelte'
import { agents, closeAll } from './agents.svelte'
import { loadCatalog } from './extensions.svelte'
import { errorText, t } from './i18n/index.svelte'
import { notify } from './notify.svelte'

export const update = $state<{
  found: Update | null
  progress: number | null
  error: string
  checking: boolean
  pending: { squadron: boolean; catalog: boolean }
  checked: boolean
}>({
  found: null,
  progress: null,
  error: '',
  checking: false,
  pending: { squadron: false, catalog: false },
  checked: false,
})

const TOLD = 'squadron.update-told'

export async function lookForUpdate() {
  if (import.meta.env.DEV) return
  try {
    update.found = await check()
  } catch {}
  const version = update.found?.version
  if (!version || localStorage.getItem(TOLD) === version) return
  localStorage.setItem(TOLD, version)
  notify('updates', t('notify.squadronUpdate'), t('notify.squadronUpdateBody', { version }), { settings: 'about' })
}

export const news = $state<{ version: string }>({ version: '' })

export const UPDATED_FROM = 'squadron.updated-from'

export type Release = { name: string; date: string; text: string }

export const releasesIn = (changelog: string): Release[] =>
  changelog
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [head, ...body] = block.split('\n')
      const [name, date] = head.split(' · ')
      return { name: name.trim(), date: date?.trim() ?? '', text: body.join('\n').trim() }
    })

export async function showChangelogOnce() {
  if (import.meta.env.DEV) return
  const version = await getVersion()
  const seen = localStorage.getItem('squadron.seen-version')
  localStorage.setItem('squadron.seen-version', version)
  if (!seen || seen === version) return
  news.version = version
  localStorage.setItem(UPDATED_FROM, seen)
}

export function openChangelog() {
  news.version = ''
  ui.settingsAnchor = 'news'
  ui.settings = 'about'
}

export async function checkNow() {
  ui.updates = true
  if (update.checking) return
  update.checking = true
  update.checked = false
  update.pending = { squadron: true, catalog: true }
  try {
    await Promise.all([
      (import.meta.env.DEV ? Promise.resolve() : check().then((found) => (update.found = found))).finally(() => (update.pending.squadron = false)),
      loadCatalog().finally(() => (update.pending.catalog = false)),
    ])
    if (ui.updates) await new Promise((done) => setTimeout(done, 500))
  } catch {
    ui.updates = false
    return message(t('settings.updateFailed'), { title: t('settings.updateFailedTitle'), icon: 'github' })
  } finally {
    update.checking = false
  }
  if (ui.updates) return
  update.checked = true
  setTimeout(() => (update.checked = false), 3000)
}

export async function install() {
  if (!update.found || update.progress !== null) return
  update.found = (await check().catch(() => null)) ?? update.found
  const found = update.found
  if (await invoke<boolean>('package_manager_busy'))
    return message(t('settings.updatePackagesBusy', { version: found.version }), { title: t('settings.updateTitle'), kind: 'warning' })
  const working = agents.list.filter((a) => a.status === 'working' || a.status === 'waiting').length
  if (
    working &&
    !(await ask(t('settings.updateRestart', { version: found.version, count: working }), {
      title: t('settings.updateTitle'),
      kind: 'warning',
      okLabel: t('settings.updateNow'),
      cancelLabel: t('settings.later'),
    }))
  )
    return
  update.error = ''
  update.progress = 0
  let total = 0
  let done = 0
  try {
    await found.downloadAndInstall((event) => {
      if (event.event === 'Started') total = event.data.contentLength ?? 0
      if (event.event === 'Progress') {
        done += event.data.chunkLength
        update.progress = total ? done / total : 0
      }
    })
    await closeAll()
    await relaunch()
  } catch (e) {
    update.progress = null
    update.error = errorText(e)
  }
}

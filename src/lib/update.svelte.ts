import { getVersion } from '@tauri-apps/api/app'
import { Channel, invoke } from '@tauri-apps/api/core'
import { ask, message } from './asking.svelte'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { ui } from './actions.svelte'
import { agents, closeAll } from './agents.svelte'
import { checkModel, dictation, loadModel } from './dictation.svelte'
import { newer } from './extensions'
import { catalog, loadCatalog } from './extensions.svelte'
import { errorText, locale, t } from './i18n/index.svelte'
import { notify } from './notify.svelte'
import { settings } from './settings.svelte'

export const update = $state<{
  found: Update | null
  progress: number | null
  error: string
  checking: boolean
  pending: { squadron: boolean; catalog: boolean; claude: boolean; speech: boolean }
  missed: { squadron: boolean; claude: boolean; speech: boolean }
  checked: boolean
}>({
  found: null,
  progress: null,
  error: '',
  checking: false,
  pending: { squadron: false, catalog: false, claude: false, speech: false },
  missed: { squadron: false, claude: false, speech: false },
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

export const claude = $state<{ current: string; from: string; latest: string; status: 'busy' | 'done' | 'error' | null; error: string }>({
  current: '',
  from: '',
  latest: '',
  status: null,
  error: '',
})

export const claudeNewer = () => !!claude.current && !!claude.latest && newer(claude.latest, claude.current)

async function readClaude() {
  claude.current = (await invoke<string>('claude_version', { path: settings.claude })).split(' ')[0]
}

export async function checkClaude() {
  const [, known] = await Promise.all([
    readClaude().catch(() => (claude.current = '')),
    invoke<string>('claude_latest').then(
      (v) => ((claude.latest = v), true),
      () => false,
    ),
  ])
  return known
}

export async function updateClaude() {
  if (claude.status === 'busy' || !claudeNewer()) return
  claude.status = 'busy'
  claude.error = ''
  claude.from = claude.current
  try {
    const said = await invoke<string>('claude_update', { path: settings.claude })
    await readClaude()
    if (newer(claude.latest, claude.current)) throw said || t('extensions.claudeStillOld', { version: claude.current })
    claude.status = 'done'
  } catch (e) {
    claude.status = 'error'
    claude.error = errorText(e)
  }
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

const files = import.meta.glob<string>('../../CHANGELOG*.md', { query: '?raw', import: 'default', eager: true })

export const ownReleases = () => releasesIn(files[`../../CHANGELOG.${locale()}.md`] ?? files['../../CHANGELOG.md'])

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
  update.pending = { squadron: true, catalog: true, claude: true, speech: true }
  update.missed = { squadron: false, claude: false, speech: false }
  if (update.progress === null) update.error = ''
  if (claude.status !== 'busy') claude.status = null
  if (dictation.updating !== 'busy') dictation.updating = null
  await Promise.all([
    (import.meta.env.DEV ? Promise.resolve() : check().then((found) => (update.found = found)))
      .catch(() => (update.missed.squadron = true))
      .finally(() => (update.pending.squadron = false)),
    loadCatalog().finally(() => (update.pending.catalog = false)),
    checkClaude()
      .then((known) => (update.missed.claude = !known))
      .finally(() => (update.pending.claude = false)),
    loadModel()
      .catch(() => {})
      .then(checkModel)
      .then((known) => (update.missed.speech = !known))
      .finally(() => (update.pending.speech = false)),
  ])
  if (ui.updates) await new Promise((done) => setTimeout(done, 500))
  update.checking = false
  if (ui.updates) return
  if (update.missed.squadron) return message(t('settings.updateFailed'), { title: t('settings.updateFailedTitle'), icon: 'github' })
  if (update.missed.claude || update.missed.speech || catalog.error) return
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
  const progress = new Channel<number>()
  progress.onmessage = (done) => (update.progress = done)
  try {
    await invoke('install_update', { progress })
    await closeAll()
    await invoke('relaunch_after_update')
  } catch (e) {
    update.progress = null
    update.error = errorText(e)
  }
}

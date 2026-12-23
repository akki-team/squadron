import { mount, unmount } from 'svelte'
import { MediaQuery } from 'svelte/reactivity'
import { getVersion } from '@tauri-apps/api/app'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { run, ui, type Context } from './actions.svelte'
import { agents, archivable, archive, find, persist, shownAgent } from './agents.svelte'
import { pointed } from './artifacts.svelte'
import { draftClosed, drafts } from './drafts.svelte'
import { parseChips, parseDraft, withChips } from './newAgentDraft'
import { editProject, ordered, projects } from './projects.svelte'
import { isDemo } from './demoId'
import { answerBanner } from './banners.svelte'
import { ask, message } from './asking.svelte'
import { notify, type Target } from './notify.svelte'
import { errorText, locale, t } from './i18n/index.svelte'
import { layout, setPanel } from './layout.svelte'
import { accountHostsOf, ACCOUNT_HOST, active, AGENTS, EXTENSION_SLOTS, EXEC_SECRETS, execOf, argsOf, PROJECTS, USAGE, ARGS, catalogOf, EXEC, SKILLS, skillsOf, type Source, grantsOf, itemsOf, keyedItem, spotlightOf, load, NET, panelsOf, promptOf, text, themeOf, overlayOf, backgroundOf, toolsOf, updatesOf, type Account, type CatalogEntry, type Category, type OptionValue, type Found, type Item, type Extension, type Panel, type Text, patchBadge, patchShown, type Shown, type Waiting } from './extensions'
import type { Slot } from './slots'
import { MAC } from './shortcuts'
import { note } from './slowness'
import { workdir, type Agent } from './stream'
import { waitingKind } from './activity'
import { type as typeInTerminal } from './terminals.svelte'
import { patchSettings, settings } from './settings.svelte'
import { ownTheme } from './themes'
import { revealFile } from './editor.svelte'

export const extensions = $state({ list: [] as Extension[], sources: [] as string[], origins: {} as Record<string, string>, hashes: {} as Record<string, string>, accounts: {} as Record<string, Account[]>, options: {} as Record<string, Record<string, OptionValue>>, errors: {} as Record<string, string>, unloaded: [] as string[], shown: {} as Record<string, Shown> })


export const shownLabel = (key: string) => extensions.shown[key]?.label

export const badgeOf = (key: string, project?: string) => (project && extensions.shown[key]?.badges?.[project]) || extensions.shown[key]?.badge

export const vignetteOf = (key: string) => extensions.shown[key]?.vignette

const optedOut = (key: string, project: string | undefined) => extensionItem('agent.tools', key)?.projects === 'opt-in' && !settings.item_projects[key]?.includes(project ?? '')

export const hiddenIn = (key: string, project: string | undefined) => optedOut(key, project) || !!projects.list.find((p) => p.path === project)?.items_hidden?.includes(key)

const WAITS_HIDDEN = 'squadron.waits-hidden'
const waitsHidden: Record<string, string> = $state(JSON.parse(localStorage.getItem(WAITS_HIDDEN) ?? '{}'))
const waitId = (w: Waiting) => `${w.count} ${w.detail}`

export function hideWait(key: string) {
  const w = extensions.shown[key]?.waiting
  if (w) waitsHidden[key] = waitId(w)
  localStorage.setItem(WAITS_HIDDEN, JSON.stringify(waitsHidden))
}

export const PLACES = ['tab', 'overview', 'pages', 'tool', 'desktop'] as const
export type Place = (typeof PLACES)[number]

export const shownIn = (extension: string, place: Place) => !settings.extension_places_off[extension]?.includes(place)

export async function setShownIn(extension: string, place: Place, on: boolean) {
  const off = (settings.extension_places_off[extension] ?? []).filter((p) => p !== place)
  const { [extension]: _, ...others } = settings.extension_places_off
  const next = on ? off : [...off, place]
  await patchSettings({ extension_places_off: next.length ? { ...others, [extension]: next } : others })
}

const PLACES_USED = 'squadron.extension-places'
const placesUsed: Record<string, Place[]> = $state(JSON.parse(localStorage.getItem(PLACES_USED) ?? '{}'))

function use(extension: string, ...places: Place[]) {
  const fresh = places.filter((p) => !placesUsed[extension]?.includes(p))
  if (!fresh.length) return
  placesUsed[extension] = [...(placesUsed[extension] ?? []), ...fresh]
  localStorage.setItem(PLACES_USED, JSON.stringify(placesUsed))
}

export const placesOf = (extension: string) => PLACES.filter((p) => placesUsed[extension]?.includes(p) || !shownIn(extension, p))

export const extensionWaits = (place: Place) =>
  EXTENSION_SLOTS.flatMap((slot) => itemsOf(extensions.list, slot)).flatMap((item) => {
    const w = extensions.shown[item.key]?.waiting
    return w && waitsHidden[item.key] !== waitId(w) && shownIn(item.extension, place) ? [{ item, ...w }] : []
  })

export const waitCount = (place: Place, project?: string) => extensionWaits(place).reduce((n, w) => n + (project === undefined || w.project === project ? w.count : 0), 0)

const info = (agent: Agent) => ({ id: agent.id, name: agent.name, project: agent.project, dir: workdir(agent) })

const told = (agent: Agent) => ({ ...info(agent), name: agent.autoName ? '' : agent.name })

export const panelHovered: Record<string, boolean> = {}

const projectTabs = () =>
  ordered()
    .filter((p) => p.exists && !isDemo(p.path))
    .map((p) => ({ dir: p.path, name: p.name, color: p.color || null, pinned: p.pinned, agents: agents.list.filter((a) => a.project === p.path).length }))

const stateOf = (agent: Agent) => ({
  ...info(agent),
  status: agent.status,
  since: Math.round(agent.since),
  pinned: !!agent.pinned,
  remote: !!agent.remote,
  shown: agent.id === shownAgent(),
  branch: agent.worktree?.branch ?? null,
  archivable: archivable(agent),
})

export const commandLine = (key: string) =>
  key.startsWith(EXEC_SECRETS)
    ? t('extensions.execSecrets', { program: key.slice(EXEC_SECRETS.length) })
    : key.startsWith(EXEC)
    ? t('extensions.anyArgs', { program: key.slice(EXEC.length) })
    : key.startsWith(NET)
      ? t('extensions.network', { host: key.slice(NET.length) })
      : key.startsWith(ACCOUNT_HOST)
        ? t('extensions.accountHost', { from: key.slice(ACCOUNT_HOST.length).split('>')[0], to: key.split('>')[1] })
      : key.startsWith(ARGS)
        ? t('extensions.claudeArgs', { args: (JSON.parse(key.slice(ARGS.length)) as string[]).join(' ') })
        : key.startsWith(SKILLS)
          ? t('extensions.claudeSkills', { skills: (JSON.parse(key.slice(SKILLS.length)) as string[]).map((s) => s.split(/[\\/]/).pop()).join(', ') })
        : key === `${AGENTS}read`
          ? t('extensions.agentsRead')
          : key === `${AGENTS}archive`
            ? t('extensions.agentsArchive')
            : key === `${AGENTS}activity`
              ? t('extensions.agentsActivity')
              : key === `${AGENTS}show`
                ? t('extensions.agentsShow')
                : key === `${PROJECTS}read`
                  ? t('extensions.projectsRead')
                  : key === `${USAGE}read`
                    ? t('extensions.usageRead')
                    : key === `${USAGE}stats`
                      ? t('extensions.usageStats')
                      : key

const app = getVersion().catch(() => '')

export async function loadExtensions() {
  const listing = await invoke<{ extensions: Found[]; disabled: string[]; approved: Record<string, string[]>; sources: string[]; origins: Record<string, string>; hashes?: Record<string, string>; accounts?: Record<string, Account[]>; options?: Record<string, Record<string, OptionValue>> }>('extensions_list')
  extensions.list = load(listing.extensions, listing.disabled, listing.approved, await app)
  extensions.sources = listing.sources
  extensions.origins = listing.origins
  extensions.hashes = listing.hashes ?? {}
  extensions.accounts = listing.accounts ?? {}
  extensions.options = listing.options ?? {}
  if (getCurrentWindow().label !== 'main') return
  for (const [project, kind] of Object.entries(layout.panels)) if (kind.startsWith('extension:') && !panelsOf(extensions.list).some((p) => p.key === kind && !p.window)) setPanel(project, null)
  if (projects.page && !pagePanel(projects.page)) (projects.usage = false), (projects.page = null)
  for (const extension of extensions.list) {
    const key = `${extension.id}\n${extension.pending.join('\n')}`
    if (!extension.enabled || !extension.manifest || extension.problems.length || !extension.pending.length || asked.has(key)) continue
    asked.add(key)
    requestApproval(extension)
  }
}

const asked = new Set<string>()

export async function requestApproval(extension: Extension) {
  if (!extension.manifest) return false
  const name = text(extension.manifest.name, locale())
  const yes = await ask(t('extensions.askText', { name }), {
    title: t('extensions.askTitle', { name }),
    kind: 'warning',
    okLabel: t('extensions.allow'),
    cancelLabel: t('extensions.later'),
    lines: extension.pending.map(commandLine),
  })
  if (yes) await approve(extension)
  return yes
}

listen('extensions-changed', () => loadExtensions())

listen<{ id: string; agent: string; tool: string; args: unknown }>('extensions-tool', async ({ payload: { id, agent, tool, args } }) => {
  if (getCurrentWindow().label !== 'main') return
  const reply = (ok: boolean, text: string) => invoke('extensions_tool_reply', { id, ok, text })
  const found = toolsOf(extensions.list).find((t) => t.name === tool)
  const caller = find(agent)
  if (!found || !caller) return reply(false, found ? 'Only agents started by Squadron can use extension tools.' : `The tool ${tool} is no longer available.`)
  try {
    if (!found.command) return reply(true, await invoke<string>('extensions_wasm_tool', { id: found.extension, name: found.tool, input: JSON.stringify(args ?? {}), agent: info(caller), call: id }))
    const [ok, text] = await invoke<[boolean, string]>('extension_exec', { dir: workdir(caller), command: found.command })
    reply(ok, text || '(no output)')
  } catch (e) {
    reply(false, String(e))
  }
})

export const extensionItems = (slot: Slot) => itemsOf(extensions.list, slot)

export const spotlightItems = () => spotlightOf(extensions.list)

export const itemForKeys = (keys: string) => keyedItem(extensions.list, keys, MAC)

export const shareTool = (extension: string, tool: string, input: unknown, agent: Agent) =>
  invoke<string>('extensions_wasm_tool', { id: extension, name: tool, input: JSON.stringify(input), agent: info(agent) })

export const releaseTool = (extension: string, tool: string, input: unknown, agent: string) =>
  invoke<string>('extensions_wasm_tool', { id: extension, name: tool, input: JSON.stringify(input), agent: { id: agent, name: '', project: '', dir: '' } })

export const extensionItem = (slot: Slot, key: string) => extensionItems(slot).find((i) => i.key === key)

export async function runItem(item: Item, { project, agent }: Context) {
  const action = item.action
  if ('squadron' in action) return run(action.squadron, { project, agent })
  if ('url.open' in action) return invoke('open_link', { url: action['url.open'] })
  if (item.slot === 'header.pages') return openPage(item.key)
  if ('panel.open' in action) {
    const panel = panelsOf(extensions.list).find((p) => p.extension === item.extension && p.id === action['panel.open'])
    return panel && openPanel(panel, agent?.project ?? project?.path, true)
  }
  if ('run' in action)
    return invoke('extensions_wasm_run', { id: item.extension, action: action.run, agent: agent && info(agent) }).catch((e) => message(errorText(e), { kind: 'error', title: item.extension }))
  if (!agent || 'artifact.share' in action) return
  if ('prompt.insert' in action) pointed[agent.id] = [...(pointed[agent.id] ?? []), promptOf(action['prompt.insert'], info(agent))]
  else {
    const extension = extensions.list.find((m) => m.id === item.extension)
    if (!item.allowed && !(extension && (await requestApproval(extension)))) return
    typeInTerminal(workdir(agent), `${action['terminal.run']}\r`)
    setPanel(agent.project, 'terminal')
  }
}

export async function openPage(key: string) {
  const panel = pagePanel(key)
  const windows = await import('./extensionWindows.svelte')
  if (panel && (settings.pages_windowed.includes(key) || windows.windowOpen(panel))) return windows.openWindow(panel)
  projects.overview = projects.board = projects.pulls = false
  projects.usage = true
  projects.page = lastPage.key = key
  localStorage.setItem('squadron.lastPage', key)
}

export const lastPage = $state({ key: localStorage.getItem('squadron.lastPage') })

export const pagePanel = (key: string | null) => {
  const item = key ? extensionItem('header.pages', key) : undefined
  const id = item && 'panel.open' in item.action ? item.action['panel.open'] : null
  return item && panelsOf(extensions.list).find((p) => p.extension === item.extension && p.id === id)
}

export async function openPanel(panel: Panel, project: string | undefined, toggle = false) {
  if (panel.window) return import('./extensionWindows.svelte').then((m) => m.openWindow(panel))
  if (!project) return
  return setPanel(project, toggle && layout.panels[project] === panel.key ? null : panel.key)
}

const posts = new Set<(p: { extension: string; panel: string; message: string }) => void>()

export function onPanelPost(extension: string, panel: string, deliver: (message: unknown) => void) {
  const listener = (p: { extension: string; panel: string; message: string }) => {
    if (p.extension !== extension || p.panel !== panel) return
    try {
      deliver(JSON.parse(p.message))
    } catch {
      deliver(p.message)
    }
  }
  posts.add(listener)
  return () => posts.delete(listener)
}

export const panelSent: Record<string, number> = {}

let linkOpened = 0

export function openLink(url: unknown) {
  if (typeof url !== 'string' || !url.startsWith('https://') || Date.now() - linkOpened < 1000) return
  linkOpened = Date.now()
  invoke('open_link', { url }).catch(() => {})
}

export function panelMessage(panel: Panel, from: Agent | string | null, message: unknown) {
  panelSent[panel.extension] = Date.now()
  return invoke('extensions_wasm_event', { id: panel.extension, name: 'panel.message', agent: typeof from === 'string' ? { id: '', name: '', project: from, dir: from } : from && told(from), data: JSON.stringify({ panel: panel.id, message: message ?? null }) })
}

export const panelClosed = (panel: Panel) =>
  invoke('extensions_wasm_event', { id: panel.extension, name: 'panel.closed', agent: null, data: JSON.stringify({ panel: panel.id }) }).catch(() => {})

export const SETTINGS_PAGE = ':settings'

export const settingsMessage = (extension: string, message: unknown) =>
  invoke('extensions_wasm_event', { id: extension, name: 'settings.message', agent: null, data: JSON.stringify({ message: message ?? null }) })

export async function setOption(extension: string, option: string, value: OptionValue | null) {
  extensions.options[extension] = await invoke<Record<string, OptionValue>>('extensions_option_set', { id: extension, option, value })
}

export const extensionPanel = (kind: string | null) => panelsOf(extensions.list).find((p) => p.key === kind)

export const catalog = $state({ entries: null as CatalogEntry[] | null, sources: [] as Source[], categories: [] as Category[], error: '' })

export async function loadCatalog() {
  try {
    Object.assign(catalog, catalogOf(await invoke('extensions_catalog'), await app), { error: '' })
  } catch (e) {
    catalog.error = errorText(e)
  }
}

export const install = (entry: CatalogEntry) =>
  invoke('extensions_install', { source: entry.source, id: entry.id, archive: entry.archive, sha256: entry.sha256 }).then(loadExtensions)

export const saveAccount = (extension: string, account: string | null, values: Record<string, string>) =>
  invoke<string>('extensions_account_save', { id: extension, account, values }).then(async (saved) => (await loadExtensions(), saved))

export type AccountCheck = { ok: boolean; title: string | Text | null; detail: string | Text | null; field: string | null }

export type CheckState = { running: true } | (AccountCheck & { running?: false; at: number })

export const checks = $state<Record<string, Record<string, CheckState>>>({})

const failed = (e: unknown): AccountCheck => ({ ok: false, title: null, detail: errorText(e), field: null })

export const testAccount = (extension: string, account: string | null, values: Record<string, string>) =>
  invoke<AccountCheck>('extensions_account_check', { id: extension, account, values }).catch(failed)

export function keepCheck(extension: string, account: string, result: AccountCheck) {
  checks[extension] ??= {}
  checks[extension][account] = { ...result, at: Date.now() }
}

export async function checkAccount(extension: string, account: string) {
  checks[extension] ??= {}
  if (checks[extension][account]?.running) return
  checks[extension][account] = { running: true }
  keepCheck(extension, account, await invoke<AccountCheck>('extensions_account_check', { id: extension, account, values: null }).catch(failed))
}

export const checksAccounts = (e: Extension) => e.enabled && !!e.manifest?.wasm && e.manifest.contributes?.accounts?.check === true

export function checkAccounts(e: Extension, unchecked = false) {
  if (!checksAccounts(e)) return
  for (const a of extensions.accounts[e.id] ?? []) if (!unchecked || !checks[e.id]?.[a.id]) void checkAccount(e.id, a.id)
}

export const brokenAccounts = (e: Extension) =>
  checksAccounts(e) &&
  (extensions.accounts[e.id] ?? []).some((a) => {
    const check = checks[e.id]?.[a.id]
    return !!check && !check.running && !check.ok
  })

export const removeAccount = (extension: string, account: string) => invoke('extensions_account_remove', { id: extension, account }).then(loadExtensions)

export const addSource = async (source: string) => {
  const added = await invoke<string>('extensions_source_add', { source })
  await loadExtensions()
  await loadCatalog()
  return added
}

export const removeSource = (source: string) => invoke('extensions_source_remove', { source }).then(loadExtensions).then(loadCatalog)

export async function uninstall(extension: Extension) {
  for (const secret of extension.manifest?.contributes?.secrets ?? []) await invoke('extensions_secret_set', { id: extension.id, name: secret.id, value: null })
  await invoke('extensions_uninstall', { id: extension.id })
  await loadExtensions()
}

export const asks = (entry: CatalogEntry) => [
  ...execOf(entry.permissions?.exec).map(commandLine),
  ...(entry.permissions?.network ?? []).map((h) => commandLine(NET + h)),
  ...accountHostsOf(entry.permissions).map(commandLine),
  ...(entry.permissions?.agents ?? []).map((a) => commandLine(AGENTS + a)),
  ...(entry.permissions?.projects ?? []).map((a) => commandLine(PROJECTS + a)),
  ...(entry.permissions?.usage ?? []).map((a) => commandLine(USAGE + a)),
]

export function newAccess(e: Extension, entry: CatalogEntry) {
  const granted = e.commands.map(commandLine)
  return asks(entry).filter((line) => !granted.includes(line))
}

export async function autoUpdate() {
  for (const c of updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes)) {
    const e = extensions.list.find((x) => x.id === c.id && !x.linked)
    if (!e || !settings.extensions_auto_update.includes(c.id) || newAccess(e, c).length) continue
    try {
      await install(c)
      await notify('updates', t('extensions.autoUpdatedTitle'), t('extensions.autoUpdatedBody', { name: text(c.name, locale()), version: c.version }), { settings: 'discover' })
    } catch (err) {
      console.warn(err)
    }
  }
}

const TOLD = 'squadron.extension-updates'

export async function checkUpdates() {
  if (getCurrentWindow().label !== 'main') return
  await loadCatalog()
  await autoUpdate()
  const told: string[] = JSON.parse(localStorage.getItem(TOLD) ?? '[]')
  const keyOf = (c: CatalogEntry) => (extensions.list.some((e) => e.id === c.id && !e.linked && e.manifest?.version === c.version) ? `${c.id}@${c.version}#${c.sha256}` : `${c.id}@${c.version}`)
  const fresh = updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes).filter((c) => !told.includes(keyOf(c)))
  if (!fresh.length) return
  localStorage.setItem(TOLD, JSON.stringify([...told, ...fresh.map(keyOf)]))
  for (const c of fresh) await notify('updates', t('extensions.updateTitle'), t('extensions.updateBody', { name: text(c.name, locale()), version: c.version }), { settings: 'discover' })
}

const syncSkills = (list: Extension[]) =>
  invoke<string[]>('extensions_set_skills', { list: skillsOf(list) }).then((errors) => {
    for (const error of errors) console.warn(error)
  })

export async function restartExtension(id: string) {
  await invoke('extensions_wasm_restart', { id })
  await syncWasm(extensions.list)
}

const syncWasm = (list: Extension[]) =>
  invoke<Record<string, string>>('extensions_wasm_sync', {
    list: active(list)
      .filter((m) => m.manifest.wasm)
      .map((m) => ({
        id: m.id,
        dir: m.dir,
        wasm: m.manifest.wasm,
        allowed: grantsOf(m),
        panels: (m.manifest.contributes?.panels ?? []).map((p) => p.id),
        forge: m.manifest.contributes?.forge ?? null,
      })),
  }).then((errors) => {
    extensions.errors = errors
    extensions.unloaded = Object.keys(errors)
  })

export async function allowed(id: string) {
  const extension = extensions.list.find((m) => m.id === id)
  if (!extension?.pending.length) return !!extension
  if (!(await requestApproval(extension))) return false
  await Promise.all([syncSkills(extensions.list), syncWasm(extensions.list)])
  return true
}

export const approve = (extension: Extension) => invoke('extensions_approve', { id: extension.id, commands: extension.commands }).then(loadExtensions)

export const accountForms = $state<Record<string, { form: string; account: string | null; values: Record<string, string> }>>({})
const waitingForms: Record<string, string> = {}

export function answerAccountForm(id: string, form: string, reply: { account: string } | { error: string }) {
  if (waitingForms[id] !== form) return
  delete waitingForms[id]
  delete accountForms[id]
  invoke('extensions_wasm_event', { id, name: 'account.form', agent: null, data: JSON.stringify({ form, ...reply }) }).catch(() => {})
}

function openAccountForm(id: string, form: string, account: string | null, values: Record<string, string>) {
  if (waitingForms[id]) answerAccountForm(id, waitingForms[id], { error: 'Another form of this extension replaced it.' })
  waitingForms[id] = form
  accountForms[id] = { form, account, values }
  ui.settings = `ext:${id}`
}

listen<{ extension: string; call: string; [key: string]: unknown }>('extensions-host', async ({ payload: p }) => {
  note(`${p.extension} ${p.call}`)
  if (p.call === 'error') extensions.errors[p.extension] = String(p.error)
  if (p.call === 'panel-post') for (const post of posts) post({ extension: p.extension, panel: String(p.panel), message: String(p.message) })
  if (p.call === 'settings-post') for (const post of posts) post({ extension: p.extension, panel: SETTINGS_PAGE, message: String(p.message) })
  if ((p.call === 'set-badge' && p.value != null) || (p.call === 'set-vignette' && p.html)) usedBy(p.extension, `${p.extension}.${p.item}`)
  const key = `${p.extension}.${p.item}`
  const shown = () => (extensions.shown[key] ??= {}, extensions.shown[key])
  if (p.call === 'set-badge' && typeof p.project === 'string') patchBadge(shown(), p.project, typeof p.value === 'string' ? p.value : null)
  else if (p.call === 'set-badge' || p.call === 'set-label') patchShown(shown(), p.call === 'set-badge' ? 'badge' : 'label', (p.value as string | null) ?? null)
  if (p.call === 'set-waiting') {
    const count = Number(p.count)
    if (count) use(p.extension, 'overview', ...(p.project ? ['tab' as const] : []))
    if (count && extensionItem('header.pages', key)) use(p.extension, 'pages')
    patchShown(shown(), 'waiting', count ? { count, detail: String(p.detail ?? ''), project: (p.project as string | null) ?? null } : null)
    if (!count && key in waitsHidden) {
      delete waitsHidden[key]
      localStorage.setItem(WAITS_HIDDEN, JSON.stringify(waitsHidden))
    }
  }
  if (p.call === 'set-vignette') patchShown(shown(), 'vignette', p.html ? { html: String(p.html), width: Number(p.width) } : null)
  if ((p.call === 'agents' || p.call === 'project-tabs' || p.call === 'archive-agent') && getCurrentWindow().label === 'main') answerHost(String(p.reply), p.call, String(p.agent))
  if ((p.call === 'set-project-item-hidden' || p.call === 'item-hidden-projects') && getCurrentWindow().label === 'main') answerHidden(String(p.reply), p.call, p.extension, String(p.item), String(p.project), p.hidden === true)
  if ((p.call === 'set-item-projects' || p.call === 'item-projects') && getCurrentWindow().label === 'main') answerProjects(String(p.reply), p.call, p.extension, String(p.item), p.projects)
  if (p.call === 'set-banner' && getCurrentWindow().label === 'main') answerBanner(String(p.reply), p.extension, (p.banner as Parameters<typeof answerBanner>[2]) ?? null)
  if (p.call === 'insert-prompt' && String(p.agent) !== shownAgent()) console.warn(`${p.extension}: insert-prompt only reaches the agent on screen`)
  if (p.call === 'insert-prompt' && find(String(p.agent)) && String(p.agent) === shownAgent()) pointed[String(p.agent)] = [...(pointed[String(p.agent)] ?? []), String(p.text)]
  if (p.call === 'open-in-editor' && getCurrentWindow().label === 'main') openInEditor(p.extension, String(p.agent), String(p.path), (p.line as number | null) ?? undefined)
  if (p.call === 'open-account' && getCurrentWindow().label === 'main') openAccountForm(p.extension, String(p.form), (p.account as string | null) ?? null, (p.values as Record<string, string>) ?? {})
  if (p.call === 'open-link' && getCurrentWindow().label === 'main') invoke('open_link', { url: String(p.url) }).catch(() => {})
  if (p.call === 'authorized' && getCurrentWindow().label === 'main') invoke('extensions_wasm_event', { id: p.extension, name: 'account.authorized', agent: null, data: String(p.data) }).catch(() => {})
  if (p.call === 'open-new-agent' && getCurrentWindow().label === 'main') openDraft(p.extension, String(p.draft), String(p.agent), String(p.fields))
  if (p.call === 'update-new-agent' && drafts.open?.id === p.draft) drafts.open?.updates.push(parseDraft(String(p.fields)))
  if (p.call === 'set-agent-chips' && getCurrentWindow().label === 'main') setChips(p.extension, String(p.agent), String(p.chips))
  if (p.call === 'notify') await notifyFrom(p.extension, String(p.title), String(p.body), typeof p.page === 'string' ? p.page : null, p.data)
})

function usedBy(extension: string, key: string) {
  if (extensionItem('header.pages', key)) use(extension, 'pages')
  if (extensionItem('agent.tools', key)) use(extension, 'tool')
}

async function notifyFrom(id: string, title: string, body: string, page: string | null, data: unknown) {
  use(id, 'desktop')
  if (!shownIn(id, 'desktop')) return
  const extension = extensions.list.find((m) => m.id === id)
  const name = extension?.manifest ? text(extension.manifest.name, locale()) : id
  const logo = extension?.logo && extension.manifest?.logo ? `${extension.dir}/${extension.manifest.logo}` : undefined
  const item = page ? extensionItem('header.pages', `${id}.${page}`) : undefined
  if (page && !item) console.warn(`${id}: notify-page: no header.pages item ${page}`)
  const target: Target = item ? { page: { extension: id, item: item.id, data } } : { settings: `ext:${id}` }
  await notify('extensions', title.startsWith(name) ? title : `${name} · ${title}`, body, target, undefined, logo)
}

export async function openClicked({ extension, item, data }: { extension: string; item: string; data: unknown }) {
  await openPage(`${extension}.${item}`)
  invoke('extensions_wasm_event', { id: extension, name: 'notification.clicked', agent: null, data: JSON.stringify({ page: item, data: data ?? null }) }).catch(() => {})
}

export const ticketPage = (extension: string) => extensionItems('header.pages').find((i) => i.extension === extension && i.tickets === true) ?? null

export const ticketPreview = (extension: string) => panelsOf(extensions.list).find((p) => p.extension === extension && p.tickets === true) ?? null

let preview: Record<string, unknown> | null = null

export function closeTicketPreview() {
  if (preview) unmount(preview)
  preview = null
}

export async function openTicket(extension: string, key: string, url: string, title = '') {
  const panel = ticketPreview(extension)
  if (!panel) return openTicketPage(extension, key, url)
  const { default: TicketPreview } = await import('./TicketPreview.svelte')
  closeTicketPreview()
  preview = mount(TicketPreview, { target: document.body, props: { panel, key, url, title, onclose: closeTicketPreview } })
}

export const ticketShown = (panel: Panel, key: string, url: string) =>
  invoke('extensions_wasm_event', { id: panel.extension, name: 'ticket.preview', agent: null, data: JSON.stringify({ panel: panel.id, key, url }) }).catch(() => {})

export async function openTicketPage(extension: string, key: string, url: string) {
  const page = ticketPage(extension)
  if (!page) return invoke('open_link', { url }).catch(() => {})
  await openPage(page.key)
  invoke('extensions_wasm_event', { id: extension, name: 'ticket.clicked', agent: null, data: JSON.stringify({ page: page.id, key, url }) }).catch(() => {})
}

function openInEditor(extension: string, id: string, path: string, line?: number) {
  const agent = find(id)
  if (!agent || agent.id !== shownAgent()) return console.warn(`${extension}: open-in-editor only opens in the project of the agent on screen`)
  const dir = workdir(agent)
  if (dir === agent.project) return revealFile(agent.project, path, line)
  if (!dir.startsWith(`${agent.project}/`)) return console.warn(`${extension}: open-in-editor: the worktree ${dir} is outside the project`)
  revealFile(agent.project, `${dir.slice(agent.project.length + 1)}/${path}`, line)
}

function setChips(extension: string, id: string, json: string) {
  const agent = find(id)
  const chips = parseChips(extension, json)
  if (typeof chips === 'string') return console.warn(`${extension}: set-agent-chips: ${chips}`)
  if (!agent) return console.warn(`${extension}: set-agent-chips: no open agent has the id ${id}`)
  const next = withChips(agent.chips ?? [], extension, chips)
  if (JSON.stringify(next) === JSON.stringify(agent.chips ?? [])) return
  agent.chips = next
  persist(agent)
}

function openDraft(extension: string, id: string, from: string, fields: string) {
  const agent = find(from)
  if (agent && agent.id !== shownAgent()) console.warn(`${extension}: open-new-agent only opens from the agent on screen`)
  if (agent ? agent.id !== shownAgent() : !!shownAgent()) return
  const project = agent?.project ?? projects.current
  if (!project || !projects.list.some((p) => p.path === project && p.exists)) return
  draftIn(extension, id, project, from, fields)
}

export function draftIn(extension: string, id: string, project: string, from: string, fields: string) {
  if (drafts.open) draftClosed(drafts.open)
  ui.creating = false
  projects.overview = projects.usage = projects.board = projects.pulls = false
  projects.current = project
  drafts.open = { id, extension, project, agent: from, draft: parseDraft(fields), updates: [] }
}

async function answerHost(reply: string, call: string, id: string) {
  const answer = (value: unknown, error: string | null = null) => invoke('extensions_wasm_answer', { reply, value, error })
  if (call === 'agents') return answer(agents.list.map(stateOf))
  if (call === 'project-tabs') return answer(projectTabs())
  const agent = find(id)
  if (!agent) return answer(null, `No open agent has the id ${id}.`)
  if (!archivable(agent)) return answer(null, `${agent.name} stays: it works, waits for the user, is pinned, remote or shown.`)
  try {
    await archive(agent.id)
    answer(null)
  } catch (e) {
    answer(null, errorText(e))
  }
}

async function answerHidden(reply: string, call: string, extension: string, item: string, path: string, hidden: boolean) {
  const answer = (value: unknown, error: string | null = null) => invoke('extensions_wasm_answer', { reply, value, error })
  const key = `${extension}.${item}`
  if (call === 'item-hidden-projects') return answer(projects.list.filter((p) => p.items_hidden?.includes(key)).map((p) => p.path))
  const found = extensionItem('agent.tools', key)
  if (!found) return answer(null, `${item} is not one of the extension’s agent.tools items.`)
  const project = projects.list.find((p) => p.path === path && p.exists && !isDemo(p.path))
  if (!project) return answer(null, `No project has the folder ${path}.`)
  const rest = (project.items_hidden ?? []).filter((k) => k !== key)
  try {
    await editProject(path, { items_hidden: hidden ? [...rest, key] : rest })
  } catch (e) {
    return answer(null, errorText(e))
  }
  answer(null)
}

async function answerProjects(reply: string, call: string, extension: string, item: string, list: unknown) {
  const answer = (value: unknown, error: string | null = null) => invoke('extensions_wasm_answer', { reply, value, error })
  const key = `${extension}.${item}`
  if (extensionItem('agent.tools', key)?.projects !== 'opt-in') return answer(null, `${item} is not one of the extension’s agent.tools items with "projects": "opt-in".`)
  if (call === 'item-projects') return answer(settings.item_projects[key] ?? [])
  const folders = [...new Set(list as string[])]
  try {
    await patchSettings({ item_projects: { ...$state.snapshot(settings.item_projects), [key]: folders } })
  } catch (e) {
    return answer(null, errorText(e))
  }
  answer(null)
}

const seen = new Map<string, string>()

export const currentTheme = () => ownTheme(settings.themes, settings.theme)?.vars ?? themeOf(extensions.list, settings.theme)

const reduced = new MediaQuery('(prefers-reduced-motion: reduce)')

export const currentOverlay = () => (reduced.current ? null : overlayOf(extensions.list, settings.theme))

export const currentBackground = (place: string) => {
  const background = backgroundOf(extensions.list, settings.theme, place)
  return background && 'page' in background && reduced.current ? null : background
}

let themed: string[] = []

$effect.root(() => {
  $effect(() => {
    for (const [project, kind] of Object.entries(layout.panels)) {
      const panel = panelsOf(extensions.list).find((q) => q.key === kind)
      const items = panel ? extensionItems('agent.tools').filter((i) => i.extension === panel.extension && 'panel.open' in i.action && i.action['panel.open'] === panel.id) : []
      if (items.length && items.every((i) => hiddenIn(i.key, project))) setPanel(project, null)
    }
  })
  $effect(() => {
    const theme = currentTheme()
    const style = document.documentElement.style
    for (const name of themed) style.removeProperty(`--${name}`)
    themed = Object.keys(theme)
    for (const [name, value] of Object.entries(theme)) style.setProperty(`--${name}`, value)
  })
  $effect(() => {
    if (getCurrentWindow().label !== 'main') return
    invoke('extensions_set_tools', { list: toolsOf(extensions.list).map(({ name, description, input }) => ({ name, description, input })) })
  })
  $effect(() => {
    if (getCurrentWindow().label !== 'main') return
    invoke('extensions_set_args', { args: argsOf(extensions.list) })
  })
  $effect(() => {
    if (getCurrentWindow().label !== 'main') return
    syncSkills(extensions.list)
  })
  $effect(() => {
    if (getCurrentWindow().label !== 'main') return
    syncWasm(extensions.list)
  })
  $effect(() => {
    if (getCurrentWindow().label !== 'main') return
    for (const agent of agents.list) {
      const before = seen.get(agent.id)
      seen.set(agent.id, agent.status)
      if (before === undefined || before === agent.status) continue
      if (agent.status === 'done' || agent.status === 'waiting')
        invoke('extensions_wasm_event', { id: null, name: `agent.${agent.status}`, agent: told(agent), data: JSON.stringify(agent.status === 'waiting' ? { waiting: agent.action, kind: waitingKind(agent) } : {}) })
    }
  })
})

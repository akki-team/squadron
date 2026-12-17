import { invoke } from '@tauri-apps/api/core'
import { downloadDir, join } from '@tauri-apps/api/path'
import { save } from '@tauri-apps/plugin-dialog'
import { isDemo } from './demoId'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { activityOf, agentChanges, groupOf, projectChanges, projectOf, usageOf, type AgentActivity, type Fed } from './activity'
import { accountOf } from './accounts.svelte'
import { limitsOf } from './limits.svelte'
import { agents, archived, archiveShown, claudeApi, create, shownQuietly, find, show, shownAgent, type Archived } from './agents.svelte'
import { boot, finished } from './boot.svelte'
import { active, frameOf, grantsOf, panelOpening, panelsOf } from './extensions'
import { frames } from './frames'
import { draftIn, extensionItem, extensions, openPage, openPanel, pagePanel, panelHovered, panelSent } from './extensions.svelte'
import { gestures, raiseMain } from './extensionWindows.svelte'
import { layout } from './layout.svelte'
import type { Details, Installed } from './plugins'
import { parseDraft } from './newAgentDraft'
import { defaultsFor, projects } from './projects.svelte'
import { settings } from './settings.svelte'

const ACTIVITY = 'agents:activity'
const PROJECTS = 'projects:read'
const USAGE = 'usage:read'
const STALE = 5 * 60_000

const main = getCurrentWindow().label === 'main'

const grants = () => new Set(active(extensions.list).filter((m) => m.manifest.wasm).flatMap(grantsOf))

const shelf = { list: [] as Archived[], at: 0, loading: null as Promise<Archived[]> | null }

function shelved(fresh = false) {
  if (!fresh && shelf.at && Date.now() - shelf.at < STALE) return Promise.resolve(shelf.list)
  shelf.loading ??= archived()
    .then((list) => Object.assign(shelf, { list, at: Date.now() }).list)
    .catch(() => shelf.list)
    .finally(() => (shelf.loading = null))
  return shelf.loading
}

const live = () => agents.list.filter((a) => !isDemo(a.id)).map((a) => activityOf(a))

async function everyone(fresh = false): Promise<AgentActivity[]> {
  const ids = new Set(agents.list.map((a) => a.id))
  const old = (await shelved(fresh)).filter((a) => !ids.has(a.id)).map((a) => activityOf(a, true))
  return [...live(), ...old]
}

async function projectList() {
  const all = await everyone()
  return projects.list.filter((p) => !isDemo(p.path)).map((p) => projectOf(p, all))
}

const usage = () => usageOf(limitsOf(accountOf(find(shownAgent() ?? '')?.options.account ?? settings.defaults.account).id), claudeApi)

async function usageStats() {
  const [stats, installed] = await Promise.all([invoke<Record<string, unknown>>('usage_stats'), invoke<Installed[]>('plugins_installed')])
  const plugins = await Promise.all(
    installed.map(async (p) => ({ id: p.id, name: p.name, enabled: p.enabled, hooks: p.enabled ? await invoke<Details>('plugin_details', { id: p.id }).then((d) => d.hooks, () => null) : null })),
  )
  return { ...stats, plugins, compact_window: settings.compact_window }
}

const GESTURE = 2000

const SETTLE = 400

function settle() {
  const swallow = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
  }
  const kinds = ['pointerdown', 'mousedown', 'click', 'keydown', 'keypress', 'keyup', 'beforeinput']
  for (const kind of kinds) addEventListener(kind, swallow, true)
  setTimeout(() => {
    for (const kind of kinds) removeEventListener(kind, swallow, true)
  }, SETTLE)
}

function clicked(extension: string) {
  const frame = document.activeElement
  return (
    document.hasFocus() &&
    document.visibilityState === 'visible' &&
    frame instanceof HTMLIFrameElement &&
    !!panelHovered[extension] &&
    frameOf(frame.src, frames.extensions, extension) &&
    Date.now() - (panelSent[extension] ?? 0) < GESTURE
  )
}

function onScreen(extension: string) {
  if (projects.usage) return pagePanel(projects.page)?.extension === extension
  const kind = layout.panels[projects.current]
  return !projects.overview && !projects.board && !projects.pulls && !!shownAgent() && !!kind?.startsWith(`extension:${extension}.`)
}

const fromWindow = (extension: string) =>
  Object.values(gestures).some((g) => g.extension === extension && g.focused && g.hovered && g.visible) && Date.now() - (panelSent[extension] ?? 0) < GESTURE

function gesture(extension: string, call: string) {
  const windowed = fromWindow(extension)
  if (!windowed && (!onScreen(extension) || !clicked(extension))) throw new Error(`${call} works right after the user clicked in one of the extension’s panels, pages or panel windows, while the pointer is still over it.`)
  return windowed
}

async function newAgentIn(extension: string, project: string, draft: string, fields: string) {
  const windowed = gesture(extension, 'open-new-agent-in')
  if (!projects.list.some((p) => p.path === project && p.exists)) throw new Error(`No project has the folder ${project}.`)
  if (windowed) await raiseMain()
  settle()
  draftIn(extension, draft, project, '', fields)
}

function startAgentIn(extension: string, project: string, fields: string) {
  const windowed = gesture(extension, 'start-agent-in')
  if (!windowed && !projects.usage && project !== projects.current) throw new Error(`From a panel beside an agent, start-agent-in only starts an agent in that agent's project, ${projects.current}.`)
  if (isDemo(project) || !projects.list.some((p) => p.path === project && p.exists)) throw new Error(`No project has the folder ${project}.`)
  const draft = parseDraft(fields)
  const text = draft.text?.trim()
  if (!text) throw new Error('The draft needs a "text", the first message of the agent.')
  const id = crypto.randomUUID()
  void create(project, draft.name?.trim() ?? '', defaultsFor(project), [text, draft.context?.trim()].filter(Boolean).join('\n\n'), {
    id,
    quiet: true,
    goal: draft.goal?.trim(),
    link: draft.link ? { ...draft.link, extension } : undefined,
  })
  return id
}

let saving = false

function saveAs(extension: string, id: string, name: string) {
  gesture(extension, 'save-as')
  if (saving) throw new Error('A Save dialog is already open.')
  saving = true
  void (async () => {
    let reply: Record<string, unknown>
    try {
      const path = await save({ defaultPath: await join(await downloadDir(), name) })
      await invoke('extensions_save_as', { id: extension, file: id, path })
      reply = path ? { path } : { cancelled: true }
    } catch (e) {
      invoke('extensions_save_as', { id: extension, file: id, path: null }).catch(() => {})
      reply = { error: e instanceof Error ? e.message : String(e) }
    }
    saving = false
    invoke('extensions_wasm_event', { id: extension, name: 'file.saved', agent: null, data: JSON.stringify({ id, ...reply }) }).catch(() => {})
  })()
  return null
}

async function pageOpen(extension: string, page: string) {
  const windowed = gesture(extension, 'page-open')
  if (!extensionItem('header.pages', `${extension}.${page}`)) throw new Error(`No item ${page} in contributes.items of the header.pages slot.`)
  if (windowed) await raiseMain()
  settle()
  await openPage(`${extension}.${page}`)
}

async function showAgent(extension: string, id: string) {
  const windowed = gesture(extension, 'show-agent')
  const agent = find(id)
  if (agent && windowed) await raiseMain()
  shownQuietly.until = Date.now() + GESTURE
  settle()
  if (agent) return show(agent)
  const old = (await shelved()).find((a) => a.id === id)
  if (!old || !projects.list.some((p) => p.path === old.project && p.exists)) throw new Error(`No agent has the id ${id}.`)
  if (windowed) await raiseMain()
  projects.overview = projects.usage = projects.board = projects.pulls = false
  projects.current = old.project
  Object.assign(archiveShown, { project: old.project, agent: old.id })
  setTimeout(() => {
    if (archiveShown.agent === old.id) archiveShown.agent = ''
  }, GESTURE)
}

const restored = new Promise<void>((resolve) =>
  $effect.root(() => {
    $effect(() => {
      if (boot.agents >= 0) resolve()
    })
  }),
)

const ready = Promise.all([finished, restored])

async function openFromHost(extension: string, id: string) {
  await ready
  const target = panelOpening(panelsOf(extensions.list), extension, id, onScreenAgent()?.project)
  if ('error' in target) throw new Error(target.error)
  await openPanel(target.panel, target.project)
}

const onScreenAgent = () => (projects.overview || projects.usage || projects.board || projects.pulls ? undefined : find(shownAgent() ?? ''))

const CALLS: Record<string, (extension: string, args: Record<string, unknown>) => Promise<unknown> | unknown> = {
  projects: () => projectList(),
  groups: () => projects.groups.map(groupOf),
  'all-agents': () => everyone(),
  usage: () => usage(),
  'usage-stats': () => usageStats(),
  'save-as': (extension, args) => saveAs(extension, String(args.id), String(args.name)),
  'show-agent': (extension, args) => showAgent(extension, String(args.agent)).then(() => null),
  'page-open': (extension, args) => pageOpen(extension, String(args.page)).then(() => null),
  'open-new-agent-in': (extension, args) => newAgentIn(extension, String(args.project), String(args.draft), String(args.fields)).then(() => null),
  'start-agent-in': (extension, args) => startAgentIn(extension, String(args.project), String(args.fields)),
  'panel-open': (extension, args) => openFromHost(extension, String(args.panel)).then(() => null),
}

if (main)
  listen<{ extension: string; call: string; reply?: string; [key: string]: unknown }>('extensions-host', async ({ payload: p }) => {
    const call = CALLS[p.call]
    if (!call || typeof p.reply !== 'string') return
    try {
      await invoke('extensions_wasm_answer', { reply: p.reply, value: (await call(p.extension, p)) ?? null, error: null })
    } catch (e) {
      await invoke('extensions_wasm_answer', { reply: p.reply, value: null, error: e instanceof Error ? e.message : String(e) })
    }
  })

const seen = { agents: new Map<string, string>(), projects: new Map<string, string>(), groups: '', usage: '', started: new Set<string>() }

const feed = (list: Fed[]) => list.length && invoke('extensions_wasm_feed', { list }).catch(() => {})

const fresh = (grant: string) => {
  const first = !seen.started.has(grant)
  seen.started.add(grant)
  return first
}

async function agentEvents(first: boolean) {
  const changes = agentChanges(seen.agents, live(), new Set(shelf.list.map((a) => a.id)), first)
  if (!changes.gone.length && !first) return changes.events
  const old = await shelved(true)
  return [
    ...changes.events,
    ...changes.gone.flatMap((id) => {
      const agent = old.find((a) => a.id === id)
      return agent ? [{ name: 'agent.archived', data: activityOf(agent, true) }] : []
    }),
  ]
}

async function projectEvents(first: boolean) {
  const list = projectChanges(seen.projects, await projectList(), first)
  const groups = JSON.stringify(projects.groups.map(groupOf))
  if (!first && groups !== seen.groups) list.push({ name: 'groups.changed', data: { groups: JSON.parse(groups) } })
  seen.groups = groups
  return list
}

function usageEvents(first: boolean) {
  const now = JSON.stringify(usage())
  const changed = !first && now !== seen.usage
  seen.usage = now
  return changed ? [{ name: 'usage', data: JSON.parse(now) }] : []
}

let ticking = false

async function tick() {
  const wanted = grants()
  if (ticking) return
  ticking = true
  try {
    const list: Fed[] = []
    if (wanted.has(ACTIVITY)) list.push(...(await agentEvents(fresh(ACTIVITY))))
    else seen.started.delete(ACTIVITY)
    if (wanted.has(PROJECTS)) list.push(...(await projectEvents(fresh(PROJECTS))))
    else seen.started.delete(PROJECTS)
    if (wanted.has(USAGE)) list.push(...usageEvents(fresh(USAGE)))
    else seen.started.delete(USAGE)
    await feed(list)
  } finally {
    ticking = false
  }
}

if (main) setInterval(tick, 1000)

export const messageSent = (from: string, to: string) => {
  if (grants().has(ACTIVITY)) feed([{ name: 'agent.message', data: { from, to } }])
}

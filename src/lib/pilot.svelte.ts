import { agentTypes, definition, models } from './catalogs.svelte'
import { isDemo, touchesDemo } from './demoId'
import { families } from './commands'
import { invoke } from '@tauri-apps/api/core'
import { homeDir, join } from '@tauri-apps/api/path'
import { listen } from '@tauri-apps/api/event'
import { askSecret, askStart, askValues, branchOf, create, enableTools, ensureLoaded, find, importSession, knownSessions, ofProject, persist, pin, rename, send, useServer, waitingFor, SSH_KEY, SUDO, type Elsewhere } from './agents.svelte'
import { loadServers } from './ondemand.svelte'
import { missing, OPTIONAL_TOOLS } from './lean'
import { moveCard, type Card, type Column } from './board'
import { loadDossier } from './dossier.svelte'
import { all, arrangeSlot, hidden, labelOf } from './layout-slots.svelte'
import { defaultsFor, editProject, inspect, projects, restyleGroup, set, setCards, type Look, type Project } from './projects.svelte'
import { chain, GROUP_ICONS, readImage } from './grouptabs'
import { groupOf } from './groups'
import { saveSettings, settings } from './settings.svelte'
import { SLOTS, type Slot } from './slots'
import { autoMerges, draftAnswer, inRound, judge, lookUpAll, lookUpLists, openPull, pullOf, REVIEW_PROMPT, reviewPrompt, reviews, sendAnswer, threadRoots, type Pull, type Remark } from './pulls.svelte'
import { movedWorktree, workdir, type Agent, type Options } from './stream'
import { english, t } from './i18n/index.svelte'
import { PANEL_MAX_HTML, panelHeight } from './infopanel'
import { ARTIFACT_MAX, ARTIFACT_KINDS, DOC_LINK, freeId, SLIDES, type ArtifactInfo } from './artifacts'
import { finish, refresh, working, workKey } from './artifacts.svelte'
import { extensionItems } from './extensions.svelte'
import { clip } from './shell'
import { follow } from './sudo.svelte'
import { messageSent } from './extensionFeed.svelte'
import { note as noteSlow } from './slowness'

type Call = { id: string; agent: string; tool: string; args: Record<string, any> }

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const MODES = ['default', 'plan', 'acceptEdits', 'auto']
const COLUMNS: Column[] = ['todo', 'progress', 'review', 'done']

function pick<T extends string>(value: unknown, allowed: string[], fallback: T, what: string): T {
  if (value === null || value === undefined || value === '') return fallback
  if (!allowed.includes(String(value))) throw new Error(`Unknown ${what} “${value}”. Use one of: ${allowed.join(', ')}.`)
  return value as T
}

function projectFor(caller: Agent, wanted: unknown): Project {
  const own = projects.list.find((p) => p.path === caller.project)!
  if (!wanted) return own
  const found = projects.list.find((p) => !isDemo(p.path) && (p.path === wanted || p.name.toLowerCase() === String(wanted).toLowerCase()))
  if (!found) throw new Error(`No project “${wanted}”. Projects: ${projects.list.map((p) => p.name).join(', ')}.`)
  if (found !== own && !settings.pilot_all)
    throw new Error(`You can only act on your own project (${own.name}). The user can allow every project in Settings › Preferences.`)
  return found
}

function text(agent: Agent, last: number) {
  return agent.entries
    .flatMap((e) =>
      e.kind === 'user'
        ? [`User: ${e.text}`]
        : e.kind === 'agent'
          ? e.blocks.flatMap((b) => (b.type === 'text' && b.text.trim() ? [`${agent.name}: ${b.text.trim()}`] : []))
          : [],
    )
    .slice(-last)
}

const waitingOf = (a: Agent) => (a.asks[0] ? waitingFor(a.asks[0], english) : a.attention) || undefined

const goalOf = (a: Agent) =>
  a.goal ? { done_when: a.goal.condition, state: a.goal.state, relaunches: a.goal.relaunches || undefined, last_reason: a.goal.reason || undefined } : undefined

const visible = (caller: Agent) => projects.list.filter((p) => !isDemo(p.path) && (settings.pilot_all || p.path === caller.project))

const tools: Record<string, (caller: Agent, args: Record<string, any>) => unknown> = {
  overview: (caller) =>
    visible(caller).map((p) => ({
      project: p.name,
      path: p.path,
      agents: ofProject(p.path).map((a) => ({
        id: a.id,
        name: a.name,
        agent: a.options.agent,
        status: a.status,
        pinned: !!a.pinned,
        waiting_for_user: waitingOf(a),
        doing: a.status === 'working' ? a.action : undefined,
        cost_usd: Math.round(a.cost * 100) / 100,
        progress: a.progress ? `${a.progress.done}/${a.progress.total}${a.progress.message ? ` · ${a.progress.message}` : ''}` : undefined,
        tasks: a.tasks.length ? `${a.tasks.filter((t) => t.status === 'completed').length}/${a.tasks.length}` : undefined,
        goal: goalOf(a),
      })),
      cards: p.cards.map((c) => ({ id: c.id, title: c.title, prompt: c.prompt || undefined, goal: c.goal || undefined, column: c.column, agent: c.agent ?? undefined, parent: c.parent ?? undefined })),
    })),

  read_agent: async (caller, args) => {
    const agent = find(String(args.agent))
    if (!agent || !visible(caller).some((p) => p.path === agent.project)) throw new Error(`No agent with id ${args.agent} in the projects you can see. Call overview to list them.`)
    await ensureLoaded(agent)
    return { name: agent.name, status: agent.status, waiting_for_user: waitingOf(agent), goal: goalOf(agent), messages: text(agent, Math.min(Number(args.last) || 10, 100)) }
  },

  read_card: async (caller, args) => {
    const project = visible(caller).find((p) => p.cards.some((c) => c.id === args.card))
    const card = project?.cards.find((c) => c.id === args.card)
    if (!project || !card) throw new Error(`No card ${args.card} in the projects you can see. Call overview to list them.`)
    const dossier = await loadDossier(card.id)
    return {
      title: card.title,
      prompt: card.prompt || undefined,
      done_when: card.goal || undefined,
      column: card.column,
      agent: card.agent ?? undefined,
      parent: card.parent ?? undefined,
      subtasks: project.cards.filter((c) => c.parent === card.id).map((c) => ({ id: c.id, title: c.title, column: c.column, agent: c.agent ?? undefined })),
      dossier: dossier && { summary: dossier.summary, state: dossier.state, decisions: dossier.decisions, files: dossier.files, next: dossier.next, written: new Date(dossier.written).toISOString() },
    }
  },

  start_agent: async (caller, args) => {
    const project = projectFor(caller, args.project)
    const card = args.card ? project.cards.find((c) => c.id === args.card) : undefined
    if (args.card && !card) throw new Error(`No card ${args.card} in ${project.name}.`)
    const text = String(args.prompt ?? '').trim() || card?.prompt || card?.title || ''
    if (!text) throw new Error('The prompt is empty.')
    if (!project.exists) throw new Error(`The folder of ${project.name} cannot be found.`)
    const persona = String(args.agent ?? '').trim() || undefined
    const known = agentTypes(project.path)
    if (persona && known.length && !known.some((a) => a.name === persona)) throw new Error(`No agent type ${persona} in ${project.name}. Known: ${known.map((a) => a.name).join(', ')}.`)
    const defined = persona ? await definition(project.path, persona) : null
    const allowed = [...families(models()), ...models().map((m) => m.value)].filter((v) => v !== 'default')
    const own = (value: string | null | undefined, list: string[]) => (value && list.includes(value) ? value : undefined)
    const options: Options = {
      agent: persona,
      model: pick(args.model ?? own(defined?.model ?? known.find((a) => a.name === persona)?.model, allowed), allowed, defaultsFor(project.path).model, 'model'),
      effort: pick(args.effort ?? own(defined?.effort, EFFORTS), EFFORTS, defaultsFor(project.path).effort, 'effort'),
      mode: pick(args.mode, MODES, defaultsFor(project.path).mode, 'mode'),
      account: defaultsFor(project.path).account,
    }
    const name = String(args.name ?? '').trim() || card?.title || ''
    const goal = String(args.done_when ?? '').trim() || card?.goal || ''
    const asked = String(args.worktree ?? '').trim()
    const dir = asked
      ? await invoke<string | null>('project_worktree', { project: project.path, dir: asked }).catch(() => {
          throw new Error(english('agent.worktreeRefused', { path: asked, project: project.path }))
        })
      : null
    const home = projects.list.find((p) => p.path === caller.project)!
    const outcome = await askStart(caller, {
        caller: caller.name,
        from: { name: home.name, color: home.color, path: home.path },
        to: { name: project.name, color: project.color, path: project.path },
        name,
        mode: options.mode,
        persona: options.agent,
        model: options.model,
        effort: options.effort,
        worktree: dir || undefined,
        card: card?.key || undefined,
        prompt: text,
        goal,
      })
    if (outcome !== true) throw new Error(`The user refused to start this agent${outcome ? `, and wrote: ${outcome}` : ''}.`)
    const id = await create(project.path, name, options, text, { from: { by: caller.name, id: caller.id }, goal, dir: dir || undefined })
    if (card) await setCards(project.path, project.cards.map((c) => (c.id === card.id ? { ...c, agent: id, column: 'progress' } : c)))
    const until = goal ? ` It works until this goal is met: ${goal}${options.mode === 'plan' ? ' (once the user approves its plan)' : ''}.` : ''
    return `Started agent ${id} in ${project.name}.${until} Its permission requests and questions go to the user.`
  },

  create_card: async (caller, args) => {
    if (!String(args.title ?? '').trim()) throw new Error('The title is empty.')
    const project = projectFor(caller, args.project)
    const parent = String(args.parent ?? '').trim()
    if (parent && !project.cards.some((c) => c.id === parent)) throw new Error(`No card ${parent} in ${project.name}: the parent must be a card of the same project.`)
    const card: Card = {
      id: crypto.randomUUID(),
      key: '',
      title: String(args.title).trim(),
      prompt: String(args.prompt ?? '').trim(),
      goal: String(args.done_when ?? '').trim(),
      column: 'todo',
      agent: null,
      ...(parent ? { parent } : {}),
    }
    await setCards(project.path, [...project.cards, card])
    return `Card ${card.id} added to the To do column of ${project.name}.`
  },

  add_project: async (_, args) => {
    let path = String(args.path ?? '').trim().replace(/(.)\/+$/, '$1')
    if (!path) throw new Error('The path is empty.')
    if (path === '~' || path.startsWith('~/')) path = await join(await homeDir(), path.slice(2))
    if (!path.startsWith('/')) throw new Error(`${path} is not an absolute path.`)
    const info = await inspect(path)
    if (info.taken_by) return `${path} is already the project ${info.taken_by}.`
    if (!info.exists) throw new Error(`${path} does not exist. Create the folder or clone the repository first, then call add_project again.`)
    const name = String(args.name ?? '').trim() || info.name
    const same = projects.list.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (same) throw new Error(`A project is already named ${same.name} (${same.path}). Pass another name.`)
    const list = await invoke<Project[]>('add_project', { path, name, color: null })
    set(list)
    const reach = settings.pilot_all
      ? `Start agents there with start_agent and project “${name}”.`
      : 'You can only start agents in your own project: the user starts them there, or allows every project in Settings › Preferences.'
    const trust = list.find((p) => p.path === path)?.trusted
      ? ''
      : ' The folder has its own Claude Code settings (hooks, env, MCP servers…): its first agent waits until the user trusts them or starts it restricted, without them.'
    return `Added the project ${name} at ${path}. ${reach}${trust}`
  },

  set_look: async (caller, args) => {
    if (!args.project === !args.group) throw new Error('Give either project or group.')
    const look: Look = {}
    if (args.color != null) {
      const color = String(args.color).trim().toUpperCase()
      if (color && !/^#[0-9A-F]{6}$/.test(color)) throw new Error('color must be a #RRGGBB color.')
      look.color = color
    }
    if (args.icon != null) {
      const icon = String(args.icon).trim()
      if (icon && !GROUP_ICONS[icon]) throw new Error(`Unknown icon “${icon}”. Use one of: ${Object.keys(GROUP_ICONS).join(', ')}.`)
      Object.assign(look, { icon, image: '' })
    }
    let backdrop: string | undefined
    if (args.background != null) {
      const wanted = String(args.background).trim().toLowerCase()
      backdrop = wanted === 'tinted' ? '' : /^#[0-9a-f]{6}$/.test(wanted) ? wanted.toUpperCase() : ['none', 'light', 'dark'].includes(wanted) ? wanted : undefined
      if (backdrop == null) throw new Error('background must be none, tinted, light, dark or a #RRGGBB color.')
    }
    let file = String(args.image ?? '').trim()
    if (file) {
      if (args.icon != null) throw new Error('Give either icon or image.')
      if (file === '~' || file.startsWith('~/')) file = await join(await homeDir(), file.slice(2))
      if (!file.startsWith('/')) throw new Error(`${file} is not an absolute path.`)
      const data = await invoke<string>('attachment_preview', { path: file }).catch((e) => {
        throw new Error(`${file} cannot be read as an image (${e}). Use a PNG, JPEG, GIF or WebP file.`)
      })
      const read = await readImage(data).catch(() => {
        throw new Error(`${file} is not a readable image.`)
      })
      Object.assign(look, { icon: '', image: read.image, color: look.color ?? read.color })
    }
    if (!Object.keys(look).length && backdrop == null) throw new Error('Give color, icon, image or background.')
    const what = [
      look.color != null && (look.color ? `color ${look.color}` : 'no color'),
      look.image ? 'the image as logo' : look.icon ? `the ${look.icon} icon` : look.icon === '' && 'no logo',
      backdrop != null && (backdrop === 'none' ? 'no background behind its logo' : `a ${backdrop || 'tinted'} background behind its logo`),
    ].filter(Boolean).join(' and ')
    if (args.project) {
      const project = projectFor(caller, args.project)
      if (look.color === '') throw new Error('A project always has a color.')
      await editProject(project.path, backdrop == null ? look : { ...look, backdrop })
      return `${project.name} now has ${what}.`
    }
    if (backdrop != null) throw new Error('Only a project has a background behind its logo.')
    const wanted = String(args.group).trim().toLowerCase()
    const group = projects.groups.find((g) => g.id === args.group) ?? projects.groups.find((g) => g.name.toLowerCase() === wanted)
    if (!group) throw new Error(`No group “${args.group}”. Groups: ${projects.groups.map((g) => g.name).join(', ') || 'none'}.`)
    const own = projects.list.find((p) => p.path === caller.project)!
    if (!settings.pilot_all && !chain(projects.groups, groupOf(projects.groups, own)).includes(group))
      throw new Error(`You can only restyle the groups your project (${own.name}) belongs to. The user can allow every project in Settings › Preferences.`)
    await restyleGroup(group.id, look)
    return `The group ${group.name} now has ${what}.`
  },

  move_card: async (caller, args) => {
    const column = pick<Column>(args.column, COLUMNS, 'todo', 'column')
    const project = projects.list.find((p) => p.cards.some((c) => c.id === args.card))
    if (!project) throw new Error(`No card with id ${args.card}. Call overview to list them.`)
    projectFor(caller, project.path)
    await setCards(project.path, moveCard(project.cards, String(args.card), column))
    return `Card moved to ${column}.`
  },

  set_worktree: async (caller, args) => {
    const target = args.agent ? find(String(args.agent)) : caller
    if (!target) throw new Error(`No agent with id ${args.agent}. Call overview to list them.`)
    projectFor(caller, target.project)
    const who = target === caller ? 'you work' : `${target.name} works`
    const path = String(args.path ?? '').trim()
    const dir = await invoke<string | null>('set_workdir', { id: target.id, dir: path || null }).catch(() => {
      throw new Error(english('agent.worktreeRefused', { path, project: target.project }))
    })
    if (!dir) {
      target.worktree = null
      persist(target)
      return `Squadron shows that ${who} in the main checkout again.`
    }
    const branch = await invoke<string | null>('git_branch', { path: dir }).catch(() => null)
    const from = target.worktree?.path
    target.worktree = { path: dir, branch: branch ?? '' }
    movedWorktree(target, from)
    persist(target)
    return `Squadron now shows that ${who} in the worktree ${path}${branch ? ` on ${branch}` : ''}, and starts ${target === caller ? 'you' : 'it'} there next time.`
  },

  set_pinned: (caller, args) => {
    const target = args.agent ? find(String(args.agent)) : caller
    if (!target) throw new Error(`No agent with id ${args.agent}. Call overview to list them.`)
    if (target.project !== caller.project) throw new Error(`${target.name} belongs to another project. You can only pin the agents of your own project.`)
    if (typeof args.pinned !== 'boolean') throw new Error('pinned must be true or false.')
    pin(target.id, args.pinned)
    const who = target === caller ? 'You are' : `${target.name} is`
    return args.pinned ? `${who} pinned at the top of the agent list.` : `${who} no longer pinned.`
  },

  use_mcp: async (caller, args) => {
    const name = String(args.server ?? '')
    const { on_demand } = await loadServers()
    if (!on_demand.some((s) => s.name === name))
      throw new Error(`No on-demand MCP server “${name}”. Servers: ${on_demand.map((s) => s.name).join(', ') || 'none'}.`)
    if (typeof args.on !== 'boolean') throw new Error('on must be true or false.')
    await useServer(caller, name, args.on)
    return args.on
      ? `${name} is starting for you. Load its tools with ToolSearch (query "${name}"); they stay available after a restart until you stop it.`
      : `${name} is stopped for you.`
  },

  enable_tools: async (caller, args) => {
    const asked: string[] = Array.isArray(args.tools) ? args.tools.map(String) : []
    if (!asked.length || asked.some((t) => !OPTIONAL_TOOLS.includes(t))) throw new Error(`Only these tools can be turned on: ${OPTIONAL_TOOLS.join(', ')}.`)
    const names = missing(caller.enabledTools, asked)
    if (!names.length) return `${asked.join(', ')} ${asked.length > 1 ? 'are' : 'is'} already on for you: load it with ToolSearch if you do not see it.`
    await enableTools(caller, names, true)
    return `${names.join(', ')} ${names.length > 1 ? 'arrive' : 'arrives'} once your turn ends. End your turn now: Squadron restarts your session with ${names.length > 1 ? 'them' : 'it'} and sends you a message to go on.`
  },

  wait_pull: async (caller, args) => {
    const number = Number(args.number)
    if (!Number.isInteger(number) || number < 1) throw new Error('number must be the number of a pull request.')
    if (args.until !== 'checks' && args.until !== 'merged') throw new Error('until must be checks or merged.')
    const pull = await invoke<Pull>('numbered_pull', { dir: workdir(caller), number })
    caller.pullWait = { number, until: args.until, since: Date.now(), url: pull.url, auto: autoMerges(pull), pending: pull.checks !== 'passing' && pull.checks !== 'failing', failing: pull.checks === 'failing' }
    persist(caller)
    return `Squadron follows PR #${number} for you and sends you one message once ${args.until === 'checks' ? 'its checks have finished' : `it is merged or closed, or once a check fails${pull.checks === 'failing' ? ' again: one is failing right now, fix it first if it blocks the merge' : ''}`}. End your turn now, without polling it yourself.`
  },

  set_title: (caller, args) => {
    const target = args.agent ? find(String(args.agent)) : caller
    if (!target) throw new Error(`No agent with id ${args.agent}. Call overview to list them.`)
    if (target.project !== caller.project) throw new Error(`${target.name} belongs to another project. You can only rename the agents of your own project.`)
    const title = String(args.title ?? '').trim()
    if (!title) throw new Error('The title is empty.')
    rename(target.id, title)
    return target === caller ? `You are now named ${title}.` : `The agent is now named ${title}.`
  },

  set_progress: (caller, args) => {
    const artifact = String(args.artifact ?? '').trim()
    if (artifact) {
      const key = workKey(caller.id, artifact)
      const work = working[key]
      if (!work) throw new Error(`No share of the artifact ${artifact} is under way.`)
      const total = Number(args.total)
      const done = Number(args.done ?? 0)
      if (!Number.isFinite(total) || total <= 0) throw new Error('total must be a number above 0.')
      if (!Number.isFinite(done) || done < 0 || done > total) throw new Error(`done must be between 0 and ${total}.`)
      working[key] = { ...work, progress: { done, total, message: String(args.message ?? '').trim() } }
      return `The Artifacts panel shows ${done}/${total} for ${artifact}.`
    }
    if (args.total === null || args.total === undefined) {
      caller.progress = null
      persist(caller)
      return 'Progress bar removed from your card.'
    }
    const total = Number(args.total)
    const done = Number(args.done ?? 0)
    if (!Number.isFinite(total) || total <= 0) throw new Error('total must be a number above 0.')
    if (!Number.isFinite(done) || done < 0 || done > total) throw new Error(`done must be between 0 and ${total}.`)
    const place = pick<'above' | 'below'>(args.place, ['above', 'below'], 'above', 'place')
    caller.progress = { done, total, message: String(args.message ?? '').trim(), place }
    persist(caller)
    return `Your card shows ${done}/${total}. Call set_progress again as the work moves on, or without total to remove it.`
  },

  message_agent: async (caller, args) => {
    const target = find(String(args.agent ?? ''))
    if (!target) throw new Error(`No agent with id ${args.agent}. Call overview to list them.`)
    if (target === caller) throw new Error('That agent is you.')
    projectFor(caller, target.project)
    const message = String(args.message ?? '').trim()
    if (!message) throw new Error('The message is empty.')
    if (target.asks.length) throw new Error(`${target.name} waits for the user to answer a question or a permission request. Only the user can answer it: tell them.`)
    await send(target.id, message, [], [], caller.name)
    messageSent(caller.id, target.id)
    return `Sent to ${target.name}. ${target.status === 'working' ? 'It reads it once its current action ends.' : 'It starts on it now.'} Read its answer later with read_agent.`
  },

  import_session: async (caller, args) => {
    const project = projectFor(caller, args.project)
    const [found, known] = await Promise.all([invoke<Elsewhere[]>('project_sessions', { project: project.path }), knownSessions()])
    const wanted = String(args.session ?? '').trim()
    if (!wanted)
      return found
        .filter((f) => !known.has(f.id))
        .slice(0, 50)
        .map((f) => ({ session: f.id, title: f.title, updated: new Date(f.updated).toISOString(), from: f.app ? 'Claude app' : 'Claude Code', archived: f.archived || undefined }))
    const pick = found.find((f) => f.id === wanted)
    if (!pick) throw new Error(`No conversation ${wanted} in ${project.name}. Call import_session without session to list them.`)
    if (known.has(pick.id)) throw new Error(`“${pick.title}” is already in Squadron.`)
    const agent = await importSession(project.path, pick)
    return `Imported “${agent.name}” in ${project.name} as agent ${agent.id}. It continues the conversation, in a fork, from its next message.`
  },

  add_review_comment: async (caller, args) => {
    if (!caller.review) throw new Error('You were not asked to review a pull request.')
    const path = String(args.path ?? '').trim().replace(/^\/+/, '')
    const line = path ? Number(args.line) : 0
    const body = String(args.body ?? '').trim()
    if (!body) throw new Error('The comment is empty.')
    if (path && (!Number.isInteger(line) || line < 1)) throw new Error('A comment on a file needs the line it is about. Leave path and line out to comment on the whole pull request.')
    if (path && caller.review.base) {
      const files = await invoke<string[]>('changed_files', { dir: workdir(caller), base: caller.review.base }).catch(() => null)
      if (files && !files.includes(path))
        throw new Error(
          `${path} is not changed by the pull request. Put the comment on the changed line it relates to best, in one of these files: ${files.join(', ')}. Or leave path and line out to comment on the whole pull request.`,
        )
    }
    const removed = !!path && args.removed === true
    if (path && caller.review.base) {
      const shown = await invoke<{ new: [number, number][]; old: [number, number][] }>('review_lines', { dir: workdir(caller), base: caller.review.base, path }).catch(() => null)
      const ranges = shown && (removed ? shown.old : shown.new)
      if (ranges && !ranges.some(([from, to]) => line >= from && line <= to))
        throw new Error(
          `Line ${line} of ${path} is not in the diff of the pull request, so the comment could not be posted there. The diff shows ${removed ? 'these lines of the old version' : 'these lines'}: ${ranges.map(([from, to]) => (from === to ? from : `${from}-${to}`)).join(', ')}. Put the comment on the closest of them, or leave path and line out to comment on the whole pull request.`,
        )
    }
    const text = !path || removed ? null : await invoke<string | null>('read_project_file', { project: workdir(caller), path }).catch(() => null)
    const key = `${caller.review.project}#${caller.review.number}`
    const round = inRound(key, caller.review.head ?? '', caller.id)
    const before = reviews[key] ?? []
    const kept = before.filter((c) => !path || c.round !== round.round || c.path !== path || c.line !== line || c.removed !== removed)
    reviews[key] = [...kept, { path, line, removed, code: text?.split('\n')[line - 1] ?? '', note: body, pull: caller.review.number, ...round }]
    const count = `${reviews[key].length} comment${reviews[key].length > 1 ? 's' : ''}`
    return `${kept.length < before.length ? 'Replaced the comment already on that line in' : 'Added to'} the user's draft review of pull request #${caller.review.number} (${count} so far). The user sees it in Squadron: Pull requests, then Review on #${caller.review.number}; your header chip leads there too.`
  },

  judge_review_thread: async (caller, args) => {
    if (!caller.review) throw new Error('You were not asked to review a pull request.')
    const thread = String(args.thread ?? '').trim()
    const state = String(args.state ?? '')
    const note = String(args.note ?? '').trim()
    if (state !== 'fixed' && state !== 'answered' && state !== 'open') throw new Error('state is fixed, answered or open.')
    if (!note) throw new Error('Add a note: what you checked and what you found.')
    const { project, number } = caller.review
    const remarks = await invoke<Remark[]>('pull_remarks', { dir: project, number })
    if (!threadRoots(remarks).some((r) => r.id === thread))
      throw new Error(`Pull request #${number} has no thread ${thread}. Use the ids read_pull_comments gives.`)
    const key = `${project}#${number}`
    const { round } = inRound(key, caller.review.head ?? '', caller.id)
    const commit = state === 'fixed' ? String(args.commit ?? '').trim() || undefined : undefined
    judge(key, { thread, state, commit, note, round, by: caller.id, at: Date.now() })
    return `Noted on thread ${thread}: ${state}${commit ? ` in ${commit}` : ''}. The user reads your note next to the thread and decides whether to resolve it when they finish the round.`
  },

  reply_pull_thread: async (caller, args) => {
    const project = projectFor(caller, args.project)
    const number = Number(args.number) || (project.path === caller.project ? pullOf(caller)?.number : undefined)
    if (!number) throw new Error('No pull request found for your branch. Pass its number.')
    const thread = String(args.thread ?? '').trim()
    const body = String(args.body ?? '').trim()
    if (!body) throw new Error('The reply is empty.')
    const remarks = await invoke<Remark[]>('pull_remarks', { dir: project.path, number })
    const root = threadRoots(remarks).find((r) => r.id === thread)
    if (!root) throw new Error(`Pull request #${number} has no thread ${thread}. Use the ids read_pull_comments gives.`)
    const answer = { thread, kind: root.kind, body, resolve: args.resolve === true }
    if (args.post !== true) {
      const count = draftAnswer(`${project.path}#${number}`, { ...answer, by: caller.id, at: Date.now() })
      return `Added your reply to ${root.author}'s thread to the replies waiting for the user on pull request #${number} (${count} so far)${answer.resolve ? ', with the thread to resolve' : ''}. Nothing is posted until the user reads it in Threads and posts it. Call it again on the same thread to replace it.`
    }
    const unresolved = await sendAnswer(project.path, number, answer)
    if (unresolved) return `Replied to ${root.author}'s thread on pull request #${number}, but could not resolve it: ${unresolved}`
    return `Replied to ${root.author}'s thread on pull request #${number}${answer.resolve ? ' and resolved it' : ''}.`
  },

  update_pull: async (caller, args) => {
    const project = projectFor(caller, args.project)
    const number = Number(args.number) || (project.path === caller.project ? pullOf(caller)?.number : undefined)
    if (!number) throw new Error('No pull request found for your branch. Pass its number.')
    const title = typeof args.title === 'string' && args.title.trim() ? args.title : undefined
    const description = typeof args.description === 'string' && args.description.trim() ? args.description : undefined
    await invoke('update_pull', { dir: project.path, number, title, description })
    lookUpLists(project.path, true).then(() => lookUpAll())
    const changed = [title && 'title', description && 'description'].filter(Boolean).join(' and ')
    return `Changed the ${changed} of pull request #${number}.`
  },

  create_pull: async (caller, args) => {
    const [source, target, title] = [args.source, args.target, args.title].map((v) => String(v ?? '').trim())
    if (!source || !target) throw new Error('Give the source branch and the target branch.')
    if (!title) throw new Error('The title is empty.')
    const pull = await openPull(caller, { branch: source, base: target, title, description: String(args.description ?? ''), draft: args.draft === true })
    return `Opened pull request #${pull.number} from ${source} into ${target}: ${pull.url}`
  },

  read_pull_comments: async (caller, args) => {
    const project = projectFor(caller, args.project)
    const own = project.path === caller.project
    const number = Number(args.number) || (own ? (caller.review?.number ?? pullOf(caller)?.number) : undefined)
    if (!number) throw new Error('No pull request found for your branch. Pass its number.')
    const remarks = await invoke<Remark[]>('pull_remarks', { dir: project.path, number })
    const byId = new Map(remarks.map((r) => [r.id, r]))
    const rootOf = (r: Remark): Remark => {
      const seen = new Set<string>()
      while (r.reply_to && byId.has(r.reply_to) && !seen.has(r.id)) {
        seen.add(r.id)
        r = byId.get(r.reply_to)!
      }
      return r
    }
    const threads = new Map<string, { id: string; author: string; at: string; path?: string; line?: number; removed?: true; outdated?: true; resolved?: boolean; commit?: string; body: string; replies: { id: string; author: string; at: string; body: string }[] }>()
    for (const r of remarks.filter((r) => rootOf(r) === r))
      threads.set(r.id, {
        id: r.id,
        author: r.author,
        at: r.at,
        path: r.path ?? undefined,
        line: r.line ?? undefined,
        removed: r.removed || undefined,
        outdated: (!!r.path && r.line === null) || undefined,
        resolved: r.resolved ?? undefined,
        commit: r.commit ?? undefined,
        body: r.body,
        replies: [],
      })
    for (const r of remarks) {
      const root = rootOf(r)
      if (root !== r) threads.get(root.id)?.replies.push({ id: r.id, author: r.author, at: r.at, body: r.body })
    }
    return { pull: number, threads: [...threads.values()] }
  },

  get_review_prompt: (caller, args) => {
    const project = projectFor(caller, args.project)
    return {
      global: settings.review_prompt || REVIEW_PROMPT,
      global_is_default: !settings.review_prompt || undefined,
      project: project.review_prompt || undefined,
      used_for_this_project: reviewPrompt(project.path),
    }
  },

  set_review_prompt: async (caller, args) => {
    const scope = pick<'global' | 'project'>(args.scope, ['global', 'project'], 'project', 'scope')
    const prompt = String(args.prompt ?? '').trim()
    if (scope === 'global') {
      await saveSettings({ ...$state.snapshot(settings), review_prompt: prompt === REVIEW_PROMPT ? '' : prompt })
      return prompt ? 'The global review prompt is set. Projects with their own prompt keep it.' : 'The global review prompt is back to Squadron’s default.'
    }
    const project = projectFor(caller, args.project)
    await editProject(project.path, { review_prompt: prompt })
    return prompt ? `${project.name} now has its own review prompt.` : `${project.name} follows the global review prompt again.`
  },

  set_info_panel: (caller, args) => {
    const html = String(args.html ?? '').trim()
    if (!html) {
      caller.infoPanel = undefined
      persist(caller)
      return 'Your panel is removed.'
    }
    if (html.length > PANEL_MAX_HTML) throw new Error(`The html is ${html.length} characters long; keep it under ${PANEL_MAX_HTML}.`)
    const height = panelHeight(args.height)
    const hidden = caller.infoPanel?.hidden
    caller.infoPanel = { html, height, hidden }
    persist(caller)
    return `Your panel shows under the header of your conversation, ${height}px high.${hidden ? ' The user has hidden it: they see it when they show it again.' : ''}`
  },

  publish_artifact: async (caller, args) => {
    const id = String(args.id ?? '').trim()
    const content = String(args.content ?? '')
    const link = String(args.link ?? '').trim()
    const destination = String(args.destination ?? '').trim()
    const list = await invoke<ArtifactInfo[]>('list_artifacts', { agent: caller.id })
    const found = id ? list.find((a) => a.id === id) : undefined
    if (id && !found) throw new Error(`You have no artifact ${id}. Your artifacts: ${list.map((a) => `${a.id} “${a.title}”`).join(', ') || 'none'}.`)
    if (destination) {
      const shares = extensionItems('artifact.actions').filter((i) => 'artifact.share' in i.action)
      if (destination !== SLIDES && !shares.some((i) => i.key === destination))
        throw new Error(`No Share menu destination ${destination}. Destinations: ${[SLIDES, ...shares.map((i) => i.key)].join(', ')}.`)
      if (!found) throw new Error('Give the id of the artifact the link is for.')
      if (link && !(destination === SLIDES ? DOC_LINK : /^https:\/\/\S+$/).test(link)) throw new Error(`${link} is not the link of a claude.ai ${destination === SLIDES ? 'presentation' : 'page or doc'}.`)
      if (content.trim()) throw new Error('Leave the content empty: a destination only takes the link.')
      await invoke('set_artifact_share', { agent: caller.id, id, destination, link: link || null })
      finish(workKey(caller.id, id))
      await refresh(caller.id)
      return link ? `Artifact ${id} is shared on ${destination} at ${link}: the user opens it and copies the link from the Share menu.` : `Artifact ${id} is no longer shared on ${destination}.`
    }
    if (link && !DOC_LINK.test(link)) throw new Error(`${link} is not a claude.ai link.`)
    if (!content.trim()) {
      if (!found) throw new Error('The content is empty.')
      if (link) {
        await invoke('set_artifact_link', { agent: caller.id, id, link })
        finish(workKey(caller.id, id))
        await refresh(caller.id)
        return `Artifact ${id} now links to ${link}: the user opens and shares it from the Artifacts panel.`
      }
      await invoke('delete_artifact', { agent: caller.id, id })
      await refresh(caller.id)
      return `Artifact ${id} deleted.`
    }
    if (content.length > ARTIFACT_MAX) throw new Error(`The content is ${content.length} characters long; keep it under ${ARTIFACT_MAX}.`)
    const kind = pick(args.kind, ARTIFACT_KINDS, found?.kind ?? 'markdown', 'kind')
    const title = String(args.title ?? '').trim() || found?.title || ''
    if (!title) throw new Error('The title is empty.')
    const named = kind === 'markdown' && !/^# /m.test(content) ? `# ${title}\n\n${content}` : content
    const folder = found?.id ?? freeId(title, list.map((a) => a.id))
    const path = await invoke<string>('write_artifact', { agent: caller.id, id: folder, kind, content: named })
    if (link) await invoke('set_artifact_link', { agent: caller.id, id: folder, link })
    await refresh(caller.id)
    return `Artifact ${folder} “${title}” ${found ? 'updated' : 'published'} at ${path}. The user sees it in the Artifacts panel of your conversation. Edit that file, or add files beside it, to change it: the panel reloads on each save.`
  },

  ask_values: async (caller, args) => {
    const path = String(args.path ?? '').trim()
    if (!path) throw new Error('The path is empty.')
    const fields = ((args.fields ?? []) as { key?: unknown; hint?: unknown; secret?: unknown; line?: unknown }[]).map((f) => ({
      key: String(f.key ?? '').trim(),
      hint: String(f.hint ?? '').trim() || undefined,
      secret: f.secret === true,
      line: String(f.line ?? '').trim() ? String(f.line) : '',
    }))
    if (!fields.length || fields.some((f) => !f.key)) throw new Error('Give each field a key.')
    const mark = (key: string) => `{{squadron:${key}}}`
    const bad = fields.find((f) => f.line && !f.line.includes(mark(f.key)))
    if (bad) throw new Error(`The line of ${bad.key} must hold ${mark(bad.key)} where the value goes.`)
    const root = workdir(caller)
    const read = () => invoke<string | null>('read_project_file', { project: root, path }).then((text) => text ?? '')
    await read()
    const values = await askValues(caller, path, fields)
    if (typeof values === 'string') return `The user closed the card without filling ${path}${values ? `, and wrote: ${values}` : ''}. The file is unchanged.`
    let text = await read()
    for (const f of fields.filter((f) => f.key in values)) {
      if (!text.includes(mark(f.key))) text += `${text && !text.endsWith('\n') ? '\n' : ''}${f.line || `${f.key}=${mark(f.key)}`}\n`
      text = text.split(mark(f.key)).join(values[f.key])
    }
    await invoke('write_project_file', { project: root, path, text })
    const left = fields.filter((f) => !(f.key in values)).map((f) => f.key)
    return `Filled ${Object.keys(values).join(', ')} in ${path}.${left.length ? ` The user left ${left.join(', ')} empty.` : ''} Squadron wrote them straight into the file without returning them to you, so don't read them back from it, print them or copy them elsewhere.`
  },


  run_sudo: async (caller, args) => {
    const command = String(args.command ?? '').trim().replace(/^sudo\s+/, '')
    if (!command) throw new Error('The command is empty.')
    const outcome = await askSecret(caller, SUDO, { command, reason: String(args.reason ?? '').trim(), dir: workdir(caller) })
    if (typeof outcome === 'string') return `The user refused to run it as root${outcome ? `, and wrote: ${outcome}` : ''}.`
    if (outcome === true) throw new Error('sudo did not start.')
    const entry = await follow(caller, outcome, command)
    const status = entry.state === 'stopped' ? 'The user stopped the command.' : `Exit code ${entry.code ?? 'unknown'}.`
    return `${status}\n${clip(entry.output) || '(no output)'}`
  },

  add_ssh_key: async (caller, args) => {
    const path = String(args.path ?? '').trim()
    if (!path) throw new Error('The path is empty.')
    if ((await invoke<string>('ssh_key_state', { path })) === 'plain') return `${path} has no passphrase: ssh reads it as it is, there is nothing to load.`
    const outcome = await askSecret(caller, SSH_KEY, { path })
    if (typeof outcome === 'string') return `The user refused to load ${path}${outcome ? `, and wrote: ${outcome}` : ''}.`
    return `${path} is loaded into the SSH agent until the user logs out. Run your command again.`
  },

  get_layout: () =>
    (Object.keys(SLOTS) as Slot[]).map((slot) => ({
      slot,
      title: english(SLOTS[slot].title),
      where: english(SLOTS[slot].hint),
      items: all(slot).map((id) => ({ id, label: labelOf(slot, id, english), hidden: hidden(slot, id) || undefined })),
      cannot_hide: SLOTS[slot].locked,
    })),

  set_layout: (_, args) => {
    if (!(args.slot in SLOTS)) throw new Error(`Unknown slot “${args.slot}”. Slots: ${Object.keys(SLOTS).join(', ')}.`)
    arrangeSlot(args.slot as Slot, args.order, args.hidden)
    return `Layout of ${args.slot} updated: ${all(args.slot as Slot).join(', ')}.`
  },
}

listen<Call>('pilot-request', async ({ payload: call }) => {
  noteSlow(`pilot ${call.tool}`)
  let result: unknown
  try {
    const caller = find(call.agent)
    if (!caller) throw new Error('Only agents started by Squadron can drive it.')
    if (!tools[call.tool]) throw new Error(`Unknown tool ${call.tool}.`)
    if (touchesDemo(call.args)) throw new Error('No such agent or project.')
    result = await tools[call.tool](caller, call.args ?? {})
  } catch (e) {
    result = `Error: ${e instanceof Error ? e.message : e}`
  }
  await invoke('pilot_reply', { id: call.id, result: typeof result === 'string' ? result : JSON.stringify(result, null, 2) })
})

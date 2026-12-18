<script lang="ts">
  import { untrack } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { emitTo, listen } from '@tauri-apps/api/event'
  import { getCurrentWebview } from '@tauri-apps/api/webview'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
  import AddProject from './lib/AddProject.svelte'
  import EmptyProjects from './lib/EmptyProjects.svelte'
  import Header from './lib/Header.svelte'
import ExtensionBanners from './lib/ExtensionBanners.svelte'
  import ProjectView from './lib/ProjectView.svelte'
  import Settings from './lib/SettingsDialog.svelte'
  import Spotlight from './lib/Spotlight.svelte'
  import Confirm from './lib/Confirm.svelte'
  import Viewer from './lib/Viewer.svelte'
  import AskpassDialog from './lib/AskpassDialog.svelte'
  import TaskDialog from './lib/TaskDialog.svelte'
  import { writeDossier } from './lib/dossier.svelte'
  import { loadAccounts } from './lib/accounts.svelte'
  import { loadSettings, settings, shortcut } from './lib/settings.svelte'
  import { agents, archive, archiveIdle, closeAll, find, followWaits, onDisk, rescan, restore, selected, shelveHidden, show, sleepIdle, startCard, waitingDetail } from './lib/agents.svelte'
  import { run, ui } from './lib/actions.svelte'
  import { appMenu, showWindow, tray } from './lib/tray'
  import Customize from './lib/Customize.svelte'
  import { loadLayout } from './lib/layout-slots.svelte'
  import { checkUpdates, currentOverlay, currentTheme, itemForKeys, loadExtensions, runItem } from './lib/extensions.svelte'
  import { combo, MAC } from './lib/shortcuts'
  import ExtensionOverlay from './lib/ExtensionOverlay.svelte'
import './lib/extensionFeed.svelte'
import './lib/extensionWindows.svelte'
  import { sweep } from './lib/cleanup.svelte'
  import { layout, setPanel } from './lib/layout.svelte'
  import { trackHistory } from './lib/history.svelte'
  import './lib/pilot.svelte'
  import Board from './lib/Board.svelte'
  import { boardStatus, follow, mirror, type Actions } from './lib/board'
  import Overview from './lib/Overview.svelte'
  import GlobalPage from './lib/ExtensionGlobalPage.svelte'
  import ProjectsPanel from './lib/ProjectsPanel.svelte'
  import WhatsNew from './lib/WhatsNew.svelte'
  import StatusBar from './lib/StatusBar.svelte'
  import { activity } from './lib/stream'
  import { lookForUpdate, showChangelogOnce } from './lib/update.svelte'
  import { checkModel } from './lib/dictation.svelte'
  import { followPullWaits, lookUpAll, lookUpLists } from './lib/pulls.svelte'
  import { watchRuns } from './lib/pipelines.svelte'
  import { watchNotifications } from './lib/notify.svelte'
  import { watchDockBadge } from './lib/dockBadge.svelte'
  import { followKey, syncFollows } from './lib/plugins.svelte'
  import PullsView from './lib/PullsView.svelte'
  import SidePanel from './lib/SidePanel.svelte'
  import { t } from './lib/i18n/index.svelte'
  import { ask } from './lib/asking.svelte'
  import PanelButtons from './lib/PanelButtons.svelte'
  import TourOverlay from './lib/TourOverlay.svelte'
  import Welcome from './lib/Welcome.svelte'
  import { tour } from './lib/tour.svelte'
  import { boot, done, finished } from './lib/boot.svelte'
  import { current, inspect, load, popOut, projects, setCards } from './lib/projects.svelte'
  import { isDemo } from './lib/demoId'

  const project = $derived(current())
  const elsewhere = $derived((projects.usage && !!projects.page) || projects.overview || projects.list.length === 0)
  const KEEP = 3
  let recent: string[] = []
  let slots: string[] = []
  const kept = $derived.by(() => {
    if (project) recent = [project.path, ...recent.filter((path) => path !== project.path)].slice(0, KEEP)
    // Moving a kept view in the DOM resets its conversation's scroll to the top: only append and remove.
    slots = [...slots.filter((path) => recent.includes(path)), ...recent.filter((path) => !slots.includes(path))]
    return slots.flatMap((path) => projects.list.find((p) => p.path === path) ?? [])
  })
  let task = $state<string | null>(null)

  const mirrored = $derived(
    agents.list.map((a) => mirror(a, a.status === 'waiting' ? waitingDetail(a) : a.status === 'working' ? activity(a) : a.attention, onDisk.has(a.id))),
  )

  const actions: Actions = {
    cards: setCards,
    start: startCard,
    show(id) {
      const agent = find(id)
      if (!agent) return
      show(agent)
      showWindow()
    },
    diff(id) {
      const agent = find(id)
      if (!agent) return
      show(agent)
      setPanel(agent.project, 'diff')
      showWindow()
    },
    archive: (ids) => Promise.all(ids.filter(find).map((id) => archive(id))),
  }

  const boardState = () => ({ projects: $state.snapshot(projects.list).filter((p) => !isDemo(p.path)), current: projects.current, agents: mirrored.filter((a) => !isDemo(a.id)) })

  let boardOpen = $state(false)
  $effect(() => {
    if (boardOpen) emitTo('board', 'board-state', boardState())
  })

  const followed = $derived(boot.settings && boot.projects ? followKey() : '')
  $effect(() => {
    if (followed) untrack(syncFollows)
  })

  $effect(() => {
    if (!projects.page) projects.usage = false
  })

  $effect(() => {
    document.documentElement.style.setProperty('--conversation-width', settings.conversation_width ? `${settings.conversation_width}px` : '100%')
  })

  $effect(() => {
    for (const p of projects.list) {
      const cards = p.cards.map((c) => {
        const agent = c.agent ? find(c.agent) : undefined
        return follow(c, agent && { status: boardStatus(agent) })
      })
      if (!cards.some((c, i) => c !== p.cards[i])) continue
      const reviewed = cards.filter((c, i) => c.column === 'review' && p.cards[i].column !== 'review' && c.agent)
      setCards(p.path, $state.snapshot(cards))
      untrack(() => reviewed.forEach((c) => writeDossier(p.path, c)))
    }
  })

  listen('board-ready', async () => {
    const board = await WebviewWindow.getByLabel('board')
    if (!board) return
    if (!boardOpen) board.once('tauri://destroyed', () => (boardOpen = false))
    boardOpen = true
    emitTo('board', 'board-state', boardState())
  })
  listen<{ name: keyof Actions; args: unknown[] }>('board-do', ({ payload }) =>
    (actions[payload.name] as (...args: unknown[]) => void)(...payload.args),
  )

  const toSplash = () => emitTo('splash', 'boot', { boot: $state.snapshot(boot), theme: currentTheme(), language: settings.language }).catch(() => {})
  $effect(() => void toSplash())
  listen('splash-ready', toSplash)
  listen('splash-done', done)
  invoke<boolean>('splash_open').then((open) => open || done(), done)
  setTimeout(() => (invoke('close_splash').catch(() => {}), done()), 30_000)
  Promise.all([loadSettings(), loadAccounts()]).finally(() => (boot.settings = true))
  loadLayout()
  loadExtensions().then(checkUpdates)
  setInterval(checkUpdates, 6 * 3600_000)
  setTimeout(sweep, 60_000)
  setInterval(sweep, 6 * 3600_000)
  load()
    .then(() => ((boot.projects = true), restore()))
    .then(() => {
      boot.agents = agents.list.length
      trackHistory()
      archiveIdle()
      setInterval(() => (rescan(), archiveIdle(), sleepIdle(), shelveHidden()), 15_000)
      finished.then(showChangelogOnce)
      finished.then(() => {
        if (!settings.tour_offered && projects.list.length === 0) tour.welcome = true
      })
      lookForUpdate()
      setInterval(lookForUpdate, 10 * 60_000)
      checkModel()
      setInterval(checkModel, 24 * 3600_000)
      const lookUpPulls = () => Promise.allSettled(projects.list.map((p) => lookUpLists(p.path))).then(() => lookUpAll())
      lookUpPulls().then(() => (boot.pulls = true))
      setInterval(lookUpPulls, 3 * 60_000)
      setInterval(() => (followPullWaits(), followWaits()), 20_000)
      watchRuns()
      watchNotifications()
      watchDockBadge()
    })

  $effect(() => {
    const appWindow = getCurrentWindow()
    let asking = false
    const unlisten = appWindow.onCloseRequested(async (event) => {
      event.preventDefault()
      const quitting = ui.quitting
      ui.quitting = false
      if (settings.background && !quitting) return appWindow.hide()
      if (asking) return
      const busy = agents.list.filter((a) => a.status === 'working')
      asking = busy.length > 0
      if (busy.length) await showWindow().catch(() => {})
      if (
        busy.length &&
        !(await ask(t('shell.quitAsk', { count: busy.length }), {
          title: t('shell.quitTitle'),
          kind: 'warning',
          okLabel: t('shell.quit'),
        }).finally(() => (asking = false)))
      )
        return
      await closeAll().catch(() => {})
      await appWindow.destroy()
    })
    return () => {
      unlisten.then((stop) => stop())
    }
  })

  $effect(() => {
    if (MAC) appMenu(t('shell.quitSquadron'), () => run('quit', {})).catch(() => {})
  })

  $effect(() => {
    if (!settings.background) return
    const closing = tray({ show: t('shell.showWindow'), quit: t('shell.quit') }, () => run('quit', {}))
    return () => {
      closing.then((close) => close())
    }
  })

  $effect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type !== 'drop' || !event.payload.paths.length || ui.drops) return
      const [path] = event.payload.paths
      inspect(path).then((info) => info.exists && ui.adding === null && (ui.adding = path))
    })
    return () => {
      unlisten.then((stop) => stop())
    }
  })

  const SCOPED = ['newAgent', 'interrupt', 'editor', 'terminal', 'diff', 'sidebar', 'find']

  function shortcuts(event: KeyboardEvent) {
    if (ui.customizing && event.key === 'Escape') return (ui.customizing = false)
    if (ui.projects && event.key === 'Escape' && !document.querySelector('dialog[open]')) return (ui.projects = false)
    const target = event.target as HTMLElement
    const composer = target?.closest?.('.composer-field')
    if (!composer && target?.closest?.('.xterm, .cm-editor')) return
    if (composer && event.defaultPrevented) return
    const action = shortcut(event)
    if (!action) return extensionKeys(event)
    if (action !== 'quit' && document.querySelector('dialog[open]')) return
    if (MAC && event.key.startsWith('Arrow') && target?.closest?.('input, textarea, [contenteditable]')) return
    const inside = !projects.overview ? project : undefined
    if (SCOPED.includes(action) && !inside) return
    if (action !== 'interrupt') event.preventDefault()
    run(action, { project: inside, agent: inside && selected(inside.path) })
  }

  function frameKeys(e: MessageEvent) {
    const frame = document.activeElement
    if (e.data?.squadron !== 'key' || !(frame instanceof HTMLIFrameElement) || frame.contentWindow !== e.source) return
    const event = new KeyboardEvent('keydown', e.data)
    const action = shortcut(event)
    if (action && action !== 'quit' && action !== 'interrupt') shortcuts(event)
  }

  function extensionKeys(event: KeyboardEvent) {
    const item = itemForKeys(combo(event))
    if (!item || shortcut(event) || document.querySelector('dialog[open]')) return
    event.preventDefault()
    if (event.repeat) return
    const inside = !projects.overview ? project : undefined
    runItem(item, { project: inside, agent: inside && selected(inside.path) })
  }
</script>

{#snippet overlay()}
  {#if project && projects.board}
    <SidePanel kind="kanban" title={t('shell.kanban')} onclose={() => (projects.board = false)}>
      <Board {project} agents={mirrored} {actions} onpopout={popOut} onopen={(id) => (task = id)}>
        {#snippet controls()}<PanelButtons kind="kanban" onclose={() => (projects.board = false)} />{/snippet}
      </Board>
    </SidePanel>
  {:else if project && projects.pulls}
    <SidePanel kind="pulls" title={t('shell.pullRequests')} onclose={() => (projects.pulls = false)}>
      <PullsView {project}>
        {#snippet controls()}<PanelButtons kind="pulls" onclose={() => (projects.pulls = false)} />{/snippet}
      </PullsView>
    </SidePanel>
  {/if}
{/snippet}

<svelte:window onkeydown={shortcuts} onmessage={frameKeys} onfocus={rescan} />

<div class="app">
  <Header onadd={() => (ui.adding = '')} />
  <ExtensionBanners />
  <div class="views">
    {#if projects.usage && projects.page}
      <div class="page">{#key projects.page}<GlobalPage key={projects.page} />{/key}</div>
    {:else if projects.overview}
      <div class="page"><Overview /></div>
    {:else if projects.list.length === 0}
      <div class="page"><EmptyProjects onadd={() => (ui.adding = '')} /></div>
    {/if}
    {#each kept as view (view.path)}
      {@const shown = !elsewhere && view.path === project?.path}
      <div class="kept" class:shown inert={!shown}>
        <ProjectView project={view} {shown} overlay={shown ? overlay : undefined} />
      </div>
    {/each}
  </div>
  <StatusBar />
</div>

{#if currentOverlay()}
  <ExtensionOverlay overlay={currentOverlay()!} />
{/if}

{#if ui.projects}
  <ProjectsPanel />
{/if}

{#if task}
  <TaskDialog id={task} onclose={() => (task = null)} />
{/if}

<WhatsNew />

{#if ui.settings}
  <Settings onclose={() => (ui.settings = null)} />
{/if}

{#if ui.customizing}
  <Customize />
{/if}

{#if ui.adding !== null}
  <AddProject path={ui.adding} onclose={() => (ui.adding = null)} />
{/if}

{#if ui.searching}
  <Spotlight onclose={() => (ui.searching = false)} />
{/if}

<Confirm />
<Viewer />
<AskpassDialog />
<TourOverlay />
<Welcome />

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-app);
  }

  .views {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  .page,
  .kept {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
  }

  .kept:not(.shown),
  .kept:not(.shown) :global(*) {
    visibility: hidden !important;
  }
</style>

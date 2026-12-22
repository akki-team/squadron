<script lang="ts">
  import ProjectMark from './ProjectMark.svelte'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { flip } from 'svelte/animate'
  import { inView } from './clicks'
  import { dragRegion } from './titlebar'
  import { calling, clock, ofProject, retire, unread, waiting as agentsWaiting, waitingAgents } from './agents.svelte'
  import { needsYou, pullWait } from './pulls.svelte'
  import { tucked } from './stream'
  import { ALWAYS, contained, inBar, rows, tabClosed, within } from './groups'
  import { chain, logoFor, nameFor, owner, tabGroup, tabItems, tabLogo, type TabItem } from './grouptabs'
  import GroupTile from './GroupTile.svelte'
    import { getVersion } from '@tauri-apps/api/app'
  import { checkNow, update } from './update.svelte'
  import SquadronLogo from './SquadronLogo.svelte'
  import { chime } from './chime'
  import { lastSettingsTab, ui, type SettingsTab } from './actions.svelte'
  import { detailOf, labelOf, shown, sortable } from './layout-slots.svelte'
  import { badgeOf, extensionItem, extensionWaits, runItem, waitCount } from './extensions.svelte'
  import ExtensionPages from './ExtensionPages.svelte'
  import { hint, saveSettings, settings } from './settings.svelte'
  import { editProject, ordered, orderProjects, projects, restyleGroup, type Project } from './projects.svelte'
  import { showPulls } from './linked.svelte'
  import { t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import Trans from './Trans.svelte'
  import { fx } from './fx'

  let { onadd }: { onadd: () => void } = $props()

  const glow = (busy: boolean) => (busy ? `effect-${settings.tab_effect}` : '')
  const working = (path: string) => ofProject(path).some((a) => a.status === 'working' && !pullWait(a)?.merge && !tucked(a))
  const failed = (path: string) => ofProject(path).filter((a) => a.status === 'error' && !a.errorSeen).length

  let heard = new Set<string>()
  $effect(() => {
    const asks = waitingAgents().map((a) => `${a.id}:${a.asks[0]?.id}`)
    if (settings.tab_ring === 'sound' && asks.some((ask) => !heard.has(ask))) chime()
    heard = new Set(asks)
  })

  const waiting = (path: string) => agentsWaiting(path) + waitCount('tab', path)

  let counted: Record<string, number> = {}
  $effect(() => {
    const counts = Object.fromEntries(extensionWaits('tab').map((w) => [w.item.key, w.count]))
    if (settings.tab_ring === 'sound' && Object.entries(counts).some(([key, n]) => n > (counted[key] ?? 0))) chime()
    counted = counts
  })


  const appWindow = getCurrentWindow()
  let maximized = $state(false)
  $effect(() => {
    const sync = async () => (maximized = (await appWindow.isMaximized()) || (await appWindow.isFullscreen()))
    sync()
    const off = appWindow.onResized(sync)
    return () => off.then((stop) => stop())
  })
  let headerWidth = $state(0)
  let startWidth = $state(0)
  let endWidth = $state(0)
  let measures: HTMLElement[] = $state([])
  let compacts: HTMLElement[] = $state([])
  let groupOpen = $state<string | null>(null)
  let groupSearch = $state('')
  let groupFolded = $state<Record<string, boolean>>({})
  const lastIn: Record<string, string> = {}
  let menuOpen = $state(false)
  let moreOpen = $state(false)
  let pullsOpen = $state(false)
  let search = $state('')
  let context = $state<{ path?: string; group?: string; row?: boolean; x: number; y: number } | null>(null)
  const activity = (path: string) => {
    const list = ofProject(path)
    return { busy: list.some((a) => a.status === 'working' || calling(a)), last: Math.max(0, ...list.map((a) => a.since)) }
  }
  const target = $derived(projects.list.find((p) => p.path === context?.path))
  const grouped = $derived(!!target && !!owner(projects.groups, target))
  const closed = $derived(!!target && tabClosed(target, activity(target.path).last))
  const targetGroup = $derived(projects.groups.find((g) => g.id === context?.group))

  const minute = $derived(Math.floor(clock.now / 60_000) * 60_000)
  const tabs = $derived(ordered().filter((p) => owner(projects.groups, p)?.pinned || inBar(p, projects.current, activity(p.path), minute, settings.tab_hours)))
  const items = $derived(tabItems(projects.groups, tabs))
  const targetItem = $derived(items.find((item) => item.kind === 'group' && item.group.id === context?.group) as Extract<TabItem, { kind: 'group' }> | undefined)
  const keyOf = (item: TabItem) => (item.kind === 'group' ? `group:${item.group.id}` : item.project.path)
  const holds = (item: TabItem, path: string) => (item.kind === 'group' ? item.projects.some((p) => p.path === path) : item.project.path === path)
  const isActive = (item: TabItem) => !projects.overview && !projects.usage && holds(item, projects.current)
  const repOf = (item: Extract<TabItem, { kind: 'group' }>) => (isActive(item) ? item.projects.find((p) => p.path === projects.current) : undefined) ?? item.projects.find((p) => p.path === lastIn[item.group.id]) ?? item.projects[0]

  $effect(() => {
    for (const item of items) if (item.kind === 'group' && holds(item, projects.current)) lastIn[item.group.id] = projects.current
  })

  const fit = $derived.by(() => {
    const available = headerWidth - 2 * Math.max(200, startWidth, endWidth) - 34 - 64 - 130
    const width = (i: number, small: boolean) => ((small && compacts[i]) || measures[i])?.offsetWidth ?? 0
    const total = items.reduce((n, _, i) => n + width(i, false) + 4, 0)
    const compact = total > available
    let used = 0
    let count = 0
    for (let i = 0; i < items.length; i++) {
      if (!measures[i]) break
      used += width(i, compact && !isActive(items[i])) + 4
      if (used > available) break
      count++
    }
    return { count: Math.max(count, 1), compact }
  })

  const pullProjects = $derived(projects.list.map((project) => ({ project, count: needsYou(project.path) })).filter((entry) => entry.count > 0))
  const pullTotal = $derived(pullProjects.reduce((n, entry) => n + entry.count, 0))

  function openPulls(path: string) {
    showPulls(path)
    pullsOpen = false
  }

  function pullsButton() {
    if (projects.pulls && !projects.overview && !projects.usage) (projects.pulls = false), (pullsOpen = false)
    else if (pullProjects.length === 1) openPulls(pullProjects[0].project.path)
    else pullsOpen = !pullsOpen
  }
  const visible = $derived.by(() => {
    const shown = items.slice(0, fit.count)
    const active = items.find((item) => holds(item, projects.current))
    if (active && !shown.includes(active)) shown[shown.length - 1] = active
    return shown
  })

  const hidden = $derived(items.filter((item) => !visible.includes(item)).flatMap((item) => (item.kind === 'group' ? item.projects : [item.project])))
  const found = $derived(
    hidden.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase())),
  )

  let dropped = $state(false)

  function drop(key: string, index: number) {
    const order = visible.map(keyOf).filter((k) => k !== key)
    order.splice(index, 0, key)
    const paths = order.flatMap((k) => {
      const item = visible.find((i) => keyOf(i) === k)
      return item?.kind === 'group' ? item.projects.map((p) => p.path) : [k]
    })
    dropped = true
    requestAnimationFrame(() => (dropped = false))
    if (settings.tab_order !== 'manual') saveSettings({ ...$state.snapshot(settings), tab_order: 'manual' })
    orderProjects([...paths, ...ordered().map((p) => p.path).filter((p) => !paths.includes(p))])
  }

  const members = (id: string) => contained(projects.groups, projects.list, id)
  const inTab = (id: string) => members(id).filter((p) => tabGroup(projects.groups, p)?.id === id)
  const lively = (p: Project) => working(p.path) || inBar(p, projects.current, activity(p.path), minute, settings.tab_hours === ALWAYS ? 48 : settings.tab_hours)
  const loud = (id: string) => members(id).filter((p) => waiting(p.path) || failed(p.path) || unread(p.path))

  function openGroup(item: Extract<TabItem, { kind: 'group' }>) {
    if (isActive(item)) return void (groupOpen = groupOpen === item.group.id ? null : item.group.id)
    const pick = item.projects.find((p) => waiting(p.path)) ?? item.projects.find((p) => failed(p.path)) ?? item.projects.find((p) => p.path === lastIn[item.group.id]) ?? item.projects[0]
    choose(pick.path)
  }

  function toggleGroup(id: string) {
    groupSearch = ''
    groupOpen = groupOpen === id ? null : id
  }

  const subtree = (id: string) => projects.groups.filter((g) => g.id !== id && within(projects.groups, g.id, id))
  const total = (list: Project[], count: (path: string) => number) => list.reduce((n, p) => n + count(p.path), 0)

  function choose(path: string) {
    projects.overview = projects.usage = projects.pulls = projects.board = false
    projects.current = path
    moreOpen = false
    groupOpen = null
    search = ''
  }

  async function removeTab(...paths: string[]) {
    if (paths.includes(projects.current)) {
      const flat = visible.flatMap((item) => (item.kind === 'group' ? item.projects : [item.project]))
      const at = flat.findIndex((p) => p.path === projects.current)
      const away = (p: Project) => !paths.includes(p.path)
      const next = flat.slice(at + 1).find(away) ?? flat.slice(0, at).findLast(away)
      if (next) choose(next.path)
      else (projects.usage = false), (projects.overview = true)
    }
    const now = Date.now()
    for (const path of paths) await editProject(path, { tab_closed_at: now })
  }

  async function removeGroupTab(id: string) {
    if (projects.groups.find((g) => g.id === id)?.pinned) await restyleGroup(id, { pinned: false })
    await removeTab(...tabs.filter((p) => tabGroup(projects.groups, p)?.id === id).map((p) => p.path))
  }

  function closeMenus(event: MouseEvent) {
    if (!(event.target as HTMLElement).closest('[data-menu]')) {
      menuOpen = false
      moreOpen = false
      pullsOpen = false
      context = null
      groupOpen = null
    }
  }

  let version = $state('')
  getVersion()
    .then((v) => (version = v))
    .catch(() => {})
</script>

<svelte:window
  onclick={closeMenus}
  onkeydown={(e) => e.key === 'Escape' && ((menuOpen = false), (moreOpen = false), (pullsOpen = false), (context = null), (groupOpen = null))}
/>

{#snippet finished(count: number)}
  <span class="badge done" role="img" aria-label={t('shell.agentsUnread', { count })} title={t('shell.agentsUnread', { count })}
    ><svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L19 7" /></svg>{count}</span
  >
{/snippet}

{#snippet pulls(project: Project)}
  <span
    class="badge pulls"
    role="img"
    aria-label={t('shell.pullsWaitingForYou', { count: needsYou(project.path) })}
    title={t('shell.pullsWaitingForYou', { count: needsYou(project.path) })}
    ><svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"
      ><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="18" r="2" /><path d="M6 8v8M18 16V9a3 3 0 0 0-3-3h-4" /></svg
    >{needsYou(project.path)}</span
  >
{/snippet}

{#snippet marks(project: (typeof tabs)[number])}
  {#if project.pinned}{@render pin()}{/if}
  {#if !project.trusted}<span class="restricted" role="img" aria-label={t('trust.restrictedTip')} title={t('trust.restrictedTip')}><Icon name="restricted" size={12} /></span>{/if}
  {#if waiting(project.path)}<span class="badge">{waiting(project.path)}</span>{/if}{#if unread(project.path)}{@render finished(unread(project.path))}{/if}{#if needsYou(project.path)}{@render pulls(project)}{/if}{#if failed(project.path)}<span
      class="badge error"
      role="img"
      aria-label={t('shell.agentsInError', { count: failed(project.path) })}
      title={t('shell.agentsInError', { count: failed(project.path) })}>!</span
    >{/if}
  {#if !project.exists}
    <Icon name="warning" style="color: var(--err)" role="img" aria-label={t('shell.folderNotFound')} />
  {/if}
{/snippet}

{#snippet light(project: Project)}
  {#if waiting(project.path)}<span class="badge">{waiting(project.path)}</span>{/if}{#if unread(project.path)}{@render finished(unread(project.path))}{/if}{#if failed(project.path)}<span
      class="badge error"
      role="img"
      aria-label={t('shell.agentsInError', { count: failed(project.path) })}
      title={t('shell.agentsInError', { count: failed(project.path) })}>!</span
    >{/if}
{/snippet}

{#snippet urgent(list: Project[])}
  {#if total(list, waiting)}<span class="badge">{total(list, waiting)}</span>{:else if total(list, failed)}<span class="badge error" role="img" aria-label={t('shell.someAgentsInError')}>!</span>{:else if total(list, unread)}{@render finished(total(list, unread))}{/if}
{/snippet}

{#snippet corner(list: Project[])}
  {#if total(list, waiting)}<span class="cb">{total(list, waiting)}</span>{:else if total(list, failed)}<span class="cb err">!</span>{:else if total(list, unread)}<span class="cb done">{total(list, unread)}</span>{/if}
{/snippet}

{#snippet together(cur: Project, others: Project[])}
  {@const mine = waiting(cur.path)}
  {@const theirs = total(others, waiting)}
  {@const broken = failed(cur.path)}
  {@const elsewhere = total(others, failed)}
  {@const tip = [cur, ...others]
    .flatMap((p) => [...(waiting(p.path) ? [t('shell.groupWaitingTip', { name: p.name, count: waiting(p.path) })] : []), ...(failed(p.path) ? [t('shell.groupErrorTip', { name: p.name })] : [])])
    .join(' · ')}
  {#if mine || theirs}<span class="badge" class:both={mine && theirs} class:outline={!mine} role="img" aria-label={tip} title={tip}>{mine + theirs}</span>{/if}
  {#if broken || elsewhere}<span class="badge error" class:both={broken && elsewhere} class:outline={!broken} role="img" aria-label={tip} title={tip}>!</span>{/if}
  {@const done = total([cur, ...others], unread)}
  {@const doneTip = [cur, ...others].flatMap((p) => (unread(p.path) ? [t('shell.groupFinishedTip', { name: p.name, count: unread(p.path) })] : [])).join(' · ')}
  {#if done}<span class="badge done" class:own={unread(cur.path)} class:faded={!unread(cur.path)} role="img" aria-label={doneTip} title={doneTip}
      ><svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L19 7" /></svg>{done}</span
    >{/if}
  {#if needsYou(cur.path)}{@render pulls(cur)}{/if}
{/snippet}

{#snippet groupLabel(item: Extract<TabItem, { kind: 'group' }>, compact: boolean)}
  {@const cur = isActive(item) ? item.projects.find((p) => p.path === projects.current) : undefined}
  {@const rep = repOf(item)}
  {@const name = nameFor(projects.groups, item.group, rep)}
  {@const all = inTab(item.group.id)}
  {@const logo = tabLogo(projects.groups, item.group, rep)}
  <GroupTile group={logo.tile}
    >{#if logo.corner && !compact}<span class="gcorner"><GroupTile group={logo.corner} size={11} /></span>{/if}{#if compact && !cur}{@render corner(all)}{/if}</GroupTile
  >
  {#if cur}
    {#if name}<span class="gname">{name}</span><span class="crumbsep" aria-hidden="true">›</span>{/if}
    {cur.name}
    {#if item.group.pinned}{@render pin()}{/if}
    {@render together(cur, all.filter((p) => p !== cur))}
  {:else if !compact}
    {#if name}<span class="gname">{name}</span>{/if}
    {rep.name}
    {#if item.group.pinned}{@render pin()}{/if}
    {@render urgent(all)}
  {/if}
{/snippet}

{#snippet chevron()}
  <Icon name="chevron" size={12} />
{/snippet}

{#snippet groupMenu(item: Extract<TabItem, { kind: 'group' }>)}
  {@const g = item.group}
  {@const all = members(g.id)}
  {@const noisy = loud(g.id)}
  {@const top = groupSearch.trim() ? [] : rows(subtree(g.id), all.filter((p) => lively(p) && !noisy.includes(p)), {}, '').flatMap((row) => (row.kind === 'project' ? [row.project] : []))}
  {@const list = rows(subtree(g.id), groupSearch.trim() ? all : all.filter((p) => !noisy.includes(p) && !top.includes(p)), groupFolded, groupSearch)}
  <div class="menu gmenu" role="menu" aria-label={g.name} data-keep>
    <div class="ghead">
      <GroupTile group={logoFor(projects.groups, g, item.projects.find((p) => p.path === projects.current))} size={30} />
      <span
        ><strong>{g.name}{#if g.pinned}{@render pin()}{/if}</strong><small
          >{[chain(projects.groups, g.id).slice(0, -1).map((x) => x.name).join(' › '), t('shell.groupOpen', { count: item.projects.length }), t('shell.groupProjects', { count: all.length })]
            .filter(Boolean)
            .join(' · ')}</small
        ></span
      >
    </div>
    {#if noisy.length}
      <span class="section">{t('shell.groupNeedsYou')}</span>
      {#each noisy as project (project.path)}
        <button role="menuitem" class={glow(working(project.path))} use:fx={working(project.path) ? settings.tab_effect : ''} style:--project={project.color} aria-current={project.path === projects.current ? 'page' : undefined} onclick={() => choose(project.path)}>
          <ProjectMark {project} size={16}><span class="dot" aria-hidden="true"></span></ProjectMark><span class="grow">{project.name}</span>
          <span class="count">{chain(projects.groups, project.group).at(-1)?.name}</span>
          {@render light(project)}
        </button>
      {/each}
      <span class="rule" aria-hidden="true"></span>
    {/if}
    <label class="search">
      <Icon name="search" />
      <input bind:value={groupSearch} placeholder={t('shell.groupSearch', { name: g.name })} aria-label={t('shell.groupSearch', { name: g.name })} />
    </label>
    <div class="tree">
      {#each top as project (project.path)}
        {@render treeProject(project, 0, project.group === g.id ? '' : (chain(projects.groups, project.group).at(-1)?.name ?? ''))}
      {/each}
      {#if top.length && list.length}<span class="rule" aria-hidden="true"></span>{/if}
      {#each list as row (row.kind === 'group' ? row.id : row.project.path)}
        {#if row.kind === 'group'}
          {@const sub = projects.groups.find((x) => x.id === row.id)}
          <button class="sub" style:padding-left="{10 + row.depth * 16}px" aria-expanded={!row.folded} onclick={() => (groupFolded[row.id] = !groupFolded[row.id])}>
            <Icon name="chevron" class={['fold', {folded: row.folded}]} size={12} />
            {#if sub && (sub.image || sub.icon || sub.color)}<GroupTile group={sub} size={16} />{/if}
            <span class="grow">{row.name}</span>
            <span class="count">{members(row.id).length}</span>
            {#if row.folded}{@render urgent(members(row.id))}{/if}
          </button>
        {:else}
          {@render treeProject(row.project, row.depth, '')}
        {/if}
      {/each}
      {#if !top.length && !list.length}<span class="empty">{t('shell.groupNoMatch')}</span>{/if}
    </div>
  </div>
{/snippet}

{#snippet treeProject(project: Project, depth: number, place: string)}
  <button
    role="menuitem"
    class={glow(working(project.path))}
    use:fx={working(project.path) ? settings.tab_effect : ''}
    class:calm={!tabs.includes(project) && !waiting(project.path) && !failed(project.path) && !unread(project.path)}
    style:--project={project.color}
    style:padding-left="{10 + depth * 16}px"
    aria-current={project.path === projects.current ? 'page' : undefined}
    onclick={() => choose(project.path)}
    oncontextmenu={(e) => (e.preventDefault(), (context = { path: project.path, row: true, x: e.clientX, y: e.clientY }))}
  >
    <ProjectMark {project} size={16}><span class="dot" aria-hidden="true"></span></ProjectMark><span class="grow">{project.name}</span>
    {#if place}<span class="count">{place}</span>{/if}
    {@render light(project)}
  </button>
{/snippet}

{#snippet pin()}
  <Icon name="pin" size={11} role="img" aria-label={t('shell.pinned')} style="color: var(--project, currentColor); opacity: 0.9" />
{/snippet}

<header use:dragRegion bind:clientWidth={headerWidth} class:build-dev={import.meta.env.DEV}>
  <div class="start" use:dragRegion bind:clientWidth={startWidth}>
    <div class="anchor" data-menu>
      <button
        class="brand"
        aria-label={t('shell.squadronMenu')}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onclick={() => (menuOpen = !menuOpen)}
      >
        <SquadronLogo size={20} busy={update.checking} />
        {#if import.meta.env.DEV}<span class="dev" title={import.meta.env.VITE_SQUADRON_INSTANCE}>dev{#if import.meta.env.VITE_SQUADRON_INSTANCE} · {import.meta.env.VITE_SQUADRON_INSTANCE}{/if}</span>{/if}
        <Icon name="chevron" size={12} />
      </button>
      {#if menuOpen}
        <div class="menu" role="menu" aria-label={t('shell.squadronMenu')}>
          <div class="about">
            <span class="tile"><SquadronLogo size={20} /></span>
            <span><strong>Squadron</strong><small>{t('shell.version', { version, platform: navigator.platform.startsWith('Mac') ? 'macOS' : navigator.platform.startsWith('Win') ? 'Windows' : 'Linux' })}</small></span>
          </div>
          {#each shown('menu.squadron') as id (id)}
            <button
              role="menuitem"
              class="item"
              onclick={() => ((menuOpen = false), extensionItem('menu.squadron', id) ? runItem(extensionItem('menu.squadron', id)!, { project: projects.list.find((p) => p.path === projects.current) }) : id === 'updates' ? checkNow() : (ui.settings = id === 'settings' ? lastSettingsTab() : id === 'extensions' ? 'discover' : (id as SettingsTab)))}
            >
              <span><strong>{labelOf('menu.squadron', id)}{#if badgeOf(id)}&nbsp;· {badgeOf(id)}{/if}</strong><small>{detailOf('menu.squadron', id)}</small></span>
            </button>
          {/each}
          <span class="rule" aria-hidden="true"></span>
          <button role="menuitem" onclick={() => appWindow.close()}>
            <span>{t('shell.quit')}</span><kbd>{hint('quit')}</kbd>
          </button>
        </div>
      {/if}
    </div>
    <button
      class="panelbtn"
      class:on={ui.projects}
      data-projects-toggle
      aria-pressed={ui.projects}
      aria-label={t('shell.projectsPanel')}
      title={t('shell.projectsPanelTitle', { key: hint('projects') })}
      onclick={() => (ui.projects = !ui.projects)}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
    </button>
  </div>

  <nav aria-label={t('shell.projects')} use:sortable={{ enabled: visible.length > 1, onplace: drop }}>
    {#if settings.overview_tab}
      <button
        class="tab overview"
        aria-current={projects.overview ? 'page' : undefined}
        title={t('shell.overviewTitle', { key: hint('jump') })}
        onclick={() => ((projects.usage = false), (projects.overview = true))}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"
          ><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg
        >
        {t('shell.overview')}
        {#if waitingAgents().length + waitCount('overview')}<span class="badge outline">{waitingAgents().length + waitCount('overview')}</span>{/if}
      </button>
      <span class="divider" aria-hidden="true"></span>
    {/if}
    {#each visible as item (keyOf(item))}
      <div class="slot anchor" data-menu data-item={keyOf(item)} animate:flip={{ duration: dropped ? 0 : 260 }}>
        {#if item.kind === 'project'}
          {@const project = item.project}
        <button
          class="tab {glow(working(project.path))}"
          use:fx={working(project.path) ? settings.tab_effect : ''}
          aria-current={!projects.overview && !projects.usage && project.path === projects.current ? 'page' : undefined}
          class:ring={settings.tab_ring !== 'off' && waiting(project.path) > 0}
          style:--project={project.color}
          onclick={() => choose(project.path)}
          oncontextmenu={(e) => (e.preventDefault(), (context = { path: project.path, x: e.clientX, y: e.clientY }))}
        >
          <ProjectMark {project}><span class="dot" aria-hidden="true"></span></ProjectMark>
          {project.name}
          {@render marks(project)}
          <span
            class="close"
            role="button"
            tabindex="-1"
            data-keep
            aria-label={t('shell.removeNamedFromTabBar', { name: project.name })}
            title={t('shell.removeFromTabBar')}
            onclick={(e) => (e.stopPropagation(), removeTab(project.path))}
            onkeydown={(e) => e.key === 'Enter' && (e.stopPropagation(), removeTab(project.path))}
            ><Icon name="close" size={8} /></span
          >
        </button>
        {:else}
          {@const g = item.group}
          {@const rep = repOf(item)}
          <div
            role="group"
            class="tab grp {glow(item.projects.some((p) => working(p.path)))}"
            use:fx={item.projects.some((p) => working(p.path)) ? settings.tab_effect : ''}
            oncontextmenu={(e) => (e.preventDefault(), (groupOpen = null), (context = { group: g.id, x: e.clientX, y: e.clientY }))}
            class:compact={fit.compact && !isActive(item)}
            class:ring={settings.tab_ring !== 'off' && inTab(g.id).some((p) => waiting(p.path))}
            aria-current={isActive(item) ? 'page' : undefined}
            style:--project={tabLogo(projects.groups, g, rep).color || 'var(--text-faint)'}
          >
            <button class="gmain" title="{chain(projects.groups, g.id).map((x) => x.name).join(' › ')} · {item.projects.map((p) => p.name).join(', ')}" onclick={() => openGroup(item)}>
              {@render groupLabel(item, fit.compact && !isActive(item))}
            </button>
            <button class="gchev" aria-haspopup="menu" aria-expanded={groupOpen === g.id} aria-label={t('shell.groupAll', { name: g.name })} title={t('shell.groupAll', { name: g.name })} onclick={() => toggleGroup(g.id)}>
              {@render chevron()}
            </button>
            <span
              class="close"
              role="button"
              tabindex="-1"
              data-keep
              aria-label={t('shell.removeNamedFromTabBar', { name: g.name })}
              title={t('shell.removeFromTabBar')}
              onclick={(e) => (e.stopPropagation(), removeGroupTab(g.id))}
              onkeydown={(e) => e.key === 'Enter' && (e.stopPropagation(), removeGroupTab(g.id))}
              ><Icon name="close" size={8} /></span
            >
          </div>
          {#if groupOpen === g.id}{@render groupMenu(item)}{/if}
        {/if}
      </div>
    {/each}
    {#if hidden.length}
      <div class="anchor" data-menu>
        <button
          class="tab more {glow(hidden.some((p) => working(p.path)))}"
          use:fx={hidden.some((p) => working(p.path)) ? settings.tab_effect : ''}
          class:ring={settings.tab_ring !== 'off' && hidden.some((p) => waiting(p.path))}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onclick={() => (moreOpen = !moreOpen)}
        >
          +{hidden.length}
          {#if hidden.some((p) => waiting(p.path))}
            <span class="badge">{hidden.reduce((n, p) => n + waiting(p.path), 0)}</span>
          {/if}
          {#if hidden.some((p) => unread(p.path))}{@render finished(hidden.reduce((n, p) => n + unread(p.path), 0))}{/if}
          {#if hidden.some((p) => failed(p.path))}<span class="badge error" role="img" aria-label={t('shell.someAgentsInError')}>!</span>{/if}
          <Icon name="chevron" size={12} />
        </button>
        {#if moreOpen}
          <div class="menu right" role="menu" aria-label={t('shell.otherProjects')}>
            <label class="search">
              <Icon name="search" />
              <input bind:value={search} placeholder={t('shell.searchProject')} aria-label={t('shell.searchProject')} />
            </label>
            {#each found as project (project.path)}
              <span class="entry">
                <button role="menuitem" class={glow(working(project.path))} use:fx={working(project.path) ? settings.tab_effect : ''} style:--project={project.color} onclick={() => choose(project.path)}>
                  <ProjectMark {project} size={16}><span class="dot" aria-hidden="true"></span></ProjectMark><span class="grow">{project.name}</span>
                  {@render light(project)}
                </button>
                {#if !project.pinned}
                  <button class="pin" aria-label={t('shell.pinNamed', { name: project.name })} title={t('shell.pinToTabBar')} onclick={() => editProject(project.path, { pinned: true })}>
                    <Icon name="pin" size={13} />
                  </button>
                {/if}
              </span>
            {/each}
            <span class="rule" aria-hidden="true"></span>
            <button role="menuitem" onclick={() => ((moreOpen = false), (ui.settings = 'projects'))}>{t('shell.reorderTabs')}</button>
          </div>
        {/if}
      </div>
    {/if}
    <button class="add" aria-label={t('shell.addProject')} title={t('shell.addProject')} onclick={onadd}>+</button>
  </nav>

  <div class="end" use:dragRegion bind:clientWidth={endWidth}>
    <ExtensionPages />
    {#if pullTotal}
      <div class="anchor" data-menu>
        <button
          class="prbtn"
          class:open={pullsOpen}
          aria-haspopup={pullProjects.length > 1 ? 'menu' : undefined}
          aria-expanded={pullProjects.length > 1 ? pullsOpen : undefined}
          title={t('shell.pullsForYou', { count: pullTotal })}
          aria-label={t('shell.pullsForYou', { count: pullTotal })}
          onclick={pullsButton}
        >
          <Icon name="pull" />
          <span class="prlabel">{t('shell.pullRequests')}</span>
          <span class="badge">{pullTotal}</span>
        </button>
        {#if pullsOpen}
          <div class="menu right pulls" role="menu" aria-label={t('shell.pullsToReview')}>
            <div class="phead"><span>{t('shell.pullsToReview')}</span><span class="badge">{pullTotal}</span></div>
            <div class="plist">
              {#each pullProjects as { project, count } (project.path)}
                <button
                  role="menuitem"
                  style:--project={project.color}
                  title={t('shell.pullsOfProject', { name: project.name })}
                  aria-label="{project.name}, {t('shell.pullCount', { count })}"
                  onclick={() => openPulls(project.path)}
                >
                  <GroupTile group={project} size={28} />
                  <span class="pname">{project.name}</span>
                  <span class="pcount"><Icon name="pull" />{count}</span>
                  <Icon name="next" class="go" />
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    {/if}
    <button class="win" aria-label={t('shell.minimize')} onclick={() => appWindow.minimize()}><Icon name="minimize" /></button>
    <button class="win" aria-label={maximized ? t('common.restore') : t('shell.maximize')} onclick={() => appWindow.toggleMaximize()}><Icon name={maximized ? 'restore' : 'maximize'} /></button>
    <button class="win" aria-label={t('common.close')} onclick={() => appWindow.close()}><Icon name="close" /></button>
  </div>

  {#if context && targetGroup}
    {@const g = targetGroup}
    <div class="menu context wide" role="menu" aria-label={t('shell.actionsOf', { name: g.name })} data-menu use:inView={context}>
      <span class="section head"><GroupTile group={logoFor(projects.groups, g)} /><span class="grow">{g.name}</span></span>
      <button role="menuitem" onclick={() => (restyleGroup(g.id, { pinned: !g.pinned }), (context = null))}>
        <Icon name="pin" />
        {g.pinned ? t('shell.unpinGroupFromTabBar') : t('shell.pinGroupToTabBar')}
      </button>
      {#if targetItem}
        {@const rep = repOf(targetItem)}
        <button role="menuitem" onclick={() => (editProject(rep.path, { own_tab: true }), (context = null))}>
          <Icon name="open" />
          <span class="grow">{t('shell.pinNamedInOwnTab', { name: rep.name })}</span>
        </button>
      {/if}
      <button role="menuitem" onclick={() => (removeGroupTab(g.id), (context = null))}>
        <Icon name="close" />
        {t('shell.removeGroupFromTabBar')}
      </button>
    </div>
  {:else if context && target}
    <div class="menu context" class:wide={context.row} role="menu" aria-label={t('shell.actionsOf', { name: target.name })} data-menu use:inView={context}>
      {#if context.row}<span class="section head" style:--project={target.color}><ProjectMark project={target} size={16}><span class="dot" aria-hidden="true"></span></ProjectMark><span class="grow">{target.name}</span></span>{/if}
      {#if grouped && target.own_tab}
        <button role="menuitem" onclick={() => (editProject(target.path, { own_tab: false }), (context = null))}>
          <Icon name="back" />
          {t('shell.putBackInGroupTab')}
        </button>
      {:else}
        <button role="menuitem" onclick={() => (editProject(target.path, { pinned: !target.pinned }), (context = null))}>
          <Icon name="pin" />
          {target.pinned ? t('shell.unpinFromTabBar') : t('shell.pinToTabBar')}
        </button>
        {#if grouped}
          <button role="menuitem" onclick={() => (editProject(target.path, { own_tab: true }), (context = null), (groupOpen = null))}>
            <Icon name="open" />
            {t('shell.pinInOwnTab')}
          </button>
        {/if}
      {/if}
      <button role="menuitem" onclick={() => (closed ? editProject(target.path, { tab_closed_at: 0 }) : removeTab(target.path), (context = null))}>
        <Icon name="close" />
        {closed ? t('shell.showInTabBar') : t('shell.removeFromTabBar')}
      </button>
      <button role="menuitem" onclick={() => ((ui.settingsProject = target.path), (context = null), (ui.settings = 'projects'))}>{t('shell.projectSettings')}</button>
      <button role="menuitem" onclick={() => (retire(target), (context = null))}>{t('shell.removeProjectEllipsis')}</button>
    </div>
  {/if}

  <div class="measure" aria-hidden="true">
    {#each items as item, i (keyOf(item))}
      {#if item.kind === 'project'}
        <span class="tab" bind:this={measures[i]}><ProjectMark project={item.project}><span class="dot"></span></ProjectMark>{item.project.name}{@render marks(item.project)}</span>
      {:else}
        <span class="tab grp" bind:this={measures[i]}><span class="gmain">{@render groupLabel(item, false)}</span><span class="gchev">{@render chevron()}</span></span>
        <span class="tab grp compact" bind:this={compacts[i]}><span class="gmain">{@render groupLabel(item, true)}</span><span class="gchev">{@render chevron()}</span></span>
      {/if}
    {/each}
  </div>
</header>

<style>
  .restricted {
    display: inline-flex;
    color: var(--text-faint);
  }

  header {
    position: relative;
    z-index: 35;
    height: 54px;
    flex: none;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 0 12px 0 18px;
    background: var(--bg-app);
    border-bottom: 1px solid var(--border);
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .start {
    justify-self: start;
    align-self: stretch;
    display: flex;
    align-items: center;
  }

  .anchor {
    position: relative;
  }

  .panelbtn {
    width: 30px;
    height: 30px;
    margin-left: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: var(--text-muted);
  }

  .panelbtn:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .panelbtn.on {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .prbtn {
    height: 30px;
    padding: 0 6px 0 9px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--accent-soft);
  }

  .prlabel {
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .prbtn:hover,
  .prbtn.open {
    background: var(--wait-bg);
    color: var(--wait-text);
  }

  .count {
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .menu :global(.go) {
    color: var(--text-faint);
  }

  .menu button:hover :global(.go) {
    color: var(--text-strong);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    margin-left: -8px;
    padding: 0 8px;
    border-radius: 4px;
  }

  .brand[aria-expanded='true'] {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .brand svg,
  .brand :global(svg.icon) {
    color: var(--text-dim);
  }

  .tile {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 7px;
    background: var(--surface-3);
  }

  .menu {
    position: absolute;
    top: 42px;
    left: -8px;
    z-index: 10;
    width: 280px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .menu.context {
    position: fixed;
    width: max-content;
    min-width: 220px;
    white-space: nowrap;
  }

  .menu.context.wide {
    width: 300px;
  }

  .section.head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .section.head .grow,
  .menu.context button .grow {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .menu.context svg,
  .menu.context :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .menu.right {
    left: auto;
    right: 0;
    width: 260px;
  }

  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border-radius: 4px;
    text-align: left;
  }

  .menu button:hover {
    background: var(--menu-hover);
  }

  .menu.pulls {
    width: 300px;
    gap: 0;
    padding: 0;
  }

  .phead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-strong);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .phead .badge {
    letter-spacing: 0;
  }

  .plist {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: calc(100vh - 120px);
    padding: 10px;
    overflow-y: auto;
  }

  .menu.pulls button {
    --tint: var(--project, var(--text-faint));
    flex: none;
    gap: 12px;
    height: 48px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--tint) 9%, var(--surface-2));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tint) 26%, transparent);
  }

  .menu.pulls button:hover {
    background: color-mix(in srgb, var(--tint) 18%, var(--surface-2));
  }

  .pname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .pcount {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text-2);
  }

  .menu kbd {
    margin-left: auto;
    font: 12px var(--mono);
    color: var(--text-dim);
  }

  .section {
    padding: 8px 10px 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .menu .item {
    height: auto;
    padding: 9px 10px;
  }

  .item span {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .item strong {
    font-weight: 600;
  }

  .item small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .rule {
    height: 1px;
    margin: 6px 4px;
    background: var(--border-strong);
  }

  .about {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 10px 12px;
  }

  .about span:last-child {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .about small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .grow {
    flex: 1;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    margin-bottom: 4px;
    border-radius: 4px;
    background: var(--bg-main);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-dim);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text);
  }

  nav {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 6px;
    background: var(--bg-tabs);
  }

  .build-dev {
    --dev: #5db5e7;
    --logo: var(--dev);
  }

  .dev {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--dev);
    color: #0d1b24;
    font: 700 10.5px/16px var(--mono);
    text-transform: uppercase;
  }

  .tab {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    padding: 0 14px 0 12px;
    border-radius: 4px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .slot {
    display: flex;
  }

  .close {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 16px;
    height: 16px;
    display: none;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: var(--surface-5);
    box-shadow: 0 0 0 2px var(--bg-tabs);
    color: var(--text-dim);
  }

  .close svg,
  .close :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .tab:hover .close {
    display: inline-flex;
  }

  .slot:global(.dragging) .close {
    display: none;
  }

  .close:hover {
    background: var(--err);
    color: var(--err-ink);
  }

  .slot:global(.dragging) {
    z-index: 2;
    cursor: grabbing;
  }

  .tab:hover {
    color: var(--text);
  }

  .tab[style] {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--project) 55%, transparent);
  }

  .tab.ring:not([aria-current='page']) {
    background: color-mix(in srgb, var(--project, var(--accent)) 10%, transparent);
    box-shadow:
      inset 0 0 0 1.5px var(--project, var(--accent)),
      0 0 14px color-mix(in srgb, var(--project, var(--accent)) 40%, transparent);
    color: var(--text);
  }

  .tab[aria-current='page'] {
    background: color-mix(in srgb, var(--project, var(--accent)) 16%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--project, var(--accent)) 75%, transparent),
      0 0 18px color-mix(in srgb, var(--project, var(--accent)) 28%, transparent);
    color: var(--text-strong);
    font-weight: 600;
  }

  .dot {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    background: var(--project, var(--text-faint));
  }

  .divider {
    width: 1px;
    margin: 6px 2px;
    background: var(--border-strong);
  }

  .overview {
    padding: 0 8px 0 10px;
  }

  .badge.outline {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--accent-soft);
  }

  .tab:has(.badge) {
    padding-right: 6px;
  }

  .badge {
    height: 20px;
    min-width: 20px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 11.5px;
    font-weight: 700;
  }

  .tab.grp {
    gap: 0;
    padding: 0 3px 0 0;
  }

  .gmain {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 100%;
    padding: 0 6px;
    border-radius: 4px 0 0 4px;
  }

  .gmain:focus-visible {
    outline: none;
  }

  .tab.grp:has(.gmain:focus-visible) {
    outline: 2px solid var(--accent-soft);
    outline-offset: 2px;
  }

  .tab.grp.compact .gmain {
    padding-right: 2px;
  }

  .gchev {
    width: 20px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 3px;
    color: var(--text-dim);
  }

  .gchev:hover,
  .gchev[aria-expanded='true'] {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .gname {
    color: var(--text);
  }

  .tab.grp[aria-current='page'] .gname {
    color: var(--text-3);
    font-weight: 500;
  }

  .crumbsep {
    color: var(--text-faint);
    font-weight: 400;
  }

  .gcorner {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: flex;
    border-radius: 4px;
    background: var(--bg-tabs);
    box-shadow: 0 0 0 1.5px var(--bg-tabs);
  }

  .cb {
    position: absolute;
    top: -6px;
    right: -7px;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
    font: 700 10px/15px var(--sans);
    text-align: center;
    box-shadow: 0 0 0 2px var(--bg-tabs);
  }

  .cb.err {
    background: var(--err);
    color: var(--err-ink);
  }

  .cb.done {
    background: var(--bg-tabs);
    box-shadow:
      inset 0 0 0 1px var(--ok),
      0 0 0 2px var(--bg-tabs);
    color: var(--ok);
  }

  .tab.grp .badge.outline:not(.error) {
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }

  .badge.both {
    margin: 0 3px;
    outline: 1.5px solid var(--accent);
    outline-offset: 2px;
  }

  .badge.error.both {
    outline-color: var(--err);
  }

  .badge.error.outline {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--err);
    color: var(--err);
  }

  .gmenu {
    width: 320px;
    max-height: min(480px, 70vh);
    overflow-y: auto;
  }

  .ghead {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 8px;
  }

  .ghead span {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }

  .ghead strong {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
    color: var(--text-strong);
  }

  .ghead small {
    font-size: 11.5px;
    color: var(--text-dim);
  }

  .gmenu .search {
    flex: none;
  }

  .tree {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .gmenu button {
    flex: none;
    height: 30px;
    gap: 8px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .gmenu button:hover {
    color: var(--text);
  }

  .gmenu button.calm {
    color: var(--text-faint);
  }

  .gmenu button.calm .dot {
    opacity: 0.5;
  }

  .gmenu button[aria-current='page'] {
    background: color-mix(in srgb, var(--project) 16%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--project) 70%, transparent);
    color: var(--text-strong);
    font-weight: 600;
  }

  .gmenu .sub {
    color: var(--text-2);
    font-weight: 600;
  }

  .sub :global(.fold) {
    flex: none;
    color: var(--text-dim);
    transition: transform 0.15s;
  }

  .sub :global(.fold.folded) {
    transform: rotate(-90deg);
  }

  .gmenu .badge {
    height: 18px;
    min-width: 18px;
    font-size: 11px;
  }

  .gmenu .grow {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .empty {
    padding: 8px 10px;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .entry {
    display: flex;
    align-items: center;
  }

  .entry > button[role='menuitem'] {
    flex: 1;
    min-width: 0;
  }

  .pin {
    flex: none;
    width: 30px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .pin:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .pin svg,
  .pin :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .badge.pulls {
    gap: 4px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--accent-soft);
  }

  .badge.pulls svg,
  .badge.pulls :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
  }

  .badge.done {
    gap: 3px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--ok);
    color: var(--ok);
  }

  .badge.done.own {
    background: var(--ok-bg);
  }

  .badge.done.faded {
    opacity: 0.55;
  }

  .badge.done svg,
  .badge.done :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .badge.error {
    padding: 0 5px;
    background: var(--err);
    color: var(--err-ink);
    font-weight: 800;
  }

  .menu .badge {
    margin-right: 0;
  }

  .more {
    padding: 0 8px 0 10px;
    gap: 6px;
    background: var(--surface-5);
    color: var(--text-strong);
    font-weight: 600;
  }

  .add {
    width: 30px;
    height: 30px;
    border-radius: 4px;
    color: var(--text-muted);
    font-size: 16px;
  }

  .add:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .end {
    justify-self: end;
    align-self: stretch;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .win {
    width: 24px;
    height: 24px;
    border-radius: 4px;
    background: var(--surface-2);
    color: #c7bcb4;
    display: grid;
    place-items: center;
  }

  .win:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .measure {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    display: flex;
  }
</style>

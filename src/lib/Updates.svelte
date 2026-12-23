<script lang="ts">
  import { getVersion } from '@tauri-apps/api/app'
  import { invoke } from '@tauri-apps/api/core'
  import { tick, untrack } from 'svelte'
  import Dialog from './Dialog.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import SquadronLogo from './SquadronLogo.svelte'
  import Icon from './Icon.svelte'
  import Markdown from './Markdown.svelte'
  import { date, errorText, list, locale, number, t } from './i18n/index.svelte'
  import { newer, originOf, releasesOf, updatesOf, type CatalogEntry, type Extension, type Release as Notes } from './extensions'
  import { catalog, extensions, install, newAccess } from './extensions.svelte'
  import { nameOf } from './extension-pages.svelte'
  import { checkNow, claude, claudeNewer, install as installSquadron, ownReleases, releasesIn, update, updateClaude, type Release } from './update.svelte'
  import { dictation, updateModel } from './dictation.svelte'
  import { dragRegion } from './titlebar'
  import { phaseOf, type State } from './updates'

  let { onclose }: { onclose: () => void } = $props()

  type Row = { e: Extension; entry: CatalogEntry; from: string; asking: string[] }
  type Item = {
    id: string
    name: string
    state: State
    from: string
    to?: string
    percent?: number | null
    note?: string
    asks?: boolean
    extension?: Extension
    releases: (Release & { of?: Extension })[]
    run?: () => Promise<unknown>
  }

  const collect = (): Row[] =>
    updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes).flatMap((entry) => {
      const e = extensions.list.find((x) => x.id === entry.id && !x.linked)
      if (!e?.manifest) return []
      return [{ e, entry, from: e.manifest.version, asking: newAccess(e, entry) }]
    })

  let rows = $state.raw<Row[]>([])
  let steps = $state<Record<string, { state: 'busy' | 'done' | 'error'; error?: string }>>({})
  let queue = $state<string[]>([])
  let running = $state('')
  let reading = $state('')
  let version = $state('')
  let squadronLog = $state.raw<Release[]>([])
  let claudeLog = $state.raw<Release[]>([])
  let rowsBox = $state<HTMLElement>()
  let back = $state<HTMLButtonElement>()

  getVersion()
    .then((v) => (version = v))
    .catch(() => {})

  $effect(() => {
    if (update.checking) return
    untrack(() => {
      rows = collect()
      if (!running) steps = {}
    })
  })

  $effect(() => {
    const found = update.found
    if (!found) return
    invoke<string>('squadron_changelog', { version: found.version, locale: locale() })
      .then((text) => (squadronLog = releasesIn(text).filter((r) => newer(r.name, found.currentVersion) && !newer(r.name, found.version))))
      .catch(() => {})
  })

  $effect(() => {
    if (update.checking || !claude.current) return
    invoke<string>('claude_changelog')
      .then((text) => (claudeLog = releasesIn(text)))
      .catch(() => {})
  })

  const day = (at: string | null | undefined) => (at ? date(new Date(at), { month: 'short', day: 'numeric' }) : '')
  const toRelease = (r: Notes): Release => ({ name: r.version, date: r.date, text: (r.notes[locale()] ?? r.notes.en).map((l) => `- ${l}`).join('\n') })
  const noAnswer = (missed: boolean, text: string) => (missed ? { state: 'missed' as const, note: text } : { state: 'current' as const })

  const installed = $derived(extensions.list.filter((e) => e.manifest && !e.linked))

  const squadronItem = $derived.by((): Item => {
    const found = update.found
    const base = { id: 'squadron', name: 'Squadron', from: found?.currentVersion ?? version, to: found?.version, run: installSquadron }
    const releases = !found ? ownReleases().filter((r) => r.name === version) : squadronLog.length ? squadronLog : found.body ? [{ name: found.version, date: '', text: found.body }] : []
    if (update.progress !== null || running === 'squadron') return { ...base, releases, state: 'busy', percent: update.progress }
    if (queue.includes('squadron')) return { ...base, releases, state: 'wait' }
    if (update.pending.squadron) return { ...base, to: undefined, releases, state: 'checking' }
    if (found && update.error) return { ...base, releases, state: 'error', note: update.error }
    if (found) return { ...base, releases, state: 'found' }
    return { ...base, releases, ...noAnswer(update.missed.squadron, t('settings.updateFailedTitle')) }
  })

  const claudeItem = $derived.by((): Item => {
    const done = claude.status === 'done' && !claudeNewer()
    const from = done ? claude.from : claude.current
    const since = claudeLog.filter((r) => newer(r.name, from) && !newer(r.name, claude.latest))
    const releases = done || claudeNewer() ? since : claudeLog.filter((r) => r.name === claude.current)
    const base = { id: 'claude', name: 'Claude Code', from, to: done ? claude.current : claude.latest, releases, run: updateClaude }
    if (claude.status === 'busy') return { ...base, state: 'busy' }
    if (queue.includes('claude')) return { ...base, state: 'wait' }
    if (update.pending.claude) return { ...base, to: undefined, state: 'checking' }
    if (claude.status === 'error') return { ...base, state: 'error', note: claude.error }
    if (done) return { ...base, state: 'done', note: t('extensions.claudeStays', { version: from }) }
    if (claudeNewer()) return { ...base, state: 'found' }
    return { ...base, ...noAnswer(update.missed.claude, t('extensions.latestMissed')) }
  })

  const speechItem = $derived.by((): Item => {
    const { newer: model, download, updating } = dictation
    const base = { id: 'speech', name: t('dictation.speechModel'), from: day(model?.from ?? dictation.model?.date), to: day(model?.date ?? dictation.model?.date), releases: [], run: updateModel }
    const loaded = !!download && download.total > 0 && download.done >= download.total
    if (updating === 'busy')
      return { ...base, state: 'busy', percent: loaded || !download?.total ? null : download.done / download.total, note: loaded ? t('dictation.updateTesting') : undefined }
    if (queue.includes('speech')) return { ...base, state: 'wait' }
    if (update.pending.speech) return { ...base, to: undefined, state: 'checking' }
    if (updating === 'error') return { ...base, state: 'error', note: dictation.updateError ? t('dictation.updateError', { error: dictation.updateError }) : t('dictation.updateFailed') }
    if (updating === 'done') return { ...base, state: 'done' }
    if (model) return { ...base, state: 'found', note: t('extensions.speechSize', { size: Math.round(model.bytes / 1e6) }) }
    return { ...base, ...noAnswer(update.missed.speech, t('extensions.latestMissed')) }
  })

  const rowItem = (row: Row): Item => {
    const { e, entry, from, asking } = row
    const step = steps[e.id]
    const since = releasesOf(entry, from)
    return {
      id: e.id,
      name: nameOf(e),
      extension: e,
      from,
      to: entry.version,
      releases: (since.length ? since : (entry.changelog ?? []).filter((r) => r.version === entry.version)).map(toRelease),
      run: () => one(row),
      state: step?.state ?? (queue.includes(e.id) ? 'wait' : 'found'),
      note: step ? step.error : asking.length ? t('extensions.willAsk', { list: list(asking) }) : undefined,
      asks: !step,
    }
  }

  const extensionsItem = $derived.by((): Item => {
    const found = update.checking && !update.pending.catalog && !catalog.error ? collect().length : 0
    const latest = installed.flatMap((of) => {
      const entry = catalog.entries?.find((c) => c.id === of.id && c.source === originOf(extensions.origins, c.id))
      const notes = entry?.changelog?.find((r) => r.version === of.manifest?.version)
      return notes ? [{ ...toRelease(notes), of }] : []
    })
    const base = { id: 'extensions', name: t('settings.tabExtensions'), from: t('extensions.installedCount', { count: installed.length }), releases: latest }
    if (update.pending.catalog) return { ...base, state: 'checking' }
    if (found) return { ...base, from: t('extensions.extensionsFound', { count: found }), state: 'found' }
    return { ...base, ...noAnswer(!!catalog.error, t('extensions.catalogError', { error: catalog.error })) }
  })

  const items = $derived.by(() => {
    const updates = update.checking ? [] : rows.map(rowItem)
    const all = [
      squadronItem,
      ...(claude.current || update.pending.claude ? [claudeItem] : []),
      ...updates,
      ...(installed.length && (!updates.length || catalog.error) ? [extensionsItem] : []),
      ...(dictation.model?.ready ? [speechItem] : []),
    ]
    const active = all.filter((i) => i.state !== 'current')
    return update.checking || !active.length || active.some((i) => i.state === 'missed') ? all : active
  })

  const phase = $derived(phaseOf(items, update.checking))
  const busy = $derived(!!running || items.some((i) => i.state === 'busy'))
  const foundItems = $derived(items.filter((i) => i.state === 'found' && i.run))
  const open = $derived(items.find((i) => i.id === reading && i.releases.length))
  const percent = (value: number) => number(value, { style: 'percent', maximumFractionDigits: 0 })

  const look = $derived(phase.kind === 'current' ? 'ok' : phase.kind === 'failed' || phase.kind === 'missed' ? 'bad' : ['checking', 'one', 'many', 'restarting'].includes(phase.kind) ? 'busy' : '')

  const said = $derived.by((): { title: string; sub?: string } => {
    switch (phase.kind) {
      case 'checking':
        return { title: t('extensions.checkingTitle'), sub: t('extensions.checkingGoesOn') }
      case 'restarting':
        return { title: t('extensions.restarting'), sub: `Squadron ${squadronItem.to ?? ''}` }
      case 'downloading':
        return { title: `Squadron ${squadronItem.to ?? ''}`, sub: t('extensions.restartsOnceDownloaded') }
      case 'one':
        return { title: t('extensions.updatingOne', { name: items.find((i) => i.id === phase.id)?.name ?? '' }) }
      case 'many':
        return { title: t('extensions.updatingMany', { at: phase.at, count: phase.count }), sub: phase.restarts ? t('extensions.restartsAtEnd') : undefined }
      case 'failed':
        return { title: t('extensions.updatesFailed', { count: phase.failed }), sub: phase.done && !phase.found ? t('extensions.othersInstalled', { count: phase.done }) : undefined }
      case 'found':
        return { title: t('extensions.updatesFound', { count: phase.found }), sub: t(phase.restarts ? 'extensions.restartsAtEnd' : 'extensions.nothingRestarts') }
      case 'missed':
        return { title: t('extensions.checkMissed'), sub: t('extensions.checkConnection') }
      case 'current':
        return { title: t('shell.allUpToDate'), sub: phase.done ? t('extensions.updatesInstalled', { count: phase.done }) : t('extensions.checkedNow') }
    }
  })

  async function one(row: Row) {
    steps[row.e.id] = { state: 'busy' }
    try {
      await install(row.entry)
      steps[row.e.id] = { state: 'done' }
    } catch (err) {
      steps[row.e.id] = { state: 'error', error: errorText(err) }
    }
  }

  const rank = (i: Item) => ['claude', 'speech', 'squadron'].indexOf(i.id)

  async function run(targets: Item[]) {
    if (busy) return
    reading = ''
    const ordered = [...targets].sort((a, b) => rank(a) - rank(b))
    queue = ordered.map((i) => i.id)
    try {
      for (const item of ordered) {
        running = item.id
        queue = queue.filter((id) => id !== item.id)
        await item.run?.()
      }
    } finally {
      running = ''
      queue = []
    }
  }

  async function read(id: string) {
    reading = id
    await tick()
    back?.focus()
  }

  async function leave() {
    const id = reading
    reading = ''
    await tick()
    rowsBox?.querySelector<HTMLElement>(`[data-open="${CSS.escape(id)}"]`)?.focus()
  }
</script>

{#snippet mark(item: Item)}
  <span class="mark" aria-hidden="true">
    {#if item.extension}<ExtensionLogo id={item.id} name={item.name} logo={item.extension.logo} size={20} />
    {:else if item.id === 'squadron'}<SquadronLogo size={18} />
    {:else}<Icon name={item.id === 'claude' ? 'terminal' : item.id === 'speech' ? 'mic' : 'grid'} size={18} />{/if}
  </span>
{/snippet}

{#snippet versions(item: Item)}
  <span class="version">
    {#if item.state === 'busy' && item.percent != null && item.percent < 1}<b>{percent(item.percent)}</b>
    {:else if item.state === 'done'}<b>{item.to}</b>
    {:else if item.to && item.to !== item.from && item.state !== 'current' && item.state !== 'missed'}{item.from}{' → '}<b>{item.to}</b>
    {:else}{item.from}{/if}
  </span>
{/snippet}

{#snippet close()}<button class="square" aria-label={t('settings.closeDialog')} onclick={onclose}>×</button>{/snippet}

<Dialog title={t('extensions.updatesTitle')} width={640} bare {onclose}>
  <div class="window">
    <div class="side">
      <span class="ring {look}" aria-hidden="true">
        {#if look === 'ok'}<Icon name="check" size={30} />
        {:else if look === 'bad'}<Icon name="warning" size={26} />
        {:else}<SquadronLogo size={26} busy={look === 'busy'} progress={phase.kind === 'downloading' ? phase.percent : undefined} />{/if}
      </span>
      <div class="said" role="status">
        <h2>{said.title}</h2>
        {#if said.sub}<p>{said.sub}</p>{/if}
      </div>
      {#if phase.kind === 'missed'}
        <button class="btn btn-primary" onclick={checkNow}>{t('extensions.checkAgain')}</button>
      {:else if (phase.kind === 'found' || phase.kind === 'failed') && foundItems.length}
        <button class="btn btn-primary" disabled={busy} onclick={() => run(foundItems)}>
          {t(phase.restarts ? 'extensions.updateAndRestart' : foundItems.length > 1 ? 'extensions.updateAll' : 'extensions.updateNow')}
        </button>
      {/if}
    </div>

    <div class="pane">
      {#if open}
        <div class="bar reading" use:dragRegion>
          <button class="square" bind:this={back} aria-label={t('extensions.backToUpdates')} title={t('extensions.backToUpdates')} onclick={leave}><Icon name="back" size={16} /></button>
          {@render mark(open)}
          <strong>{open.name}</strong>
          {@render versions(open)}
          <span class="grow"></span>
          {#if open.state === 'found' && open.run && !update.checking}
            <button class="btn btn-secondary" disabled={busy} onclick={() => run([open])}>{t('extensions.updateNow')}</button>
          {/if}
          {@render close()}
        </div>
        <div class="reader">
          {#each open.releases as release (`${release.of?.id} ${release.name}`)}
            <div class="release">
              <div class="head">
                {#if release.of}<ExtensionLogo id={release.of.id} name={nameOf(release.of)} logo={release.of.logo} size={16} /><strong>{nameOf(release.of)}</strong>{/if}
                <span class="number">{release.name}</span><span class="date">{release.date}</span>
              </div>
              <Markdown text={release.text} />
            </div>
          {/each}
        </div>
      {:else}
        <div class="bar" use:dragRegion>
          <strong class="grow">{t('extensions.updatesTitle')}</strong>
          {@render close()}
        </div>
        <div class="rows" bind:this={rowsBox}>
          {#each items as item (item.id)}
            {@const wrong = item.state === 'error' || item.state === 'missed'}
            <div class="row" class:reads={item.releases.length}>
              {#if item.releases.length}
                <button class="open" data-open={item.id} aria-label={t('extensions.notesOf', { name: item.name })} onclick={() => read(item.id)}></button>
              {/if}
              {@render mark(item)}
              <span class="what">
                <span class="name">{item.name}</span>
                {#if item.note}<span class="note" class:bad={wrong} class:asks={item.asks} title={wrong ? item.note : undefined}>{item.note}</span>{/if}
              </span>
              {#if !wrong}
                {@render versions(item)}
                <span class="state">
                  {#if item.state === 'checking' || item.state === 'busy'}<span class="spin" aria-hidden="true"></span>
                  {:else if item.state === 'current' || item.state === 'done'}<Icon name="check" size={16} />
                  {:else if item.state === 'found' && item.run && !update.checking}
                    <button class="get" disabled={busy} aria-label={t('extensions.updateOne', { name: item.name })} title={t('extensions.updateOne', { name: item.name })} onclick={() => run([item])}><Icon name="download" size={16} /></button>
                  {/if}
                </span>
              {:else if phase.kind !== 'missed'}
                <button class="btn btn-secondary" disabled={busy || update.checking} onclick={() => (item.state === 'error' ? run([item]) : checkNow())}>{t('common.retry')}</button>
              {/if}
              <span class="turn">{#if item.releases.length}<Icon name="chevron" size={12} />{/if}</span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</Dialog>

<style>
  .window {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    height: 320px;
    overflow: hidden;
    border-radius: 8px;
  }

  .side {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 20px 12px;
    background: var(--bg-sidebar);
    text-align: center;
  }

  .side .btn {
    margin-top: 16px;
    padding: 0 16px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.35;
    color: var(--text-strong);
    text-wrap: balance;
  }

  .said p {
    margin: 2px 0 0;
    color: var(--text-dim);
    font-size: 12.5px;
    text-wrap: balance;
  }

  .ring {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin-bottom: 14px;
    border-radius: 50%;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .ring.busy::before {
    content: '';
    position: absolute;
    inset: -1px;
    border: 2px solid transparent;
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1.1s linear infinite;
  }

  .ring.bad {
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err);
  }

  .ring.ok {
    background: var(--ok-bg);
    box-shadow: inset 0 0 0 1px var(--ok-line);
    color: var(--done);
    animation: seal-in 0.45s cubic-bezier(0.3, 1.5, 0.6, 1) both;
  }

  .ring.ok :global(path) {
    stroke-width: 2.4;
    stroke-dasharray: 22;
    stroke-dashoffset: 22;
    animation: draw 0.4s 0.3s ease-out forwards;
  }

  .ring.ok::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--done);
    opacity: 0;
    animation: halo 0.9s 0.55s ease-out;
  }

  .pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 52px;
    padding: 0 12px 0 20px;
  }

  .bar.reading {
    padding-left: 12px;
  }

  .bar strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-strong);
  }

  .grow {
    flex: 1;
  }

  .bar .btn {
    height: 32px;
    padding: 0 12px;
  }

  .square {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text-2);
  }

  .square:hover {
    background: var(--surface-4);
  }

  .rows {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 8px 8px;
  }

  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 6px 12px;
    border-radius: 4px;
  }

  .row.reads:hover {
    background: var(--surface-1);
  }

  .open {
    position: absolute;
    inset: 0;
    border-radius: 4px;
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    color: var(--text-2);
  }

  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .note {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: 12px;
    line-height: 1.4;
    color: var(--text-dim);
  }

  .note.asks {
    color: var(--accent-soft);
  }

  .note.bad {
    color: var(--err-text);
  }

  .version {
    flex: none;
    font: 12px var(--mono);
    color: var(--text-dim);
  }

  .version b {
    font-weight: 400;
    color: var(--text);
  }

  .state {
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--ok);
  }

  .spin {
    width: 12px;
    height: 12px;
    border: 2px solid var(--surface-5);
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .get {
    position: relative;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 4px;
    background: var(--surface-4);
    color: var(--text);
  }

  .get:hover:not(:disabled) {
    background: var(--surface-5);
  }

  .get:disabled {
    opacity: 0.5;
  }

  .row .btn {
    position: relative;
    height: 28px;
    padding: 0 12px;
    font-size: 12.5px;
  }

  .turn {
    flex: none;
    display: grid;
    width: 12px;
    color: var(--text-dim);
    transform: rotate(-90deg);
  }

  .reader {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 24px 12px 20px;
    font-size: 12.5px;
  }

  .release {
    margin-bottom: 14px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
  }

  .head strong {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
  }

  .number {
    font: 600 12px var(--mono);
    color: var(--text);
  }

  .date {
    color: var(--text-faint);
  }

  .release :global(h3) {
    margin: 8px 0 2px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-dim);
  }

  .release :global(ul) {
    margin: 4px 0 0;
    padding-left: 16px;
    color: var(--text-muted);
  }

  .release :global(li) {
    margin: 0 0 3px;
    line-height: 1.5;
  }

  @keyframes seal-in {
    from {
      opacity: 0;
      transform: scale(0.5);
    }
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  @keyframes halo {
    from {
      opacity: 0.8;
      transform: scale(1);
    }
    to {
      opacity: 0;
      transform: scale(1.8);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ring.busy::before,
    .spin,
    .ring.ok,
    .ring.ok::after {
      animation: none;
    }

    .ring.ok :global(path) {
      stroke-dashoffset: 0;
      animation: none;
    }
  }
</style>

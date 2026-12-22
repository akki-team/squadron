<script lang="ts">
  import { getVersion } from '@tauri-apps/api/app'
  import { invoke } from '@tauri-apps/api/core'
  import { untrack } from 'svelte'
  import Dialog from './Dialog.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import SquadronLogo from './SquadronLogo.svelte'
  import Icon from './Icon.svelte'
  import Markdown from './Markdown.svelte'
  import UpdateAction from './UpdateAction.svelte'
  import { ui } from './actions.svelte'
  import { date, errorText, list, locale, number, t } from './i18n/index.svelte'
  import { newer, ownerOf, releasesOf, updatesOf, type CatalogEntry, type Extension } from './extensions'
  import { catalog, extensions, install, newAccess } from './extensions.svelte'
  import { fromOf, nameOf } from './extension-pages.svelte'
  import { claude, claudeNewer, install as installSquadron, releasesIn, update, updateClaude, type Release } from './update.svelte'
  import { dictation, updateModel } from './dictation.svelte'

  let { onclose }: { onclose: () => void } = $props()

  type Row = { e: Extension; entry: CatalogEntry; from: string; asking: string[] }
  type Step = { status: 'busy' | 'done' | 'error'; error?: string }

  const collect = (): Row[] =>
    updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes).flatMap((entry) => {
      const e = extensions.list.find((x) => x.id === entry.id && !x.linked)
      if (!e?.manifest) return []
      return [{ e, entry, from: e.manifest.version, asking: newAccess(e, entry) }]
    })

  let rows = $state.raw<Row[]>(untrack(() => (update.checking ? [] : collect())))

  $effect(() => {
    if (!update.checking) untrack(() => (rows = collect()))
  })

  const found = $derived(update.pending.catalog ? 0 : updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes).length)

  let steps = $state<Record<string, Step>>({})
  let open = $state<string | null>(null)
  let version = $state('')

  getVersion()
    .then((v) => (version = v))
    .catch(() => {})

  const squadron = $derived(update.found)
  let since = $state<Release[]>([])

  $effect(() => {
    const found = squadron
    if (!found) return
    invoke<string>('squadron_changelog', { version: found.version, locale: locale() })
      .then((text) => (since = releasesIn(text).filter((r) => newer(r.name, found.currentVersion) && !newer(r.name, found.version))))
      .catch(() => {})
  })
  const claudeShown = $derived(claudeNewer() || claude.status === 'done')
  const claudeLeft = $derived(claudeNewer() && claude.status !== 'busy')
  let claudeNotes = $state<Release[]>([])

  $effect(() => {
    const { current, latest } = claude
    if (!claudeNewer()) return
    invoke<string>('claude_changelog')
      .then((text) => (claudeNotes = releasesIn(text).filter((r) => newer(r.name, current) && !newer(r.name, latest))))
      .catch(() => {})
  })
  const installed = $derived(extensions.list.filter((e) => e.manifest && !e.linked))
  const model = $derived(dictation.newer)
  const modelShown = $derived(!!model || dictation.updating === 'done')
  const modelLeft = $derived(!!dictation.newer && dictation.updating !== 'busy')
  const checkingModel = $derived(!!dictation.download && dictation.download.total > 0 && dictation.download.done >= dictation.download.total)
  const day = (at: string) => date(new Date(at), { month: 'short', day: 'numeric' })
  const done = $derived(!rows.length && !squadron && !claudeShown && !modelShown && !catalog.error)
  const known = $derived(!import.meta.env.DEV && !!version)
  const summary = $derived(
    known && claude.current
      ? t('extensions.allUpToDateClaude', { version, claude: claude.current, count: installed.length })
      : known
        ? t('extensions.allUpToDate', { version, count: installed.length })
        : t('extensions.noUpdates', { count: installed.length }),
  )
  const shown = $derived(installed.slice(0, 7))
  const hidden = $derived(installed.slice(7))
  const busy = $derived(update.progress !== null || dictation.updating === 'busy' || claude.status === 'busy' || Object.values(steps).some((s) => s.status === 'busy'))
  const left = $derived(rows.filter((r) => steps[r.e.id]?.status !== 'done'))
  const asking = $derived(left.filter((r) => r.asking.length))

  async function one(row: Row) {
    steps[row.e.id] = { status: 'busy' }
    try {
      await install(row.entry)
      steps[row.e.id] = { status: 'done' }
    } catch (err) {
      steps[row.e.id] = { status: 'error', error: errorText(err) }
    }
  }

  async function all() {
    for (const row of left) await one(row)
    if (claudeLeft) await updateClaude()
    if (modelLeft) await updateModel()
    if (squadron) await installSquadron()
  }

  const notes = (row: Row) => releasesOf(row.entry, row.from)

  const lines = (notes: Record<string, string[]>) => (notes[locale()] ?? notes.en).map((l) => `- ${l}`).join('\n')

  function manage() {
    onclose()
    ui.settings = 'discover'
  }
</script>

{#snippet withVersion(text: string, version: string)}
  {@const [before, after] = text.split(version)}
  {before}<span class="mono">{version}</span>{after}
{/snippet}

{#snippet withVersions(text: string, versions: string[])}
  {#each text.split(new RegExp(`(${versions.map((v) => v.replaceAll('.', '\\.')).join('|')})`)) as part, i (i)}{#if i % 2}<span class="mono">{part}</span>{:else}{part}{/if}{/each}
{/snippet}

{#snippet tick()}<span class="tick"><Icon name="check" size={9} /></span>{/snippet}

<Dialog title={t('extensions.updatesTitle')} width={600} {onclose}>
  {#if update.checking}
    <div class="hero">
      <span class="radar" aria-hidden="true"><SquadronLogo size={26} busy /></span>
      <h2>{t('extensions.checkingTitle')}</h2>
      <p class="summary">
        {#if version && claude.current}
          {@render withVersions(t('extensions.checkingSummaryClaude', { version, claude: claude.current, count: installed.length }), [version, claude.current])}
        {:else if version}
          {@const text = t('extensions.checkingSummary', { version, count: installed.length })}
          {@render withVersion(text, version)}
        {/if}
      </p>
      <div class="steps">
        <div class="step">
          <span class="name">Squadron</span>
          {#if update.pending.squadron}
            <span class="state">{t('extensions.checkingSquadron')}</span><span class="spin" aria-hidden="true"></span>
          {:else if squadron}
            <span class="state found">{t('extensions.squadronAvailable', { version: squadron.version })}</span><span class="ok"><Icon name="check" /></span>
          {:else}
            <span class="state">{t('extensions.stepUpToDate')}</span><span class="ok"><Icon name="check" /></span>
          {/if}
        </div>
        <div class="step">
          <span class="name">{t('settings.tabExtensions')}</span>
          {#if update.pending.catalog}
            <span class="state">{t('extensions.checkingCatalog')}</span><span class="spin" aria-hidden="true"></span>
          {:else if catalog.error}
            <span class="state bad" title={catalog.error}>{catalog.error}</span>
          {:else if found}
            <span class="state found">{t('extensions.extensionsFound', { count: found })}</span><span class="ok"><Icon name="check" /></span>
          {:else}
            <span class="state">{t('extensions.extensionsUpToDate')}</span><span class="ok"><Icon name="check" /></span>
          {/if}
        </div>
        <div class="step">
          <span class="name">Claude Code</span>
          {#if update.pending.claude}
            <span class="state">{t('extensions.checkingClaude')}</span><span class="spin" aria-hidden="true"></span>
          {:else if claudeNewer()}
            <span class="state found">{t('extensions.squadronAvailable', { version: claude.latest })}</span><span class="ok"><Icon name="check" /></span>
          {:else}
            <span class="state">{t('extensions.stepUpToDate')}</span><span class="ok"><Icon name="check" /></span>
          {/if}
        </div>
        {#if dictation.model?.ready}
          <div class="step">
            <span class="name">{t('dictation.speechModel')}</span>
            {#if update.pending.speech}
              <span class="state">{t('extensions.checkingSpeech')}</span><span class="spin" aria-hidden="true"></span>
            {:else if model}
              <span class="state found">{t('extensions.speechAvailable')}</span><span class="ok"><Icon name="check" /></span>
            {:else}
              <span class="state">{t('extensions.stepUpToDate')}</span><span class="ok"><Icon name="check" /></span>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  {:else if done}
    <div class="hero">
      <span class="seal"><Icon name="check" size={30} /></span>
      <h2>{t('extensions.upToDate')}</h2>
      <p class="summary">
        {#if known}
          {@render withVersions(summary, claude.current ? [version, claude.current] : [version])}
        {:else}
          {summary}
        {/if}
      </p>
      {#if known || claude.current || shown.length}
        <div class="crew">
          {#if known}
            <span style:--i={0} title="Squadron {version}"><span class="brand" aria-hidden="true"><SquadronLogo size={18} /></span>{@render tick()}</span>
          {/if}
          {#if claude.current}
            <span style:--i={1} title="Claude Code {claude.current}"><span class="brand" aria-hidden="true"><Icon name="terminal" size={15} /></span>{@render tick()}</span>
          {/if}
          {#each shown as e, i (e.id)}
            <span style:--i={i + 2} title="{nameOf(e)} {e.manifest?.version}"><ExtensionLogo id={e.id} name={nameOf(e)} logo={e.logo} size={30} />{@render tick()}</span>
          {/each}
          {#if hidden.length}
            <span class="more" style:--i={shown.length + 2} title={list(hidden.map(nameOf))}>+{hidden.length}</span>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <p class="intro">
      {#if rows.length || squadron || claudeShown || modelShown}
        {t('extensions.updatesIntro', { count: rows.length + (squadron ? 1 : 0) + (claudeShown ? 1 : 0) + (modelShown ? 1 : 0) })}
      {:else}
        {t('extensions.catalogError', { error: catalog.error })}
      {/if}
    </p>
    {#if catalog.error && (rows.length || squadron)}<p class="intro bad">{t('extensions.catalogError', { error: catalog.error })}</p>{/if}
    <div class="list">
      {#if squadron}
        {#if rows.length || claudeShown}<span class="group">Squadron</span>{/if}
        <div class="row">
          <span class="brand" aria-hidden="true"><SquadronLogo size={20} /></span>
          <span class="what">
            <span class="l1">
              <strong>Squadron</strong>
              <span class="version">{squadron.currentVersion}{' → '}<b>{squadron.version}</b></span>
            </span>
            {#if update.error}
              <small class="bad">{update.error}</small>
            {:else}
              <small>
                {#if since.length > 1}
                  {@render withVersion(t('extensions.squadronRestartsSince', { count: since.length, version: squadron.currentVersion }), squadron.currentVersion)}
                {:else}
                  {t('extensions.squadronRestarts')}
                {/if}
              </small>
            {/if}
          </span>
          {#if update.progress !== null}
            <UpdateAction kind="busy" label={number(update.progress, { style: 'percent', maximumFractionDigits: 0 })} />
          {:else if update.error}
            <UpdateAction kind="retry" label={t('common.retry')} disabled={busy} onclick={installSquadron} />
          {:else}
            <UpdateAction kind="go" label={t('extensions.updateNow')} disabled={busy} onclick={installSquadron} />
          {/if}
        </div>
        {#if since.length || squadron.body}
          <span class="group">{@render withVersion(t('extensions.squadronSince', { version: squadron.currentVersion }), squadron.currentVersion)}</span>
          <div class="since">
            {#each since as release (release.name)}
              <div class="release">
                <div class="head"><span class="mono">{release.name}</span><span class="date">{release.date}</span></div>
                <Markdown text={release.text} />
              </div>
            {:else}
              <Markdown text={squadron.body ?? ''} />
            {/each}
          </div>
        {/if}
      {/if}
      {#if claudeShown}
        {#if squadron || rows.length || modelShown}<span class="group">Claude Code</span>{/if}
        <div class="row" class:joined={open === '#claude'}>
          <span class="brand" aria-hidden="true"><Icon name="terminal" size={16} /></span>
          <span class="what">
            <span class="l1">
              <strong>Claude Code</strong>
              <span class="version">{#if claude.status === 'done'}<b>{claude.current}</b>{:else}{claude.current}{' → '}<b>{claude.latest}</b>{/if}</span>
            </span>
            {#if claude.status === 'error'}
              <small class="bad">{claude.error}</small>
            {:else if claude.status === 'done'}
              <small>{@render withVersions(t('extensions.claudeUpdated', { version: claude.current }), [claude.current])}</small>
            {:else}
              <small>{@render withVersions(t('extensions.claudeKeeps', { version: claude.current }), [claude.current])}</small>
            {/if}
          </span>
          {#if claudeNotes.length}
            <button class="log" aria-expanded={open === '#claude'} onclick={() => (open = open === '#claude' ? null : '#claude')}>{t('extensions.whatsNew')}</button>
          {/if}
          {#if claude.status === 'busy'}
            <UpdateAction kind="busy" label={t('extensions.updating')} />
          {:else if claude.status === 'done'}
            <UpdateAction kind="done" label={t('extensions.updated')} />
          {:else if claude.status === 'error'}
            <UpdateAction kind="retry" label={t('common.retry')} disabled={busy} onclick={updateClaude} />
          {:else}
            <UpdateAction kind="go" label={t('extensions.updateNow')} disabled={busy} onclick={updateClaude} />
          {/if}
        </div>
        {#if open === '#claude'}
          <div class="notes">
            {#each claudeNotes as release (release.name)}
              <div class="release">
                <div class="head"><span class="mono">{release.name}</span></div>
                <Markdown text={release.text} />
              </div>
            {/each}
          </div>
        {/if}
      {/if}
      {#if rows.length && (squadron || claudeShown)}<span class="group">{t('settings.tabExtensions')}</span>{/if}
      {#each rows as row (row.e.id)}
        {@const step = steps[row.e.id]}
        {@const releases = notes(row)}
        <div class="row" class:joined={open === row.e.id}>
          <ExtensionLogo id={row.e.id} name={nameOf(row.e)} logo={row.e.logo} />
          <span class="what">
            <span class="l1">
              <strong>{nameOf(row.e)}</strong>
              <span class="version">{#if row.from === row.entry.version}<b>{row.from}</b>{:else}{row.from}{' → '}<b>{row.entry.version}</b>{/if}</span>
              <span class="pill {fromOf(row.e)}">{fromOf(row.e) === 'official' ? `✓ ${t('extensions.official')}` : `⇄ ${t('extensions.imported', { owner: ownerOf(row.entry.source) })}`}</span>
            </span>
            {#if step?.status === 'error'}
              <small class="bad">{step.error}</small>
            {:else if row.asking.length && step?.status !== 'done'}
              <small class="asks">{t('extensions.willAsk', { list: list(row.asking) })}</small>
            {/if}
          </span>
          {#if releases.length}
            <button class="log" aria-expanded={open === row.e.id} onclick={() => (open = open === row.e.id ? null : row.e.id)}>{t('extensions.whatsNew')}</button>
          {/if}
          {#if step?.status === 'busy'}
            <UpdateAction kind="busy" label={t('extensions.updating')} />
          {:else if step?.status === 'done'}
            <UpdateAction kind="done" label={t('extensions.updated')} />
          {:else if step?.status === 'error'}
            <UpdateAction kind="retry" label={t('common.retry')} disabled={busy} onclick={() => one(row)} />
          {:else}
            <UpdateAction kind="go" label={t('extensions.updateNow')} disabled={busy} onclick={() => one(row)} />
          {/if}
        </div>
        {#if open === row.e.id}
          <div class="notes">
            {#each releases as release (release.version)}
              <div class="release">
                <div class="head"><span class="mono">{release.version}</span><span class="date">{release.date}</span></div>
                <Markdown text={lines(release.notes)} />
              </div>
            {/each}
          </div>
        {/if}
      {/each}
      {#if modelShown}
        {#if rows.length || squadron || claudeShown}<span class="group">{t('dictation.speechModel')}</span>{/if}
        <div class="row">
          <span class="brand speech" aria-hidden="true"><Icon name="mic" /></span>
          <span class="what">
            <span class="l1">
              <strong>Parakeet TDT 0.6B v3</strong>
              {#if model}<span class="version">{day(model.from)}{' → '}<b>{day(model.date)}</b></span>{/if}
            </span>
            {#if dictation.updating === 'error'}
              <small class="bad">{dictation.updateError ? t('dictation.updateError', { error: dictation.updateError }) : t('dictation.updateFailed')}</small>
            {:else if dictation.updating === 'busy'}
              <small>{checkingModel ? t('dictation.updateTesting') : t('dictation.updateDownloading')}</small>
            {:else if dictation.updating === 'done'}
              <small>{t('dictation.updateDone')}</small>
            {:else if model}
              <small>{t('dictation.newerSize', { size: Math.round(model.bytes / 1e6) })}</small>
            {/if}
          </span>
          {#if dictation.updating === 'busy' && dictation.download && !checkingModel}
            <UpdateAction kind="busy" label={number(dictation.download.total ? dictation.download.done / dictation.download.total : 0, { style: 'percent', maximumFractionDigits: 0 })} />
          {:else if dictation.updating === 'busy'}
            <UpdateAction kind="busy" label={t('dictation.updateChecking')} />
          {:else if dictation.updating === 'done'}
            <UpdateAction kind="done" label={t('extensions.updated')} />
          {:else if dictation.updating === 'error'}
            <UpdateAction kind="retry" label={t('common.retry')} disabled={busy} onclick={updateModel} />
          {:else}
            <UpdateAction kind="go" label={t('extensions.updateNow')} disabled={busy} onclick={updateModel} />
          {/if}
        </div>
      {/if}
    </div>
  {/if}
  {#if asking.length}
    <p class="note">{t('extensions.newAccessNote', { count: asking.length, list: list(asking.map((r) => nameOf(r.e))) })}</p>
  {/if}
  <footer>
    {#if update.checking}
      <span class="hint">{t('extensions.checkingGoesOn')}</span>
      <span class="grow"></span>
      <button class="btn btn-secondary" onclick={onclose}>{t('common.close')}</button>
    {:else}
      <button class="btn btn-ghost manage" onclick={manage}><Icon name="grid" />{t('extensions.manageTitle')}</button>
      <span class="grow"></span>
      <button class="btn btn-secondary" onclick={onclose}>{t('common.close')}</button>
      {#if left.length || squadron || claudeLeft || modelLeft}
        <button class="btn btn-primary" disabled={busy} onclick={all}>{squadron ? t('extensions.updateAllRestart') : t('extensions.updateAll')}</button>
      {/if}
    {/if}
  </footer>
</Dialog>

<style>
  .intro {
    margin: 0;
    padding: 0 22px;
    color: var(--text-dim);
    font-size: 13px;
  }

  .intro.bad {
    margin-top: 6px;
    color: var(--err-text);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: min(520px, calc(100vh - 300px));
    overflow-y: auto;
    padding: 14px 22px 18px;
  }

  .group {
    margin: 10px 0 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .group:first-child {
    margin-top: 0;
  }

  .brand {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 7px;
    background: var(--surface-3);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 12px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .row.joined {
    border-radius: 6px 6px 0 0;
  }

  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .l1 {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .l1 strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-strong);
    font-weight: 600;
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

  .what small {
    color: var(--text-dim);
    font-size: 12px;
  }

  .what small.asks {
    color: var(--accent-soft);
  }

  .what small.bad {
    color: var(--err-text);
  }

  .pill {
    flex: none;
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }

  .pill.official {
    background: var(--ok-bg);
    box-shadow: inset 0 0 0 1px var(--ok-line);
    color: var(--ok);
  }

  .pill.imported {
    background: var(--option-off);
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--accent-soft);
  }

  .log {
    flex: none;
    height: 30px;
    padding: 0 10px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-2);
    font-size: 12.5px;
  }

  .log:hover,
  .log[aria-expanded='true'] {
    background: var(--surface-3);
    color: var(--text);
  }

  .spin {
    width: 12px;
    height: 12px;
    border: 2px solid var(--surface-5);
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .notes {
    margin-top: -4px;
    padding: 12px 14px 4px 58px;
    border-radius: 0 0 6px 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
    font-size: 12.5px;
  }

  .release + .release {
    margin-top: 10px;
  }

  .group .mono,
  .what small .mono {
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
    color: var(--text-2);
  }

  .since {
    max-height: 360px;
    overflow-y: auto;
    padding: 12px 14px 4px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
    font-size: 12.5px;
  }

  .since .release + .release {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }

  .since :global(h3) {
    margin: 8px 0 2px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-dim);
  }

  .since :global(ul) {
    margin: 2px 0 8px;
    padding-left: 16px;
    color: var(--text-muted);
  }

  .since :global(li) {
    margin: 0 0 3px;
    line-height: 1.5;
  }

  .release .head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
  }

  .release .mono {
    font-family: var(--mono);
    font-weight: 600;
    color: var(--text);
  }

  .release .date {
    color: var(--text-faint);
  }

  .release :global(ul) {
    margin: 4px 0 8px;
    padding-left: 16px;
    color: var(--text-muted);
  }

  .note {
    margin: 0 22px 20px;
    padding: 10px 12px;
    border-radius: 6px;
    background: var(--wait-note);
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--wait-muted);
    font-size: 12.5px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 16px 22px 20px;
    border-top: 1px solid var(--border);
  }

  .grow {
    flex: 1;
  }

  .manage:hover {
    background: var(--surface-3);
    color: var(--text);
  }

  footer .btn {
    height: 38px;
    padding: 0 16px;
  }

  .radar {
    position: relative;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin-bottom: 16px;
    border-radius: 50%;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .radar::before {
    content: '';
    position: absolute;
    inset: -1px;
    border: 2px solid transparent;
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1.1s linear infinite;
  }

  .steps {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    max-width: 420px;
    margin-top: 18px;
    text-align: left;
  }

  .step {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    padding: 0 12px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
    font-size: 12.5px;
  }

  .step .name {
    flex: none;
    font-weight: 600;
  }

  .step .state {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-dim);
  }

  .step .state.found {
    color: var(--text);
  }

  .step .state.bad {
    color: var(--err-text);
  }

  .step .ok {
    display: flex;
    color: var(--ok);
  }

  .hint {
    color: var(--text-faint);
    font-size: 12px;
  }

  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 18px 22px 26px;
    text-align: center;
  }

  .seal {
    position: relative;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin-bottom: 16px;
    border-radius: 50%;
    background: var(--ok-bg);
    box-shadow: inset 0 0 0 1px var(--ok-line);
    color: var(--done);
    animation: seal-in 0.45s cubic-bezier(0.3, 1.5, 0.6, 1) both;
  }

  .seal :global(path) {
    stroke-width: 2.4;
    stroke-dasharray: 22;
    stroke-dashoffset: 22;
    animation: draw 0.4s 0.3s ease-out forwards;
  }

  .seal::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--done);
    opacity: 0;
    animation: halo 0.9s 0.55s ease-out;
  }

  .hero h2 {
    margin: 0 0 4px;
    font-size: 16px;
    font-weight: 700;
    color: var(--text-strong);
  }

  .summary {
    margin: 0;
    color: var(--text-dim);
    font-size: 12.5px;
  }

  .summary .mono {
    font-size: 12px;
    color: var(--text-2);
  }

  .crew {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 18px;
  }

  .crew > span {
    position: relative;
    display: flex;
    animation: rise 0.35s cubic-bezier(0.3, 1.4, 0.6, 1) both;
    animation-delay: calc(0.6s + var(--i) * 70ms);
  }

  .crew .brand {
    width: 30px;
    height: 30px;
    border-radius: 6px;
  }

  .more {
    align-items: center;
    height: 30px;
    padding: 0 8px;
    border-radius: 6px;
    background: var(--surface-3);
    color: var(--text-2);
    font: 11.5px var(--mono);
  }

  .tick {
    position: absolute;
    right: -4px;
    bottom: -4px;
    display: grid;
    place-items: center;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--done);
    box-shadow: 0 0 0 2px var(--bg-main);
    color: var(--ink);
    animation: pop 0.3s cubic-bezier(0.3, 1.6, 0.6, 1) both;
    animation-delay: calc(0.8s + var(--i) * 70ms);
  }

  .tick :global(path) {
    stroke-width: 3.4;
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

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.4);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .radar::before,
    .spin,
    .seal,
    .seal::after,
    .crew > span,
    .tick {
      animation: none;
    }

    .seal :global(path) {
      animation: none;
      stroke-dashoffset: 0;
    }
  }
</style>

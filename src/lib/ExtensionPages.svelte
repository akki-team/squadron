<script lang="ts">
  import { ui } from './actions.svelte'
  import { text, type Item } from './extensions'
  import { extensionItem, extensions, lastPage, openPage, shownIn } from './extensions.svelte'
  import { locale, t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import { all, hidden, place, sortable, toggle } from './layout-slots.svelte'
  import PageIcon from './PageIcon.svelte'
  import { noticeOf, totalOf, type Notice } from './pages'
  import { pinFull, pinnedPages, togglePin } from './pages.svelte'
  import { projects } from './projects.svelte'
  import { settings } from './settings.svelte'

  let { sample }: { sample?: 'news' | 'quiet' } = $props()

  const SAMPLE: Notice[] = [
    { count: 3, label: '3', tone: 'info', detail: '' },
    { count: 2, label: '2', tone: 'wait', detail: '' },
    { count: 1, label: '1', tone: 'info', detail: '' },
  ]

  let open = $state(false)
  let editing = $state(false)
  let anchor = $state<HTMLElement>()

  const items = (keys: string[]) => keys.flatMap((key) => extensionItem('header.pages', key) ?? [])
  const keys = $derived(all('header.pages'))
  const listed = $derived(items(keys.filter((key) => !hidden('header.pages', key))))
  const unlisted = $derived(items(keys.filter((key) => hidden('header.pages', key))))

  const notice = (item: Item) => {
    if (!settings.pages_badges || sample === 'quiet') return null
    if (sample) return SAMPLE[listed.findIndex((i) => i.key === item.key)] ?? null
    return shownIn(item.extension, 'pages') ? noticeOf(extensions.shown[item.key]) : null
  }

  const onScreen = (item: Item) => !sample && projects.usage && projects.page === item.key
  const noticed = $derived(listed.filter(notice))
  const pinned = $derived(items(pinnedPages()))
  const unpinned = $derived(listed.filter((i) => !pinned.some((p) => p.key === i.key)))
  const last = $derived(listed.find((i) => i.key === lastPage.key) ?? listed[0])
  const shownLabel = (item: Item) => text(item.label, locale())
  const detail = (item: Item) => notice(item)?.detail || (item.hint ? text(item.hint, locale()) : '')

  function go(item: Item) {
    open = editing = false
    if (!sample) openPage(item.key)
  }

  function press(item: Item) {
    if (onScreen(item)) (open = editing = false), (projects.usage = false), (projects.page = null)
    else go(item)
  }

  function outside(event: PointerEvent) {
    if (open && !anchor?.contains(event.target as Node)) open = editing = false
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={(e) => e.key === 'Escape' && open && (open = editing = false)} />

{#snippet badge(n: Notice | null, cls = 'badge')}
  {#if n}<span class="{cls} {n.tone}">{n.label}</span>{/if}
{/snippet}

{#snippet row(item: Item, off: boolean)}
  <div class="row" class:off data-item={item.key}>
    {#if editing && !off}<span class="grip" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>{:else if editing}<span class="grip"></span>{/if}
    <button class="item" class:on={onScreen(item) && !editing} class:still={editing} aria-disabled={editing} onclick={() => !editing && go(item)}>
      <span class="tile"><PageIcon {item} size={18} /></span>
      <span class="txt"><strong>{shownLabel(item)}</strong>{#if detail(item)}<small>{detail(item)}</small>{/if}</span>
      {#if !editing}{@render badge(notice(item))}{/if}
    </button>
    {#if editing}
      {#if settings.pages_mode === 'pinned' && !off}
        {@const on = settings.pages_pinned.includes(item.key)}
        <button class="tool" class:on data-keep disabled={pinFull(item.key)} title={t(on ? 'shell.pagesUnpin' : pinFull(item.key) ? 'shell.pagesPinFull' : 'shell.pagesPin', { count: settings.pages_pins })} aria-label={t(on ? 'shell.pagesUnpin' : 'shell.pagesPin', { count: settings.pages_pins })} onclick={() => togglePin(item.key)}><Icon name="pin" size={13} /></button>
      {/if}
      <button class="tool" data-keep title={t(off ? 'shell.pagesShow' : 'shell.pagesHide')} aria-label={t(off ? 'shell.pagesShow' : 'shell.pagesHide')} onclick={() => toggle('header.pages', item.key)}><Icon name={off ? 'eye-off' : 'eye'} /></button>
    {/if}
  </div>
{/snippet}

{#if listed.length || unlisted.length}
  <div class="anchor" bind:this={anchor}>
    {#if settings.pages_mode === 'last' && last}
      <span class="split">
        <button class="cur" class:on={onScreen(last)} onclick={() => press(last)}><PageIcon item={last} />{shownLabel(last)}{@render badge(notice(last))}</button>
        <button class="more" class:on={open} aria-haspopup="menu" aria-expanded={open} title={t('shell.pages')} aria-label={t('shell.pages')} onclick={() => ((open = !open), (editing = false))}
          ><Icon name="grid" />{@render badge(totalOf(listed.filter((i) => i.key !== last.key).map(notice)))}</button
        >
      </span>
    {:else if settings.pages_mode === 'pinned'}
      <span class="strip">
        {#each pinned as item (item.key)}
          <button class:on={onScreen(item)} title={shownLabel(item)} aria-label={shownLabel(item)} onclick={() => press(item)}><PageIcon {item} />{@render badge(notice(item), 'badge pip')}</button>
        {/each}
        {#if pinned.length}<span class="sep" aria-hidden="true"></span>{/if}
        <button class:on={open} aria-haspopup="menu" aria-expanded={open} title={t('shell.pages')} aria-label={t('shell.pages')} onclick={() => ((open = !open), (editing = false))}
          ><Icon name="grid" />{@render badge(totalOf(unpinned.map(notice)), 'badge pip')}</button
        >
      </span>
    {:else}
      <button class="pagesbtn" class:on={open || listed.some(onScreen)} aria-haspopup="menu" aria-expanded={open} onclick={() => ((open = !open), (editing = false))}>
        {#if settings.pages_logos && noticed.length}
          <span class="stack" aria-hidden="true">
            {#each noticed.slice(0, 3) as item (item.key)}<span class="chip"><PageIcon {item} size={13} /></span>{/each}
            {#if noticed.length > 3}<span class="chip more">+{noticed.length - 3}</span>{/if}
          </span>
        {:else}<Icon name="grid" />{/if}
        {t('shell.pages')}{@render badge(totalOf(listed.map(notice)))}
      </button>
    {/if}
    {#if open}
      <div class="menu" role="menu" aria-label={t('shell.pages')}>
        <div class="head">
          <span class="section">{t('shell.pages')}</span>
          <button class="edit" class:on={editing} onclick={() => (editing = !editing)}>{t(editing ? 'shell.pagesDone' : 'shell.pagesEdit')}</button>
        </div>
        {#if editing}<p class="help">{t(settings.pages_mode === 'pinned' ? 'shell.pagesEditHintPinned' : 'shell.pagesEditHint', { count: settings.pages_pins })}</p>{/if}
        <div class="list" use:sortable={{ enabled: editing, onplace: (id, index) => place('header.pages', id, index, listed.map((i) => i.key)) }}>
          {#each listed as item (item.key)}{@render row(item, false)}{/each}
        </div>
        {#if editing && unlisted.length}
          <span class="sub">{t('shell.pagesHidden')}</span>
          <div class="list">{#each unlisted as item (item.key)}{@render row(item, true)}{/each}</div>
        {/if}
        <span class="rule"></span>
        <button class="plain" onclick={() => ((open = editing = false), (ui.settings = 'discover'))}><Icon name="grid" />{t('extensions.allExtensions')}</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .anchor {
    position: relative;
    display: flex;
  }

  .pagesbtn {
    height: 30px;
    padding: 0 10px 0 9px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-2);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .pagesbtn:has(.badge) {
    padding-right: 5px;
  }

  .pagesbtn:hover,
  .pagesbtn.on {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .stack {
    display: inline-flex;
    align-items: center;
  }

  .chip {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--surface-3);
    box-shadow: 0 0 0 2px var(--bg-app);
  }

  .chip + .chip {
    margin-left: -6px;
  }

  .chip.more {
    font: 600 10px var(--mono);
    color: var(--text-2);
  }

  .pagesbtn:hover .chip,
  .pagesbtn.on .chip {
    box-shadow: 0 0 0 2px var(--surface-5);
  }

  .badge {
    height: 20px;
    min-width: 20px;
    padding: 0 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 11.5px;
    font-weight: 700;
    line-height: 1;
  }

  .badge.wait {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .badge.info {
    box-shadow: inset 0 0 0 1px var(--ok);
    color: var(--ok);
  }

  .split {
    display: inline-flex;
    height: 30px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-2);
  }

  .split > button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .split .cur {
    padding: 0 10px 0 9px;
    border-radius: 4px 0 0 4px;
  }

  .split .more {
    padding: 0 6px 0 8px;
    gap: 6px;
    border-radius: 0 4px 4px 0;
    box-shadow: inset 1px 0 0 var(--border-strong);
    color: var(--text-muted);
  }

  .split > button:hover,
  .split > button.on {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .split .badge {
    height: 18px;
    min-width: 18px;
    padding: 0 5px;
    font-size: 11px;
  }

  .split .cur .badge {
    margin-right: -4px;
  }

  .strip {
    display: flex;
    gap: 6px;
    padding: 4px;
    border-radius: 6px;
    background: var(--bg-tabs);
  }

  .strip > button {
    position: relative;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    color: var(--text-muted);
  }

  .strip > button:hover,
  .strip > button.on {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .pip {
    position: absolute;
    top: -6px;
    right: -7px;
    height: 15px;
    min-width: 15px;
    padding: 0 4px;
    font-size: 10px;
  }

  .pip.wait {
    box-shadow: 0 0 0 2px var(--bg-tabs);
  }

  .pip.info {
    background: var(--bg-tabs);
    box-shadow:
      inset 0 0 0 1px var(--ok),
      0 0 0 2px var(--bg-tabs);
  }

  .sep {
    width: 1px;
    margin: 6px 0;
    background: var(--border-strong);
  }

  .menu {
    position: absolute;
    top: 40px;
    right: 0;
    z-index: 10;
    width: 340px;
    display: flex;
    flex-direction: column;
    padding-bottom: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 10px 4px 16px;
  }

  .section,
  .sub {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .sub {
    padding: 10px 16px 4px;
    color: var(--text-faint);
  }

  .edit {
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text-2);
  }

  .edit:hover {
    background: var(--menu-hover);
    color: var(--text-strong);
  }

  .edit.on {
    background: var(--text);
    color: var(--ink);
    font-weight: 700;
  }

  .help {
    margin: 0 16px 6px;
    font-size: 12px;
    color: var(--text-dim);
  }

  .list {
    max-height: 420px;
    overflow-y: auto;
    padding: 2px 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .row {
    display: flex;
    align-items: center;
    border-radius: 4px;
    background: var(--menu);
  }

  .row:global(.dragging) {
    z-index: 2;
    background: var(--menu-hover);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.5));
  }

  .item {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border-radius: 4px;
    text-align: left;
  }

  .item.still {
    cursor: grab;
  }

  .item:not(.still):hover {
    background: var(--menu-hover);
  }

  .item.on {
    background: var(--surface-4);
  }

  .off .item {
    opacity: 0.5;
  }

  .tile {
    flex: none;
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    background: var(--surface-3);
  }

  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .txt strong {
    font-weight: 600;
  }

  .txt small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--text-dim);
  }

  .grip {
    width: 22px;
    flex: none;
    display: grid;
    grid-template-columns: repeat(2, 3px);
    gap: 3px 4px;
    justify-content: center;
    cursor: grab;
  }

  .grip i {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--text-faint);
  }

  .tool {
    flex: none;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .tool:hover {
    background: var(--menu-hover);
    color: var(--text-strong);
  }

  .tool.on {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .tool:disabled {
    opacity: 0.35;
    background: none;
  }

  .rule {
    height: 1px;
    margin: 4px 10px;
    background: var(--border-strong);
  }

  .plain {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    margin: 0 6px;
    padding: 0 10px;
    border-radius: 4px;
    color: var(--text-2);
  }

  .plain:hover {
    background: var(--menu-hover);
  }
</style>

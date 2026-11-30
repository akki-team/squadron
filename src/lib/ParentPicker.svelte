<script lang="ts">
  import type { Card } from './board'
  import { t } from './i18n/index.svelte'
  import { codeOf, nameOf } from './taskref'

  let { cards, self, value = $bindable(), id }: { cards: Card[]; self: string; value: string | null | undefined; id?: string } = $props()

  const MAX = 8
  let query = $state('')
  let open = $state(false)
  let at = $state(0)
  let input = $state<HTMLInputElement>()

  const candidates = $derived(cards.filter((c) => c.id !== self && c.parent !== self))
  const chosen = $derived(cards.find((c) => c.id === value))
  const kids = (card: Card) => cards.filter((c) => c.parent === card.id).length
  const found = $derived.by(() => {
    const q = query.trim().toLowerCase()
    return q ? candidates.filter((c) => c.title.toLowerCase().includes(q)) : []
  })
  const sections = $derived.by(() => {
    if (query.trim()) return [{ title: '', list: found.slice(0, MAX) }]
    const parents = candidates.filter((c) => kids(c) > 0)
    const recent = candidates.filter((c) => !parents.includes(c)).slice(-5).reverse()
    return [
      { title: t('board.parentParents'), list: parents },
      { title: t('board.parentRecent'), list: recent },
    ].filter((s) => s.list.length)
  })
  const flat = $derived(sections.flatMap((s) => s.list))

  function choose(card: Card) {
    value = card.id
    query = ''
    open = false
  }

  function clear() {
    value = null
    queueMicrotask(() => input?.focus())
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      open = true
      at = Math.max(0, Math.min(flat.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))
    } else if (event.key === 'Enter' && open && flat[at]) {
      event.preventDefault()
      choose(flat[at])
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation()
      open = false
    }
  }
</script>

<div class="picker">
  <div class="field box">
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
    {#if chosen}
      <span class="chosen">
        {#if codeOf(chosen.title)}<span class="code">{codeOf(chosen.title)}</span>{/if}<span class="name">{nameOf(chosen.title)}</span>
        <button type="button" aria-label={t('board.parentRemove')} title={t('board.parentRemove')} onclick={clear}>×</button>
      </span>
    {:else}
      <input
        {id}
        bind:this={input}
        bind:value={query}
        placeholder={t('board.parentPlaceholder')}
        autocomplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls="parent-options"
        onfocus={() => ((open = true), (at = 0))}
        onblur={() => (open = false)}
        oninput={() => ((open = true), (at = 0))}
        onkeydown={keys}
      />
    {/if}
  </div>
  {#if open && !chosen}
    <div class="option-menu" id="parent-options" role="listbox">
      {#each sections as section (section.title)}
        {#if section.title}<div class="section">{section.title}</div>{/if}
        {#each section.list as card (card.id)}
          {@const n = kids(card)}
          <button
            type="button"
            role="option"
            aria-selected="false"
            class:hi={flat[at] === card}
            onmousedown={(e) => e.preventDefault()}
            onmousemove={() => (at = flat.indexOf(card))}
            onclick={() => choose(card)}
          >
            <strong>{#if codeOf(card.title)}<span class="code">{codeOf(card.title)}</span>{/if}{nameOf(card.title)}</strong>
            {#if n}<span>{t('board.subtaskCount', { count: n })}</span>{/if}
          </button>
        {/each}
      {/each}
      {#if query.trim() && found.length > MAX}<div class="more">{t('board.parentMore', { count: found.length - MAX })}</div>{/if}
      {#if query.trim() && !found.length}<div class="more">{t('board.parentNone')}</div>{/if}
      {#if !query.trim() && !flat.length}<div class="more">{t('board.parentEmpty')}</div>{/if}
    </div>
  {/if}
</div>

<style>
  .picker {
    position: relative;
  }

  .box {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px 0 12px;
  }

  .box svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    color: var(--text-faint);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: none;
    outline: none;
    color: var(--text);
    font: inherit;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  .chosen {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    height: 28px;
    padding: 0 4px 0 10px;
    border-radius: 3px;
    background: var(--surface-3);
    color: var(--text-2);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .code {
    margin-right: 8px;
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .chosen .code {
    margin-right: 0;
  }

  .chosen button {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 3px;
    color: var(--text-dim);
  }

  .chosen button:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .option-menu {
    left: 0;
    right: 0;
    width: auto;
  }

  .option-menu > button.hi {
    background: var(--menu-hover);
  }

  .section {
    padding: 8px 9px 4px;
    font-size: 10px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  .more {
    padding: 6px 9px;
    font-size: 12px;
    color: var(--text-faint);
  }
</style>

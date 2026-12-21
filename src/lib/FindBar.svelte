<script lang="ts">
  import { t } from './i18n/index.svelte'

  let {
    query = $bindable(''),
    bar = $bindable(),
    total,
    index,
    placeholder,
    oninput,
    onenter,
    ongo,
    onclose,
  }: {
    query?: string
    bar?: HTMLElement
    total: number
    index: number
    placeholder: string
    oninput: () => void
    onenter: (back: boolean) => void
    ongo: (delta: number) => void
    onclose: () => void
  } = $props()

  let field = $state<HTMLInputElement>()

  export function focus() {
    field?.focus()
    field?.select()
  }
</script>

<div class="find" role="search" bind:this={bar}>
  <input
    bind:this={field}
    bind:value={query}
    {oninput}
    {placeholder}
    spellcheck="false"
    onkeydown={(e) => {
      if (e.key === 'Escape') (e.stopPropagation(), e.preventDefault(), onclose())
      else if (e.key === 'Enter') (e.preventDefault(), onenter(e.shiftKey))
    }}
  />
  <span class="found">{total ? t('agent.findCount', { index: index + 1, total }) : query ? t('agent.findNone') : ''}</span>
  <button type="button" disabled={!total} aria-label={t('agent.findPrevious')} onclick={() => ongo(-1)}>‹</button>
  <button type="button" disabled={!total} aria-label={t('agent.findNext')} onclick={() => ongo(1)}>›</button>
  <button type="button" class="close" aria-label={t('common.close')} title={t('common.close')} onclick={onclose}>×</button>
</div>

<style>
  .find {
    position: absolute;
    top: 12px;
    right: 16px;
    z-index: 8;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 36px;
    padding: 0 6px 0 10px;
    border-radius: 8px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 12px 30px rgba(0, 0, 0, 0.5);
  }

  .find input {
    width: 180px;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--text-strong);
    font-size: 13px;
    outline: none;
  }

  .find .found {
    flex: none;
    min-width: 46px;
    font-size: 12px;
    color: var(--text-dim);
    text-align: center;
  }

  .find button {
    flex: none;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 16px;
    color: var(--text-muted);
  }

  .find button:hover:not(:disabled) {
    background: var(--menu-hover);
    color: var(--text);
  }

  .find button:disabled {
    opacity: 0.4;
  }

  :global(::highlight(squadron-find)),
  :global(::highlight(squadron-artifact-find)) {
    background: rgba(224, 138, 91, 0.35);
  }

  :global(::highlight(squadron-find-current)),
  :global(::highlight(squadron-artifact-find-current)) {
    background: var(--accent);
    color: var(--accent-ink);
  }
</style>

<script lang="ts">
  import { t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'

  let {
    box,
    lines,
    hidden = 0,
    waiting = false,
    overflow = $bindable(false),
  }: { box: HTMLElement | undefined; lines: number; hidden?: number; waiting?: boolean; overflow?: boolean } = $props()

  let seen = $state(false)

  $effect(() => {
    if (!box) return
    const el = box
    const check = () => {
      overflow = el.scrollHeight > el.clientHeight + 2
      seen = overflow && (seen || el.scrollTop + el.clientHeight >= el.scrollHeight - 4)
    }
    const observer = new ResizeObserver(check)
    observer.observe(el)
    el.addEventListener('scroll', check)
    check()
    return () => (observer.disconnect(), el.removeEventListener('scroll', check))
  })

  function toEnd() {
    box?.scrollTo({ top: box.scrollHeight })
    box?.focus({ preventScroll: true })
  }
</script>

{#if lines > 1 || hidden || overflow}
  <p class="state" class:waiting>
    <span class="count">{t('agent.lineCount', { count: lines })}</span>
    {#if hidden}
      <span class="bad" title={t('agent.invisibleWhy')}><Icon name="alert" size={14} />{t('agent.invisibleCount', { count: hidden })}</span>
    {/if}
    {#if overflow && !seen}
      <span>{t('agent.endNotSeen')}</span>
      <button type="button" class="end" onclick={toEnd}><Icon name="arrow-down" size={12} />{t('agent.goToEnd')}</button>
    {:else if overflow}
      <span class="seen"><Icon name="check" size={13} />{t('agent.endSeen')}</span>
    {/if}
  </p>
{/if}

<style>
  .state {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin: 0;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .count {
    font: 12px var(--mono);
    color: var(--text-3);
  }

  .bad,
  .seen {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .bad {
    color: var(--err-text);
  }

  .seen {
    color: var(--ok-text);
  }

  .end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-2);
    font-size: 12px;
    font-weight: 600;
  }

  .end:hover {
    background: var(--surface-3);
  }

  .waiting {
    color: var(--wait-muted);
  }

  .waiting .count {
    color: var(--wait-text-2);
  }

  .waiting .end {
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--wait-btn-text);
  }

  .waiting .end:hover {
    background: var(--wait-btn);
  }
</style>

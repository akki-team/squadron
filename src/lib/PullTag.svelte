<script lang="ts">
  import { pullOf, summary, tone } from './pulls.svelte'
  import type { Agent } from './stream'
  import { t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'

  let { agent }: { agent: Agent } = $props()

  const pull = $derived(pullOf(agent))
</script>

{#if agent.review}
  <span class="pull review" title={[t('review.reviewingTitle', { number: String(agent.review.number) }), agent.review.title].filter(Boolean).join(' · ')}>
    <Icon name="pull" size={11} />{agent.review.number}
  </span>
{:else if pull}
  <span class="pull {tone(pull)}" title={summary(pull)}><Icon name="pull" size={11} />{pull.number}</span>
{/if}

<style>
  .pull {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px 1px 4px;
    border-radius: 5px;
    background: var(--surface-3);
    color: var(--text-2);
    font: 600 11px var(--mono);
  }

  .pull :global(svg) {
    flex: none;
  }

  .good {
    background: color-mix(in srgb, var(--ok) 18%, transparent);
    color: var(--ok);
  }

  .bad {
    background: color-mix(in srgb, var(--err) 18%, transparent);
    color: var(--err);
  }

  .merged {
    background: color-mix(in srgb, var(--merged) 18%, transparent);
    color: var(--merged);
  }

  .review {
    background: color-mix(in srgb, var(--remote-dot) 18%, transparent);
    color: var(--remote-text);
  }
</style>

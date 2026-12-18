<script lang="ts">
  import Icon from './Icon.svelte'

  let { kind, label, disabled = false, onclick }: { kind: 'go' | 'busy' | 'done' | 'retry'; label: string; disabled?: boolean; onclick?: () => void } = $props()
</script>

{#if kind === 'busy'}
  <span class="act busy"><span class="spin" aria-hidden="true"></span>{label}</span>
{:else if kind === 'done'}
  <span class="act done"><Icon name="check" />{label}</span>
{:else}
  <button type="button" class="act {kind}" {disabled} {onclick}>{label}</button>
{/if}

<style>
  .act {
    flex: none;
    width: 104px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: 4px;
    font-size: 13px;
  }

  .act.go {
    background: var(--surface-4);
    color: var(--text);
  }

  .act.go:hover:not(:disabled) {
    background: var(--surface-5);
  }

  .act:disabled {
    opacity: 0.5;
  }

  .act.busy {
    color: var(--text-dim);
  }

  .act.done {
    color: var(--ok-text);
  }

  .act.retry {
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err-text);
  }

  .spin {
    flex: none;
    width: 12px;
    height: 12px;
    border: 2px solid var(--surface-5);
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
</style>

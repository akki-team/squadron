<script lang="ts">
  import { dictation } from './dictation.svelte'
  import { LEVELS } from './dictation'
  import { t } from './i18n/index.svelte'
  import Trans from './Trans.svelte'
  import { hint } from './settings.svelte'

  let { project }: { project: string } = $props()

  const keys = $derived(hint('dictate').split(' '))
  const secs = $derived(Math.max(0, Math.floor((dictation.now - dictation.since) / 1000)))
  const bars = $derived(Array.from({ length: LEVELS }, (_, i) => dictation.levels[i - LEVELS + dictation.levels.length] ?? 0))
</script>

{#snippet combo()}{#each keys as key, i (i)}{#if i}{' '}{/if}<kbd>{key}</kbd>{/each}{/snippet}
{#snippet esc()}<kbd>{t('agent.keyEsc')}</kbd>{/snippet}

<div class="hint" role="status">
  {#if dictation.phase === 'rec' && !dictation.heard}
    <span class="left">{t('dictation.opening')}</span>
    <span><Trans k="dictation.escCancels" {esc} /></span>
  {:else if dictation.phase === 'rec'}
    <span class="left">
      <span class="dot"></span>
      <span class="time">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
      <span class="meter" aria-hidden="true">{#each bars as level, i (i)}<i style:height="{3 + Math.min(1, level * 2) * 11}px"></i>{/each}</span>
      <span>{t('dictation.listening')}</span>
    </span>
    <span><Trans k="dictation.release" keys={combo} {esc} /></span>
  {:else if dictation.phase === 'busy'}
    <span class="left">{t('dictation.transcribing')}</span>
    <span><Trans k="dictation.escCancels" {esc} /></span>
  {:else if dictation.error}
    <span class="left err">{dictation.error}</span>
  {:else if dictation.note}
    {@const fixed = dictation.note.fixed}
    <span>
      <Trans k={dictation.note.where === 'all' ? 'dictation.savedAll' : 'dictation.savedProject'} {project}>{#snippet word()}<span class="saved">{fixed}</span>{/snippet}</Trans>
    </span>
    <button type="button" class="btn btn-ghost undo" onclick={dictation.note.undo}>{t('dictation.undo')}</button>
  {:else}
    <span></span>
    <span class="faint"><Trans k="dictation.hold" keys={combo} /></span>
  {/if}
</div>

<style>
  .hint {
    max-width: var(--conversation-width);
    min-height: 18px;
    margin: 6px auto 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 0 4px;
    font-size: 11.5px;
    color: var(--text-dim);
  }

  .left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .time {
    font-family: var(--mono);
    color: var(--text-2);
  }

  .hint :global(kbd) {
    padding: 0 4px;
    border-radius: 3px;
    background: var(--surface-3);
    font: 11px var(--mono);
    color: var(--text-2);
  }

  .faint {
    color: var(--text-faint);
  }

  .err {
    color: var(--err-text);
  }

  .saved {
    color: var(--ok-text);
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--recording);
    animation: pulse 1.4s ease-in-out infinite;
  }

  .meter {
    height: 14px;
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .meter i {
    width: 2px;
    border-radius: 1px;
    background: var(--recording);
    transition: height 0.08s;
  }

  .undo {
    height: 22px;
    padding: 0 8px;
    font-size: 11.5px;
  }
</style>

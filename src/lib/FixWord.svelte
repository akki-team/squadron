<script lang="ts">
  import { untrack } from 'svelte'
  import type { Where } from './dictation'
  import { t } from './i18n/index.svelte'

  let {
    heard,
    rect,
    project,
    onfix,
    onclose,
  }: { heard: string; rect: { left: number; right: number; top: number }; project: string; onfix: (fixed: string, where: Where) => void; onclose: () => void } = $props()

  let fixed = $state(untrack(() => heard))
  let where = $state<Where>('project')

  const ok = () => fixed.trim() && onfix(fixed.trim(), where)
</script>

<svelte:window onmousedown={(e) => !(e.target as HTMLElement).closest('.fix') && onclose()} />

<div class="fix" role="dialog" aria-label={t('dictation.rightSpelling')} style:left="{(rect.left + rect.right) / 2}px" style:top="{rect.top - 6}px">
  <span class="heard">{t('dictation.heard')} <s>{heard}</s></span>
  <input
    class="field"
    bind:value={fixed}
    aria-label={t('dictation.rightSpelling')}
    {@attach (input) => (input.focus(), input.select())}
    onkeydown={(e) => {
      if (e.key === 'Enter') e.preventDefault(), ok()
      if (e.key === 'Escape') e.stopPropagation(), onclose()
    }}
  />
  <div class="segments">
    <button type="button" aria-pressed={where === 'project'} onclick={() => (where = 'project')}>{project}</button>
    <button type="button" aria-pressed={where === 'all'} onclick={() => (where = 'all')}>{t('dictation.allProjects')}</button>
  </div>
  <small>{t('dictation.fixHelp')}</small>
  <div class="row">
    <button type="button" class="btn btn-secondary" onclick={onclose}>{t('common.cancel')}</button>
    <button type="button" class="btn btn-primary" disabled={!fixed.trim()} onclick={ok}>{t('dictation.fix')}</button>
  </div>
</div>

<style>
  .fix {
    position: fixed;
    z-index: 30;
    width: 300px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    transform: translate(-50%, -100%);
  }

  .heard {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12px;
    color: var(--text-dim);
  }

  s {
    font: 12px var(--mono);
    color: var(--text-muted);
  }

  .field {
    height: 32px;
    padding: 0 10px;
    font: 12.5px var(--mono);
  }

  .segments {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 4px;
    background: var(--bg-main);
  }

  .segments button {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 10px;
    overflow: hidden;
    border-radius: 3px;
    color: var(--text-2);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .segments button[aria-pressed='true'] {
    background: var(--surface-4);
    color: var(--text-strong);
    font-weight: 600;
  }

  small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .row {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .row .btn {
    height: 30px;
    padding: 0 12px;
  }
</style>

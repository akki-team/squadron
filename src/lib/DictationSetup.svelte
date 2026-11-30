<script lang="ts">
  import { cancel, cancelDownload, dictation, download } from './dictation.svelte'
  import { t } from './i18n/index.svelte'

  const mb = (bytes: number) => Math.round(bytes / 1e6)
</script>

{#if dictation.phase === 'need' || dictation.phase === 'download'}
  <div class="setup" role="status">
    <span class="ico"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></span>
    {#if dictation.phase === 'download' && dictation.download}
      {@const { done, total } = dictation.download}
      <span class="txt">
        <span><strong>{t('dictation.downloading')}</strong> <span class="mono">{t('dictation.progress', { done: mb(done), total: mb(total) })}</span></span>
        <span class="track"><i style:width="{total ? (done / total) * 100 : 0}%"></i></span>
      </span>
      <button type="button" class="btn btn-secondary" onclick={cancelDownload}>{t('common.cancel')}</button>
    {:else}
      <span class="txt"><strong>{t('dictation.needTitle')}</strong><span>{t('dictation.needDetail')}</span></span>
      <button type="button" class="btn btn-primary" onclick={() => download()}>{t('dictation.downloadSize', { size: mb(dictation.model?.bytes ?? 0) })}</button>
      <button type="button" class="close" aria-label={t('common.close')} title={t('common.close')} onclick={cancel}>×</button>
    {/if}
  </div>
{/if}

<style>
  .setup {
    max-width: var(--conversation-width);
    margin: 0 auto 8px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 12px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 13px;
    color: var(--text-muted);
  }

  .ico {
    flex: none;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    background: var(--surface-3);
    color: var(--text-2);
  }

  .ico svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    line-height: 1.45;
  }

  strong {
    color: var(--text-strong);
    font-weight: 600;
  }

  .mono {
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .track {
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .track i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--ok);
  }

  .btn {
    height: 30px;
    padding: 0 12px;
  }

  .close {
    width: 28px;
    height: 28px;
    border-radius: 4px;
    font-size: 18px;
    line-height: 1;
    color: var(--text-dim);
  }

  .close:hover {
    background: var(--surface-3);
    color: var(--text-strong);
  }
</style>

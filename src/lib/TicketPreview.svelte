<script lang="ts">
  import Dialog from './Dialog.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import ExtensionPanel from './ExtensionPanel.svelte'
  import { brand } from './extension-pages.svelte'
  import { openTicketPage, ticketPage, ticketShown } from './extensions.svelte'
  import type { Panel } from './extensions'
  import { t } from './i18n/index.svelte'

  let { panel, key, url, title, onclose }: { panel: Panel; key: string; url: string; title: string; onclose: () => void } = $props()

  const from = $derived(brand(panel.extension))
  const page = $derived(ticketPage(panel.extension))
  const open = () => (onclose(), openTicketPage(panel.extension, key, url))
  let body = $state<HTMLElement>()
  const escape = (e: MessageEvent) => e.data?.squadron === 'escape' && e.source === body?.querySelector('iframe')?.contentWindow && onclose()
</script>

<svelte:window onmessage={escape} />

<Dialog title={key} sub={title} width={640} dismiss {onclose}>
  {#snippet icon()}<span class="tile"><ExtensionLogo {...from} size={18} /></span>{/snippet}
  <div class="body" bind:this={body}>
    <ExtensionPanel {panel} bare onready={() => ticketShown(panel, key, url)} />
  </div>
  <div class="foot">
    <span class="from"><ExtensionLogo {...from} size={14} />{t('extensions.ticketShownBy', { name: from.name })}</span>
    {#if page}
      <button type="button" class="btn btn-primary open" onclick={open}><span class="badge"><ExtensionLogo {...from} size={14} /></span>{t('extensions.ticketOpenIn', { name: from.name })}</button>
    {/if}
  </div>
</Dialog>

<style>
  .tile {
    flex: none;
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    background: var(--surface-3);
  }

  .body {
    height: min(560px, calc(100vh - 220px));
    display: flex;
    margin-top: 14px;
    border-top: 1px solid var(--border);
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 34px;
    padding: 12px 18px 12px 22px;
    border-top: 1px solid var(--border);
  }

  .from {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: var(--text-dim);
    font-size: 12px;
  }

  .open {
    height: 34px;
    padding: 0 14px 0 6px;
  }

  .badge {
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    border-radius: 3px;
    background: #fff;
  }
</style>

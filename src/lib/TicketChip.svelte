<script lang="ts">
  import { brand } from './extension-pages.svelte'
  import { openTicket } from './extensions.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import { t } from './i18n/index.svelte'
  import type { Ticket } from './ticketBlocks'

  let { ticket, light = false, onremove }: { ticket: Ticket; light?: boolean; onremove?: () => void } = $props()

  const from = $derived(brand(ticket.source))
  const title = $derived(t('conversation.openTicket', { key: ticket.key }))
  const open = () => openTicket(ticket.source, ticket.key, ticket.url, ticket.title)
</script>

{#snippet body()}
  {#if from.logo || ticket.source !== 'jira'}<ExtensionLogo {...from} size={14} />{:else}<span class="logo" aria-hidden="true">J</span>{/if}<strong>{ticket.key}</strong>{#if ticket.title}<span class="title">{ticket.title}</span>{/if}
{/snippet}

{#if onremove}
  <span class="chip" class:light>
    {#if ticket.url}<button type="button" class="open" {title} onclick={open}>{@render body()}</button>{:else}<span class="open">{@render body()}</span>{/if}
    <button type="button" class="remove" aria-label={t('agent.removeTicket', { key: ticket.key })} onclick={onremove}>×</button>
  </span>
{:else if ticket.url}
  <button type="button" class="chip" class:light {title} onclick={open}>{@render body()}</button>
{:else}
  <span class="chip" class:light>{@render body()}</span>
{/if}

<style>
  .chip {
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px 0 6px;
    border-radius: 4px;
    background: var(--surface-3);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 12.5px;
    line-height: 1;
    white-space: nowrap;
  }

  .chip:has(.remove) {
    padding-right: 2px;
  }

  .open {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    height: 100%;
  }

  strong {
    flex: none;
    font: 600 12px var(--mono);
    color: var(--text-strong);
  }

  button:hover > strong {
    text-decoration: underline;
  }

  .title {
    min-width: 0;
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
  }

  .logo {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    border-radius: 3px;
    background: var(--jira);
    color: #fff;
    font: 700 9px var(--sans);
  }

  .remove {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 3px;
    color: var(--text-dim);
    font-size: 15px;
  }

  .remove:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .light {
    height: auto;
    padding: 3px 10px 3px 5px;
    border-radius: 12px;
    background: var(--accent-ink);
    box-shadow: none;
    color: var(--accent-soft);
    font-size: 12px;
    line-height: normal;
    white-space: normal;
  }

  button.light:hover {
    background: var(--wait-btn);
  }

  .light strong,
  .light .title {
    color: inherit;
  }

  .light .title {
    max-width: none;
  }

  button.light:hover > strong {
    text-decoration: none;
  }
</style>

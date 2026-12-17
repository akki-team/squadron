<script lang="ts">
  import { everyAccount } from './accounts.svelte'
  import AccountRow from './AccountRow.svelte'
  import { t } from './i18n/index.svelte'

  let { current, right, bottom }: { current: string; right: number; bottom: number } = $props()
</script>

<div class="accounts-panel" role="dialog" aria-label={t('settings.claudeAccounts')} style:right="{right}px" style:bottom="{bottom}px">
  <strong>{t('settings.claudeAccounts')}</strong>
  {#each everyAccount() as account (account.id)}
    <div class="row" class:on={account.id === current} aria-current={account.id === current}>
      <AccountRow {account} size={22} />
    </div>
  {/each}
</div>

<style>
  .accounts-panel {
    position: fixed;
    z-index: 40;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 420px;
    max-width: calc(100vw - 16px);
    max-height: 60vh;
    overflow-y: auto;
    padding: 10px;
    border-radius: 8px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  strong {
    padding: 2px 4px 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .row {
    border-radius: 4px;
  }

  .row.on {
    background: var(--menu-hover);
  }
</style>

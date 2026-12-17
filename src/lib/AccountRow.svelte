<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { ClaudeAccount } from './accounts.svelte'
  import { clock } from './agents.svelte'
  import Avatar from './Avatar.svelte'
  import { date, number, t } from './i18n/index.svelte'
  import { limitsOf, usedNow } from './limits.svelte'
  import Meter from './Meter.svelte'

  let { account, size = 24, action }: { account: ClaudeAccount; size?: number; action?: Snippet } = $props()

  const limits = $derived(limitsOf(account.id))
  const detail = $derived(
    account.expires
      ? account.expires < clock.now
        ? t('settings.accountExpired')
        : t('settings.accountUntil', { date: date(account.expires, { day: 'numeric', month: 'long', year: 'numeric' }) })
      : [account.organization, account.plan].filter(Boolean).join(' · ') || t('settings.accountOwn'),
  )
  const percent = (ratio: number) => number(ratio, { style: 'percent', maximumFractionDigits: 0 })
</script>

<div class="account">
  <Avatar name={account.email} {size} />
  <span class="who"><strong>{account.email}</strong><small>{detail}</small></span>
  <span class="usage">
    {#if limits.five_hour || limits.seven_day}
      {@const session = usedNow(limits.five_hour, clock.now)}
      {@const week = usedNow(limits.seven_day, clock.now)}
      <span>{t('shell.limitSession')}</span><Meter ratio={session} /><span class="mono">{percent(session)}</span>
      <span>{t('shell.limitWeek')}</span><Meter ratio={week} /><span class="mono">{percent(week)}</span>
    {:else}
      <span class="none">{t('settings.accountNoUsage')}</span>
    {/if}
  </span>
  {@render action?.()}
</div>

<style>
  .account {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 8px 14px;
  }

  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  strong {
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    font-size: 12px;
    color: var(--account-dim, var(--text-dim));
  }

  .usage {
    flex: none;
    display: grid;
    grid-template-columns: auto auto auto;
    align-items: center;
    gap: 2px 8px;
    font-size: 11.5px;
    color: var(--account-dim, var(--text-dim));
  }

  .mono {
    min-width: 4ch;
    text-align: right;
    color: var(--account-value, var(--text-2));
  }

  .none {
    grid-column: 1 / -1;
  }
</style>

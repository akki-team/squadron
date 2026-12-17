<script lang="ts">
  import { accountOf, OWN, type ClaudeAccount } from './accounts.svelte'
  import AccountRow from './AccountRow.svelte'
  import { clock, continueOn } from './agents.svelte'
  import { time } from './format'
  import Icon from './Icon.svelte'
  import { date, t, type Key } from './i18n/index.svelte'
  import { limitHit, limitsOf } from './limits.svelte'
  import type { Agent, Entry } from './stream'

  let { agent, entry, others, live }: { agent: Agent; entry: Extract<Entry, { kind: 'error' }>; others: ClaudeAccount[]; live: boolean } = $props()

  const TITLES: Record<string, Key> = { session: 'agent.limitSession', week: 'agent.limitWeek', plan: 'agent.limitPlan' }

  const hit = $derived(limitHit(entry.message) ?? 'plan')
  const limits = $derived(limitsOf(entry.account ?? OWN))
  const at = $derived(((hit === 'session' ? limits.five_hour : hit === 'week' ? limits.seven_day : undefined)?.resetsAt ?? 0) * 1000)
  const resets = $derived(
    at <= clock.now ? '' : at - clock.now < 20 * 3600_000 ? t('agent.limitResetsTime', { time: time(at) }) : t('agent.limitResetsDay', { day: date(at, { weekday: 'long' }), time: time(at) }),
  )
</script>

<section class="card" role="alert" aria-labelledby="limit-{entry.at}">
  <div class="title">
    <span class="icon" aria-hidden="true"><Icon name="clock" size={16} /></span>
    <h2 id="limit-{entry.at}">{t(TITLES[hit], { account: accountOf(entry.account).email })}</h2>
  </div>
  {#if live}
    <p>{resets}{resets ? ' ' : ''}{t('agent.limitContinue')}</p>
    <div class="others">
      {#each others as account (account.id)}<div><AccountRow {account} /></div>{/each}
    </div>
    <div class="row">
      {#each others as account (account.id)}
        <button class="btn go" onclick={() => continueOn(agent.id, account.id)}>{t('agent.continueOn', { account: account.email })}</button>
      {/each}
    </div>
  {:else}
    <p>{entry.message}</p>
  {/if}
</section>

<style>
  .card {
    --account-dim: var(--wait-muted);
    --account-value: var(--wait-text-2);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 18px;
    border-radius: 6px;
    background: var(--wait-bg);
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--wait-text);
  }

  .title {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
  }

  .icon :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  h2 {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 15px;
    font-weight: 600;
    color: var(--wait-text);
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: var(--wait-muted);
  }

  .others {
    border-radius: 6px;
    background: var(--wait-note);
  }

  .others div + div {
    border-top: 1px solid var(--wait-border);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .go {
    height: 36px;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
  }

  .go:hover {
    background: var(--accent-soft);
  }
</style>

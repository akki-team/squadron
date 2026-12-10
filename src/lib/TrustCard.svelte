<script lang="ts">
  import { answerTrust } from './agents.svelte'
  import { errorText, t } from './i18n/index.svelte'
  import { home, projects } from './projects.svelte'
  import TrustList, { KINDS, type TrustItem } from './TrustList.svelte'
  import type { Agent, Ask } from './stream'

  let { agent, ask }: { agent: Agent; ask: Ask } = $props()

  const changed = $derived(!!ask.input.changed)
  const items = $derived<TrustItem[]>(changed ? ask.input.new : ask.input.items)
  const name = $derived(projects.list.find((p) => p.path === agent.project)?.name ?? '')
  const counts = $derived(KINDS.map((kind) => ({ kind, count: items.filter((i) => i.kind === kind).length })).filter((c) => c.count))
  let busy = $state(false)
  let error = $state('')

  async function decide(trusted: boolean) {
    busy = true
    error = ''
    try {
      await answerTrust(agent, trusted)
    } catch (e) {
      error = errorText(e)
      busy = false
    }
  }
</script>

<section class="card" aria-label={changed ? t('trust.changedTitle', { project: name }) : t('trust.title', { project: name })}>
  <div class="head">
    <span class="icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>
    </span>
    <span class="what">
      <strong>{changed ? t('trust.changedTitle', { project: name }) : t('trust.title', { project: name })}</strong>
      <small>{changed ? t('trust.changedHelp') : t('trust.help')}</small>
      <span class="mono">{home(String(ask.input.dir))}</span>
    </span>
  </div>

  <div class="counts">
    {#each counts as c (c.kind)}<span class="count"><b>{c.count}</b>{t(`trust.${c.kind}`)}</span>{/each}
  </div>

  <TrustList {items} project={agent.project} dir={String(ask.input.dir)} waiting />

  {#if !changed}<p class="also">{t('trust.also')}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <div class="actions">
    <button class="btn trust" disabled={busy} onclick={() => decide(true)}>{changed ? t('trust.trustNew') : t('trust.trustStart')}</button>
    <button class="btn restrict" disabled={busy} onclick={() => decide(false)}>{t('trust.startRestricted')}</button>
  </div>
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 18px;
    border-radius: 6px;
    background: var(--wait-bg);
    box-shadow: inset 0 0 0 1px var(--wait-border);
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .icon {
    width: 30px;
    height: 30px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: var(--accent);
    color: var(--accent-ink);
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linejoin: round;
  }

  .what {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    font-weight: 600;
    color: var(--wait-text);
  }

  small,
  .also {
    font-size: 12.5px;
    color: var(--wait-muted);
  }

  .mono {
    font: 12px var(--mono);
    color: var(--wait-text-2);
    overflow-wrap: anywhere;
  }

  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .count {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: var(--wait-note);
    box-shadow: inset 0 0 0 1px var(--wait-border);
    font-size: 12px;
    color: var(--wait-text-2);
  }

  .count b {
    font: 600 11.5px var(--mono);
    color: var(--wait-text);
  }

  .also,
  .error {
    margin: 0;
  }

  .error {
    font-size: 12.5px;
    color: var(--err-text);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .actions .btn {
    height: 34px;
  }

  .trust {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
  }

  .restrict {
    background: var(--wait-btn);
    color: var(--wait-btn-text);
  }
</style>

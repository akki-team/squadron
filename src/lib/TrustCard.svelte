<script lang="ts">
  import { answerTrust } from './agents.svelte'
  import { errorText, t, type Key } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import { home, projects } from './projects.svelte'
  import Trans from './Trans.svelte'
  import TrustList, { KINDS, type TrustItem } from './TrustList.svelte'
  import type { Agent, Ask } from './stream'

  let { agent, ask }: { agent: Agent; ask: Ask } = $props()

  const changed = $derived(!!ask.input.changed)
  const items = $derived<TrustItem[]>(changed ? ask.input.new : ask.input.items)
  const name = $derived(projects.list.find((p) => p.path === agent.project)?.name ?? '')
  const counts = $derived(KINDS.map((kind) => ({ kind, count: items.filter((i) => i.kind === kind).length })).filter((c) => c.count))
  const ICONS: Record<string, string> = { file: 'alert', hook: 'clock', allow: 'terminal', env: 'gear', mcp: 'mcp', plugin: 'plugins', command: 'terminal' }
  const cap = (kind: string) => kind[0].toUpperCase() + kind.slice(1)
  let open = $state(false)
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
    </span>
  </div>

  <div class="plain">
    {#each counts as c (c.kind)}
      <div>
        <span class="kind" aria-hidden="true"><Icon name={ICONS[c.kind]} /></span>
        <span><Trans k={`trust.plain${cap(c.kind)}` as Key}>{#snippet what()}<b>{t(`trust.what${cap(c.kind)}` as Key, { count: c.count })}</b>{/snippet}</Trans></span>
      </div>
    {/each}
  </div>

  <div class="sure">
    {#if ask.input.local}<span><Icon name="check" />{t('trust.local')}</span>{/if}
    <span><Icon name="check" />{t('trust.undo')}</span>
  </div>

  {#if open}
    <TrustList {items} project={agent.project} dir={String(ask.input.dir)} waiting />
    <span class="mono">{home(String(ask.input.dir))}</span>
    {#if !changed}<p class="also">{t('trust.also')}</p>{/if}
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  <div class="actions">
    <button class="btn trust" disabled={busy} onclick={() => decide(true)}>{changed ? t('trust.trustNew') : t('trust.trustStart')}</button>
    <button class="btn restrict" disabled={busy} onclick={() => decide(false)}>{t('trust.startRestricted')}</button>
    <button class="btn details" aria-expanded={open} onclick={() => (open = !open)}>{t('trust.details')}<Icon name="chevron" size={12} /></button>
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

  .plain {
    display: flex;
    flex-direction: column;
    border-radius: 6px;
    background: var(--wait-note);
  }

  .plain > div {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 14px;
    font-size: 13px;
    color: var(--wait-text-2);
  }

  .plain > div + div {
    border-top: 1px solid var(--wait-border);
  }

  .kind {
    width: 26px;
    height: 26px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: var(--wait-btn);
    color: var(--wait-btn-text);
  }

  .plain b {
    font-weight: 600;
    color: var(--wait-text);
  }

  .sure {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12.5px;
    color: var(--wait-muted);
  }

  .sure span {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .sure :global(svg) {
    color: var(--accent-soft);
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

  .details {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--wait-btn-text);
    box-shadow: inset 0 0 0 1px var(--wait-border);
  }

  .details[aria-expanded='true'] :global(svg) {
    transform: rotate(180deg);
  }
</style>

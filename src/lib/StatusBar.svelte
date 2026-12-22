<script lang="ts">
  import { getVersion } from '@tauri-apps/api/app'
  import { invoke } from '@tauri-apps/api/core'
  import { onMount, untrack } from 'svelte'
  import { accountOf, severalAccounts } from './accounts.svelte'
  import AccountsPanel from './AccountsPanel.svelte'
  import { clock, find, shownAgent } from './agents.svelte'
  import Avatar from './Avatar.svelte'
  import { limitsOf, type Limit } from './limits.svelte'
  import Meter from './Meter.svelte'
  import { time } from './format'
  import { checkClaude, checkNow, claude, claudeNewer, update } from './update.svelte'
  import { date, number, t, type Key } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import Updates from './Updates.svelte'
  import { ui } from './actions.svelte'
  import { updatesOf } from './extensions'
  import { catalog, extensions } from './extensions.svelte'
  import { settings } from './settings.svelte'
  import { dictation } from './dictation.svelte'
  import Processes from './Processes.svelte'
  import { login, stoppedAgents } from './login.svelte'
  import LoginPanel from './LoginPanel.svelte'

  type Load = { cpu: number; used: number; total: number }

  let load = $state<Load | null>(null)
  let version = $state('')
  let min = $state('')
  let panel = $state<{ kind: 'cpu' | 'memory'; left: number; bottom: number } | null>(null)
  let pinned = $state(false)
  let leaving: ReturnType<typeof setTimeout> | undefined

  function place(kind: 'cpu' | 'memory', anchor: HTMLElement) {
    const box = anchor.getBoundingClientRect()
    panel = { kind, left: Math.max(8, Math.min(box.left, window.innerWidth - 428)), bottom: window.innerHeight - box.top + 4 }
  }

  function enter(kind: 'cpu' | 'memory', e: MouseEvent) {
    clearTimeout(leaving)
    if (!pinned && panel?.kind !== kind) place(kind, e.currentTarget as HTMLElement)
  }

  function leave() {
    if (!pinned) leaving = setTimeout(() => (panel = null), 220)
  }

  function toggle(kind: 'cpu' | 'memory', e: MouseEvent) {
    if (pinned && panel?.kind === kind) return close()
    pinned = true
    place(kind, e.currentTarget as HTMLElement)
  }

  function close() {
    clearTimeout(leaving)
    panel = null
    pinned = false
  }

  const extensionUpdates = $derived(updatesOf(extensions.list, catalog.entries ?? [], extensions.origins, extensions.hashes).length)
  const speech = $derived(dictation.newer ? 1 : 0)
  const others = $derived(extensionUpdates + speech)
  const othersText = $derived.by(() => {
    const progress = dictation.download
    if (speech && dictation.updating === 'busy' && progress)
      return progress.total && progress.done >= progress.total ? t('shell.speechModelChecking') : t('shell.speechModelProgress', { percent: percent(progress.total ? progress.done / progress.total : 0) })
    if (speech && dictation.updating === 'error') return t('shell.speechModelFailed')
    if (!speech) return update.found ? t('shell.moreExtensions', { count: extensionUpdates }) : t('shell.extensionUpdates', { count: extensionUpdates })
    if (update.found) return t('shell.moreUpdates', { count: others })
    return extensionUpdates ? t('shell.otherUpdates', { count: others }) : t('shell.speechModelUpdate')
  })

  $effect(() => {
    void settings.claude
    const check = () => untrack(checkClaude)
    check()
    const timer = setInterval(check, 600_000)
    return () => clearInterval(timer)
  })

  onMount(() => {
    invoke<string>('min_claude_version')
      .then((v) => (min = v))
      .catch(() => {})
    getVersion()
      .then((v) => (version = v))
      .catch(() => {})
    const read = () => invoke<Load | null>('system_load').then((l) => (load = l))
    read()
    const timer = setInterval(read, 2000)
    return () => clearInterval(timer)
  })

  const gb = (bytes: number) => number(bytes / 2 ** 30, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const percent = (ratio: number) => number(ratio, { style: 'percent', maximumFractionDigits: 0 })

  const stopped = $derived(stoppedAgents().length)
  let loginAt = $state<{ left: number; bottom: number } | null>(null)

  function toggleLogin(e: MouseEvent) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    loginAt = loginAt ? null : { left: Math.max(8, Math.min(box.left, innerWidth - 428)), bottom: innerHeight - box.top + 6 }
  }

  $effect(() => {
    if (!stopped && !login.step) loginAt = null
  })

  const account = $derived(accountOf((find(shownAgent() ?? '')?.options ?? settings.defaults).account))
  const limits = $derived(limitsOf(account.id))
  let accountsAt = $state<{ right: number; bottom: number } | null>(null)

  function toggleAccounts(e: MouseEvent) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    accountsAt = accountsAt ? null : { right: Math.max(8, innerWidth - box.right - 160), bottom: innerHeight - box.top + 6 }
  }

  function resets(at: number, soon: Key, later: Key) {
    return Math.abs(at - clock.now) < 20 * 3600_000 ? t(soon, { time: time(at) }) : t(later, { day: date(at, { weekday: 'short' }), time: time(at) })
  }

  const windows = $derived(
    (
      [
        [t('shell.limitSession'), t('shell.limitSessionHint'), limits.five_hour],
        [t('shell.limitWeek'), t('shell.limitWeekHint'), limits.seven_day],
      ] as [string, string, Limit | undefined][]
    ).filter((w): w is [string, string, Limit] => !!w[2]),
  )
</script>

<footer class="status">
  {#if stopped || login.step}
    <button class="signed-out" class:ok={login.step === 'done'} aria-haspopup="dialog" aria-expanded={!!loginAt} onclick={toggleLogin}>
      <Icon name={login.step === 'done' ? 'check' : 'lock'} size={12} />
      {#if login.step === 'waiting'}{t('shell.loginSigningIn')}
      {:else if login.step === 'done'}{t('shell.loginSignedIn')}
      {:else}{t('shell.loginStopped', { count: stopped })}{/if}
    </button>
  {/if}
  {#if version}<span class="item">Squadron <span class="mono">{version}</span></span>{/if}
  {#if claude.current && min && claude.current.localeCompare(min, undefined, { numeric: true }) < 0}
    <span class="item" title={t('shell.claudeTooOldTitle', { min })}>Claude Code <span class="mono">{claude.current}</span><span class="too-old">{t('shell.claudeTooOld')}</span></span>
  {/if}
  {#if claudeNewer() || claude.status === 'busy'}
    <button class="claude-update" onclick={checkNow}>
      {#if claude.status === 'busy'}<span class="spin" aria-hidden="true"></span>{t('shell.claudeUpdating')}{:else}<Icon name="terminal" size={12} />Claude Code {claude.latest}{/if}
    </button>
  {/if}
  {#if load}
    <button
      class="item load"
      aria-label={t('shell.processorLoad')}
      aria-expanded={panel?.kind === 'cpu'}
      aria-pressed={pinned && panel?.kind === 'cpu'}
      onmouseenter={(e) => enter('cpu', e)}
      onmouseleave={leave}
      onclick={(e) => toggle('cpu', e)}
    >
      {t('shell.cpu')} <Meter ratio={load.cpu / 100} /><span class="mono">{percent(load.cpu / 100)}</span>
    </button>
    <button
      class="item load"
      aria-label={t('shell.memoryInUse')}
      aria-expanded={panel?.kind === 'memory'}
      aria-pressed={pinned && panel?.kind === 'memory'}
      onmouseenter={(e) => enter('memory', e)}
      onmouseleave={leave}
      onclick={(e) => toggle('memory', e)}
    >
      {t('shell.memory')} <Meter ratio={load.used / load.total} /><span class="mono">{t('shell.gigabytes', { used: gb(load.used), total: gb(load.total) })}</span>
    </button>
  {/if}
  {#if update.checking && !ui.updates}
    <button class="item checking" onclick={() => (ui.updates = true)}><span class="spin" aria-hidden="true"></span>{t('shell.checkingUpdates')}</button>
  {/if}
  {#if update.found || others}
    <button class="updates" title={update.error || undefined} onclick={() => (ui.updates = true)}>
      {#if update.found}
        <span class="squadron">
          {#if update.progress !== null}
            {t('shell.downloading', { version: update.found.version, percent: percent(update.progress) })}
          {:else if update.error}
            {t('shell.updateFailed')}
          {:else if others}
            Squadron {update.found.version}
          {:else}
            {t('shell.updateAvailable', { version: update.found.version })}
          {/if}
        </span>
      {/if}
      {#if others}
        <span class="extensions">{othersText}</span>
      {/if}
    </button>
  {:else if update.checked}
    <span class="item up-to-date"><Icon name="check" size={11} />{t('shell.allUpToDate')}</span>
  {/if}
  <span class="spacer"></span>
  {#if severalAccounts()}
    <button class="item who" aria-haspopup="dialog" aria-expanded={!!accountsAt} title={t('settings.claudeAccounts')} onclick={toggleAccounts}>
      <Avatar name={account.email} size={16} />{account.email}
    </button>
  {/if}
  <span class="limits">
    {#each windows as [label, hint, limit] (label)}
      {@const at = limit.resetsAt * 1000}
      <span class="item" title={hint}>
        {label}
        {#if at > clock.now}
          <Meter ratio={limit.utilization} /><span class="mono">{percent(limit.utilization)}</span>
          <span class="reset">{resets(at, 'shell.resetsTime', 'shell.resetsDay')}</span>
        {:else}
          <span class="reset">{resets(at, 'shell.resetAtTime', 'shell.resetAtDay')}</span>
        {/if}
      </span>
    {:else}
      <span class="item reset">{t('shell.planUsageEmpty')}</span>
    {/each}
  </span>
</footer>

{#if ui.updates}<Updates onclose={() => (ui.updates = false)} />{/if}

{#if loginAt}<LoginPanel {...loginAt} onclose={() => (loginAt = null)} />{/if}

{#if accountsAt && severalAccounts()}<AccountsPanel current={account.id} {...accountsAt} />{/if}

{#if panel}
  {#key panel.kind}
    <Processes kind={panel.kind} left={panel.left} bottom={panel.bottom} onenter={() => clearTimeout(leaving)} onleave={leave} onclose={close} />
  {/key}
{/if}

<svelte:window
  onclick={(e) => {
    if (panel && !(e.target as HTMLElement).closest('.load, .processes')) close()
    if (accountsAt && !(e.target as HTMLElement).closest('.who, .accounts-panel')) accountsAt = null
    if (loginAt && !(e.target as HTMLElement).closest('.signed-out, .login-panel')) loginAt = null
  }}
  onkeydown={(e) => {
    if (e.key !== 'Escape') return
    if (panel) close()
    accountsAt = null
    loginAt = null
  }}
/>

<style>
  .status {
    display: flex;
    align-items: center;
    gap: 18px;
    flex-shrink: 0;
    height: 26px;
    padding: 0 14px;
    border-top: 1px solid var(--border);
    background: var(--bg-sidebar);
    color: var(--text-dim);
    font-size: 11.5px;
    white-space: nowrap;
    overflow: hidden;
  }

  .item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .mono {
    color: var(--text-2);
  }

  .load,
  .who {
    height: 20px;
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 3px;
    color: inherit;
    font: inherit;
  }

  .who {
    color: var(--text-2);
  }

  .load:hover,
  .who:hover,
  .who[aria-expanded='true'],
  .load[aria-expanded='true'] {
    background: var(--surface-2);
  }

  .signed-out {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 20px;
    padding: 0 7px;
    border-radius: 3px;
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err-text);
    font: inherit;
    font-weight: 600;
  }

  .signed-out:hover,
  .signed-out[aria-expanded='true'] {
    background: #3a2420;
  }

  .signed-out.ok {
    background: var(--ok-bg);
    box-shadow: inset 0 0 0 1px var(--ok-line);
    color: var(--ok-text);
  }

  .signed-out :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .claude-update {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 20px;
    padding: 0 8px;
    border-radius: 3px;
    background: var(--wait-bg);
    box-shadow: inset 0 0 0 1px var(--wait-border);
    color: var(--wait-btn-text);
    font: inherit;
    font-weight: 600;
  }

  .claude-update:hover {
    background: var(--wait-btn);
  }

  .updates {
    display: inline-flex;
    height: 20px;
    border-radius: 3px;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px var(--wait-border);
    font-size: 11.5px;
    font-weight: 600;
  }

  .updates span {
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
  }

  .squadron {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .extensions {
    background: var(--wait-bg);
    color: var(--wait-btn-text);
  }

  .updates:hover .squadron {
    background: var(--accent-soft);
  }

  .updates:hover .extensions {
    background: var(--wait-btn);
  }

  .checking {
    height: 20px;
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 3px;
    color: var(--text-2);
    font: inherit;
  }

  .checking:hover {
    background: var(--surface-2);
  }

  .spin {
    width: 10px;
    height: 10px;
    border: 1.5px solid var(--surface-5);
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .up-to-date {
    color: var(--ok-text);
    animation: fade 3s forwards;
  }

  @keyframes fade {
    70% {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }

  .too-old {
    color: var(--err-text);
  }

  .limits {
    display: inline-flex;
    align-items: center;
    gap: 18px;
  }

  .spacer {
    flex: 1;
  }

  .reset {
    color: var(--text-faint);
  }
</style>

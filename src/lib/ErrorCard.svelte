<script lang="ts">
  import { accountOf, everyAccount, OWN, severalAccounts } from './accounts.svelte'
  import { ui } from './actions.svelte'
  import Icon from './Icon.svelte'
  import { copyText } from './clipboard'
  import { invoke } from '@tauri-apps/api/core'
  import { open } from '@tauri-apps/plugin-dialog'
  import { clock, reload, retry, send } from './agents.svelte'
  import LimitCard from './LimitCard.svelte'
  import { exhausted, limitHit } from './limits.svelte'
  import { cancelSignIn, login, sendCode, signIn, type Method } from './login.svelte'
  import { time } from './format'
  import { t, type Key } from './i18n/index.svelte'
  import Trans from './Trans.svelte'
  import type { Agent, Entry } from './stream'

  let { agent, entry }: { agent: Agent; entry: Extract<Entry, { kind: 'error' }> } = $props()

  const live = $derived(agent.status === 'error' && agent.entries.findLast((e) => e.kind === 'error') === entry)

  const others = $derived(limitHit(entry.message) ? everyAccount().filter((a) => a.id !== (entry.account ?? OWN) && !exhausted(a.id, clock.now)) : [])

  let path = $state('')
  let copied = $state('')
  let code = $state('')
  let menu = $state(false)
  let details = $state(false)

  const done = $derived(entry.login && !entry.account && login.step === 'done' && login.retried.includes(agent.id) && agent.entries.findLast((e) => e.kind === 'error' && e.login) === entry)
  const waiting = $derived(live && !entry.account && login.step === 'waiting')

  const methods: { id: Method; label: Key; hint: Key; action: Key }[] = [
    { id: 'claudeai', label: 'agent.methodClaude', hint: 'agent.methodClaudeHint', action: 'agent.signIn' },
    { id: 'console', label: 'agent.methodConsole', hint: 'agent.methodConsoleHint', action: 'agent.signInConsole' },
    { id: 'sso', label: 'agent.methodSso', hint: 'agent.methodSsoHint', action: 'agent.signInSso' },
  ]
  const method = $derived(methods.find((m) => m.id === login.method) ?? methods[0])

  async function copy(text: string, what = 'error') {
    await copyText(text)
    copied = what
    setTimeout(() => (copied = ''), 1500)
  }

  function pick(id: Method) {
    login.method = id
    menu = false
  }

  async function submitCode(event: SubmitEvent) {
    event.preventDefault()
    if (!code.trim()) return
    await sendCode(code).catch(() => {})
    code = ''
  }

  async function browse() {
    const chosen = await open({ directory: false })
    if (typeof chosen === 'string') path = chosen
  }

  async function useClaude() {
    await invoke('set_claude_path', { path })
    retry(agent.id)
  }
</script>

{#if others.length || (!live && severalAccounts() && limitHit(entry.message))}
<LimitCard {agent} {entry} {others} {live} />
{:else}
<section class="card" class:ok={done} role="alert" aria-labelledby="error-{entry.at}">
  {#if entry.missing}
    <div class="title">
      <span class="icon" aria-hidden="true">
        <Icon name="terminal" size={16} />
      </span>
      <h2 id="error-{entry.at}">{t('agent.claudeNotFound')}</h2>
    </div>
    {#if live}
      <p><Trans k="agent.claudeNotInPath">{#snippet command()}<code>claude</code>{/snippet}</Trans></p>
      <label for="path-{entry.at}">{t('agent.executablePath')}</label>
      <div class="row">
        <input id="path-{entry.at}" class="field" bind:value={path} placeholder="/home/user/.local/bin/claude" spellcheck="false" />
        <button class="btn btn-danger" onclick={browse}>{t('common.browse')}</button>
      </div>
      <div class="row">
        <button class="btn btn-primary" onclick={useClaude}>{t('common.retry')}</button>
        <a href="https://docs.claude.com/en/docs/claude-code/setup" target="_blank" rel="noreferrer">{t('agent.installClaudeCode')}</a>
      </div>
    {/if}
  {:else if entry.login}
    <div class="title">
      <span class="icon" aria-hidden="true">
        <Icon name={done ? 'check' : 'lock'} size={16} />
      </span>
      <h2 id="error-{entry.at}">
        {#if entry.account}{t('agent.accountSignedOut', { account: accountOf(entry.account).email })}
        {:else if done}{t('agent.signedInAs', { account: login.email || accountOf().email })}
        {:else if waiting}{t('agent.signingIn')}
        {:else}{t('agent.notLoggedIn')}{/if}
      </h2>
    </div>
    {#if live && entry.account}
      <p>{t('agent.accountSignedOutHint')}</p>
      <div class="row">
        <button class="btn btn-primary" onclick={() => (ui.settings = 'claude')}>{t('agent.accountSettings')}</button>
        <button class="btn btn-danger" onclick={() => retry(agent.id)}>{t('common.retry')}</button>
        <span class="raw">{entry.message}</span>
      </div>
    {:else if done}
      <p>{t('agent.signedInRetrying')}</p>
    {:else if waiting}
      <div class="wait" role="status">
        <span class="spin" aria-hidden="true"></span>
        <span class="txt">
          <strong>{login.url ? t('agent.approveInBrowser') : t('agent.openingBrowser')}</strong>
          {#if login.url}<small>{login.url}</small>{/if}
        </span>
        {#if login.url}
          <button class="btn btn-ghost" onclick={() => copy(login.url, 'link')}><Icon name="copy" />{copied === 'link' ? t('common.copied') : t('agent.copyLink')}</button>
          <button class="btn btn-ghost" onclick={() => invoke('open_link', { url: login.url }).catch(() => {})}><Icon name="external" />{t('agent.openAgain')}</button>
        {/if}
      </div>
      <form class="code" onsubmit={submitCode}>
        <label for="code-{entry.at}">{t('agent.loginCode')}</label>
        <div class="row">
          <input id="code-{entry.at}" class="field" bind:value={code} placeholder={t('agent.loginCodePlaceholder')} spellcheck="false" autocomplete="off" />
          <button class="btn btn-primary" disabled={!code.trim()}>{t('agent.loginContinue')}</button>
          <button type="button" class="btn btn-danger" onclick={cancelSignIn}>{t('common.cancel')}</button>
        </div>
      </form>
    {:else if live}
      <p>{login.step === 'failed' ? t('agent.loginFailed') : t('agent.loginHint')}</p>
      <div class="row">
        <span class="split">
          <button class="btn btn-primary" onclick={signIn}><Icon name="external" />{t(method.action)}</button>
          <button class="btn btn-primary more" aria-label={t('agent.loginMethod')} aria-haspopup="menu" aria-expanded={menu} onclick={() => (menu = !menu)}><Icon name="chevron" /></button>
          {#if menu}
            <div class="menu" role="menu">
              {#each methods as m (m.id)}
                <button role="menuitemradio" aria-checked={m.id === login.method} onclick={() => pick(m.id)}>
                  <span class="tick">{#if m.id === login.method}<Icon name="check" />{/if}</span>
                  <span class="label"><strong>{t(m.label)}</strong><small>{t(m.hint)}</small></span>
                </button>
              {/each}
            </div>
          {/if}
        </span>
        <button class="btn btn-danger" onclick={() => retry(agent.id)}>{t('common.retry')}</button>
        <span class="grow"></span>
        <button class="fold" aria-expanded={details} onclick={() => (details = !details)}><Icon name="next" />{t('agent.loginDetails')}</button>
      </div>
      {#if details}
        <pre>{#if login.step === 'failed' && login.error}{login.error}{'\n\n'}{/if}{entry.message}</pre>
        <div class="row">
          <pre class="command"><span>$</span> claude auth login</pre>
          <button class="btn btn-danger" onclick={() => copy('claude auth login', 'command')}>{copied === 'command' ? t('common.copied') : t('agent.copyCommand')}</button>
        </div>
      {/if}
    {:else}
      <p>{entry.message}</p>
    {/if}
  {:else}
    <div class="title">
      <span class="icon" aria-hidden="true">
        <Icon name="warning" size={16} />
      </span>
      <span class="head">
        <h2 id="error-{entry.at}">{t('agent.sessionStopped')}</h2>
        <small>{time(entry.at)}</small>
      </span>
    </div>
    <pre>{entry.message}</pre>
    {#if live}
      <p>{t('agent.sessionStoppedHint')}</p>
      <div class="row">
        <button class="btn btn-primary" onclick={() => send(agent.id, t('agent.continue'))}>{t('agent.continue')}</button>
        <button class="btn btn-danger" onclick={() => reload(agent.id)}>{t('common.reload')}</button>
        <button class="btn btn-danger" onclick={() => copy(entry.message)}>{copied === 'error' ? t('common.copied') : t('agent.copyError')}</button>
      </div>
    {/if}
  {/if}
</section>
{/if}

<svelte:window
  onclick={(e) => {
    if (menu && !(e.target as HTMLElement).closest('.split')) menu = false
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') menu = false
  }}
/>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 18px;
    border-radius: 6px;
    background: var(--err-bg);
    box-shadow: 0 0 0 1px var(--err-border);
  }

  .card.ok {
    background: var(--ok-bg);
    box-shadow: 0 0 0 1px var(--ok-line);
  }

  .card.ok .icon {
    background: var(--ok);
    color: var(--ink);
  }

  .card.ok p {
    color: var(--ok-text);
  }

  .title {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-strong);
  }

  small {
    font-size: 12.5px;
    color: var(--err-muted);
  }

  .icon {
    width: 30px;
    height: 30px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--err);
    color: var(--err-ink);
  }

  .icon :global(svg.icon),
  .btn :global(svg.icon),
  .fold :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: var(--err-muted);
  }

  code {
    padding: 1px 5px;
    border-radius: 3px;
    background: #3a2420;
    color: #f8d5cc;
    font-size: 12.5px;
  }

  pre {
    margin: 0;
    padding: 10px 12px;
    border-radius: 4px;
    background: var(--err-pre);
    font-size: 12px;
    line-height: 1.6;
    color: var(--err-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  pre span {
    color: #c99a90;
  }

  label {
    font-size: 12.5px;
    font-weight: 600;
    color: #f8d5cc;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .field {
    height: 38px;
    background: var(--err-pre);
    box-shadow: inset 0 0 0 1px #6b3a33;
    font: 12.5px var(--mono);
  }

  .btn {
    height: 36px;
  }

  .btn-danger {
    background: #3a2420;
    color: #f8d5cc;
  }

  a {
    font-size: 12.5px;
  }

  .grow {
    flex: 1;
  }

  .split {
    position: relative;
    display: inline-flex;
  }

  .split .btn:first-child {
    border-radius: 4px 0 0 4px;
  }

  .split .more {
    width: 32px;
    padding: 0;
    border-radius: 0 4px 4px 0;
    box-shadow: inset 1px 0 0 rgba(26, 21, 19, 0.25);
  }

  .menu {
    position: absolute;
    top: 40px;
    left: 0;
    z-index: 5;
    min-width: 250px;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      inset 0 0 0 1px var(--border-strong),
      0 12px 32px rgba(0, 0, 0, 0.45);
  }

  .menu button {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    width: 100%;
    padding: 7px 10px;
    border-radius: 4px;
    text-align: left;
    color: var(--text);
  }

  .menu button:hover {
    background: var(--menu-hover);
  }

  .tick {
    width: 14px;
    flex: none;
    padding-top: 2px;
    color: var(--accent-soft);
  }

  .menu .label {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .menu strong {
    font-size: 13px;
    font-weight: 600;
  }

  .menu small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 4px;
    background: var(--err-pre);
  }

  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .txt strong {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-strong);
  }

  .txt small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 11.5px var(--mono);
    color: #c99a90;
  }

  .spin {
    flex: none;
    width: 14px;
    height: 14px;
    border: 2px solid var(--surface-5);
    border-top-color: var(--ok);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  .wait .btn-ghost {
    height: 30px;
    color: #f8d5cc;
    box-shadow: inset 0 0 0 1px var(--err-border);
  }

  .code {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .code .field {
    flex: 1;
    height: 36px;
    box-shadow: inset 0 0 0 1px var(--err-border);
  }

  .code .field:focus {
    box-shadow: inset 0 0 0 2px var(--border-focus);
  }

  .fold {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 12.5px;
    color: #c99a90;
  }

  .fold:hover {
    background: #3a2420;
  }

  .fold :global(svg.icon) {
    transition: transform 0.15s;
  }

  .fold[aria-expanded='true'] :global(svg.icon) {
    transform: rotate(90deg);
  }

  .command {
    flex: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }

  .raw {
    flex: 1;
    text-align: right;
    font: 11.5px var(--mono);
    color: #c99a90;
  }
</style>

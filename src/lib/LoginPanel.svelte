<script lang="ts">
  import { accountOf } from './accounts.svelte'
  import { agents, show } from './agents.svelte'
  import { copyText } from './clipboard'
  import { t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import { cancelSignIn, login, signIn, stoppedAgents } from './login.svelte'
  import ProjectMark from './ProjectMark.svelte'
  import { projects } from './projects.svelte'

  let { left, bottom, onclose }: { left: number; bottom: number; onclose: () => void } = $props()

  let copied = $state(false)

  const done = $derived(login.step === 'done')
  const list = $derived(done ? agents.list.filter((a) => login.retried.includes(a.id)) : stoppedAgents())

  async function copy() {
    await copyText(login.url)
    copied = true
    setTimeout(() => (copied = false), 1500)
  }
</script>

<div class="login-panel" role="dialog" aria-labelledby="login-panel-title" style:left="{left}px" style:bottom="{bottom}px">
  <h3 id="login-panel-title">{done ? t('shell.loginPanelDone') : t('agent.notLoggedIn')}</h3>
  <p>
    {#if done}{t('shell.loginPanelRetried', { account: login.email || accountOf().email })}
    {:else if login.step === 'waiting'}{t('shell.loginPanelWaiting')}
    {:else if login.step === 'failed'}{t('agent.loginFailed')}
    {:else}{t('shell.loginPanelHint')}{/if}
  </p>
  {#if list.length}
    <div class="agents">
      {#each list as agent (agent.id)}
        {@const project = projects.list.find((p) => p.path === agent.project)}
        <button
          class="agent"
          onclick={() => {
            show(agent)
            onclose()
          }}
        >
          {#if project}<ProjectMark {project} size={14}><span class="square" aria-hidden="true" style:background={project.color}></span></ProjectMark>{/if}
          <span class="name">{agent.name}</span>
          <span class="state" class:ok={done}>{done ? t('shell.loginAgentResumed') : t('shell.loginAgentStopped')}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if login.step === 'waiting'}
    <div class="wait" role="status">
      <span class="spin" aria-hidden="true"></span>
      <span class="txt">
        <strong>{login.url ? t('agent.approveInBrowser') : t('agent.openingBrowser')}</strong>
        {#if login.url}<small>{login.url}</small>{/if}
      </span>
      {#if login.url}<button class="btn btn-ghost" onclick={copy}><Icon name="copy" />{copied ? t('common.copied') : t('agent.copyLink')}</button>{/if}
    </div>
    <div class="row"><button class="btn btn-ghost" onclick={cancelSignIn}>{t('common.cancel')}</button></div>
  {:else if !done}
    <div class="row"><button class="btn btn-primary" onclick={signIn}><Icon name="external" />{t(login.method === 'console' ? 'agent.signInConsole' : login.method === 'sso' ? 'agent.signInSso' : 'agent.signIn')}</button></div>
  {/if}
</div>

<style>
  .login-panel {
    position: fixed;
    z-index: 40;
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 420px;
    max-width: calc(100vw - 16px);
    max-height: 60vh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 14px;
    border-radius: 8px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text-strong);
  }

  p {
    margin: 0;
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .agents {
    display: flex;
    flex-direction: column;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .agent {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 32px;
    padding: 0 12px;
    font-size: 12.5px;
    color: var(--text-2);
    text-align: left;
  }

  .agent + .agent {
    border-top: 1px solid var(--border);
  }

  .agent:hover {
    background: var(--surface-2);
  }

  .square {
    width: 10px;
    height: 10px;
    flex: none;
    border-radius: 3px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .state {
    font-size: 11.5px;
    color: var(--err-text);
  }

  .state.ok {
    color: var(--ok-text);
  }

  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 4px;
    background: var(--surface-2);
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
    color: var(--text-faint);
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

  .row {
    display: flex;
    gap: 8px;
  }

  .btn {
    height: 34px;
  }

  .btn-ghost {
    height: 30px;
  }

  .btn :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
</style>

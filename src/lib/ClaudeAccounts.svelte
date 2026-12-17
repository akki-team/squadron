<script lang="ts">
  import { accountOf, addAccount, cancelAccount, dropAccount, everyAccount, knownAccount, OWN, severalAccounts, type ClaudeAccount } from './accounts.svelte'
  import AccountRow from './AccountRow.svelte'
  import { agents, setOptions } from './agents.svelte'
  import { ask } from './asking.svelte'
  import { errorText, t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import { forgetLimits } from './limits.svelte'
  import { editProject, projects } from './projects.svelte'
  import Select from './Select.svelte'
  import { patchSettings, settings } from './settings.svelte'

  let step = $state<'' | 'email' | 'waiting'>('')
  let email = $state('')
  let failed = $state('')
  let cancelled = false

  const all = $derived(everyAccount())

  const withDefault = (account?: string) => {
    const { account: _, ...defaults } = $state.snapshot(settings.defaults)
    return patchSettings({ defaults: { ...defaults, ...(account ? { account } : {}) } })
  }

  async function signIn(event: SubmitEvent) {
    event.preventDefault()
    step = 'waiting'
    failed = ''
    cancelled = false
    try {
      await addAccount(email.trim())
      step = email = ''
    } catch (e) {
      step = 'email'
      if (!cancelled) failed = errorText(e)
    }
  }

  function cancel() {
    cancelled = true
    failed = ''
    if (step === 'waiting') cancelAccount()
    else step = ''
  }

  async function remove(account: ClaudeAccount) {
    if (!(await ask(t('settings.accountRemoveText', { account: account.email, own: accountOf(OWN).email }), { title: t('settings.accountRemoveTitle'), okLabel: t('common.remove'), danger: true }))) return
    failed = ''
    try {
      for (const agent of agents.list)
        if (agent.options.account === account.id) {
          const { account: _, ...options } = $state.snapshot(agent.options)
          await setOptions(agent.id, options)
        }
      for (const project of projects.list)
        if (project.defaults?.account === account.id) {
          const { account: _, ...defaults } = $state.snapshot(project.defaults)
          await editProject(project.path, { defaults })
        }
      if (settings.defaults.account === account.id) await withDefault()
      await dropAccount(account.id)
      forgetLimits(account.id)
    } catch (e) {
      failed = errorText(e)
    }
  }
</script>

<h3>{t('settings.accounts')}</h3>
<div class="options">
  {#if severalAccounts()}
    <div class="option">
      <span class="label"><strong>{t('settings.accountDefault')}</strong><small>{t('settings.accountDefaultHint')}</small></span>
      <Select
        label={t('settings.accountDefault')}
        value={knownAccount(settings.defaults.account) ?? OWN}
        options={all.map((a) => ({ value: a.id, label: a.email }))}
        onpick={(id) => withDefault(id === OWN ? undefined : id).catch((e) => (failed = errorText(e)))}
      />
    </div>
  {/if}
  {#each all as account (account.id)}
    <div class="one">
      <AccountRow {account}>
        {#snippet action()}
          {#if account.id !== OWN}
            <button class="remove" aria-label={t('settings.accountRemove', { account: account.email })} title={t('settings.accountRemove', { account: account.email })} onclick={() => remove(account)}><Icon name="trash" /></button>
          {:else if severalAccounts()}
            <span class="remove" aria-hidden="true"></span>
          {/if}
        {/snippet}
      </AccountRow>
    </div>
  {/each}
</div>
{#if step}
  <form class="adding" onsubmit={signIn}>
    <p>{t('settings.accountAddText')}</p>
    <div class="row">
      {#if step === 'waiting'}
        <span class="spin" aria-hidden="true"></span>
        <span class="wait" role="status">{t('settings.accountWaiting', { account: email.trim() })}</span>
      {:else}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="field" type="email" required autofocus aria-label={t('settings.accountEmail')} placeholder={t('settings.accountEmail')} bind:value={email} />
      {/if}
      <button type="button" class="btn btn-secondary" onclick={cancel}>{t('common.cancel')}</button>
      {#if step === 'email'}
        <button class="btn btn-primary"><Icon name="external" />{t('settings.accountSignIn')}</button>
      {/if}
    </div>
  </form>
{:else}
  <button class="new" onclick={() => (step = 'email')}><Icon name="plus" />{t('settings.accountAdd')}</button>
{/if}
{#if failed}<p class="bad" role="alert">{failed}</p>{/if}

<style>
  h3 {
    margin: 6px 0 -2px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .options {
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 8px 14px;
  }

  .option :global(.select) {
    flex: none;
    width: 260px;
  }

  .option + .one,
  .one + .one {
    border-top: 1px solid var(--border);
  }

  .label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .label strong {
    font-size: 13px;
    font-weight: 600;
  }

  .label small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .remove {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin-right: -4px;
    border-radius: 4px;
    color: var(--text-dim);
  }

  button.remove:hover {
    background: var(--surface-3);
    color: var(--err-text);
  }

  .new {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 38px;
    border: 1px dashed var(--border-dashed);
    border-radius: 4px;
    font-size: 12.5px;
    color: var(--text-2);
  }

  .new:hover {
    border-color: var(--border-focus);
    background: var(--surface-1);
  }

  .adding {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .adding p {
    margin: 0;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--text-2);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .row .field,
  .wait {
    flex: 1;
    min-width: 0;
  }

  .row .field {
    height: 32px;
    padding: 0 10px;
    font-size: 12.5px;
  }

  .row .btn {
    flex: none;
    gap: 6px;
    height: 32px;
  }

  .wait {
    overflow-wrap: anywhere;
    font-size: 12.5px;
    color: var(--text-dim);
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

  .bad {
    margin: 0;
    font-size: 12.5px;
    color: var(--err-text);
  }

  .new :global(svg.icon),
  .remove :global(svg.icon),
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

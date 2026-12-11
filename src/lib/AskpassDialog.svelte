<script lang="ts">
  import Icon from './Icon.svelte'
  import { SETTLE_MS } from './asking.svelte'
  import { asked, reply } from './askpass.svelte'
  import { find } from './agents.svelte'
  import { t } from './i18n/index.svelte'
  import { projects } from './projects.svelte'

  const current = $derived(asked.list[0])
  const agent = $derived(current && find(current.agent))
  let dialog = $state<HTMLDialogElement>()
  let refuse = $state<HTMLButtonElement>()
  let ready = false

  $effect(() => {
    if (!current && dialog?.open) dialog.close()
    if (!current || !dialog) return
    if (!dialog.open) dialog.showModal()
    refuse?.focus()
    ready = false
    const timer = setTimeout(() => (ready = true), SETTLE_MS)
    return () => clearTimeout(timer)
  })

  function answer(yes: boolean) {
    if (yes && !ready) return
    if (current) reply(current, yes)
  }
</script>

{#if current}
  <dialog bind:this={dialog} aria-labelledby="askpass-title" oncancel={(e) => (e.preventDefault(), answer(false))}>
    <form method="dialog" onsubmit={(e) => (e.preventDefault(), answer(true))}>
      <div class="head">
        <span class="icon" aria-hidden="true">
          <Icon name="lock" size={16} />
        </span>
        <div>
          <h1 id="askpass-title">{t('shell.questionAsked')}</h1>
          <p class="who">{t('shell.passwordFrom', { agent: agent?.name ?? '?', project: projects.list.find((p) => p.path === agent?.project)?.name ?? '' })}</p>
        </div>
      </div>
      {#if current.command}
        <div class="command"><small>{t('shell.runningNow')}</small>{current.command}</div>
      {/if}
      <p class="prompt">{current.prompt.trim()}</p>
      <div class="foot">
        <button bind:this={refuse} type="button" class="btn btn-secondary" onclick={() => answer(false)}>{t('shell.no')}</button>
        <button type="submit" class="btn btn-primary">{t('shell.yes')}</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  dialog {
    width: 460px;
    max-width: calc(100vw - 48px);
    padding: 0;
    border: none;
    border-radius: 10px;
    background: var(--bg-main);
    color: var(--text);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 30px 80px rgba(0, 0, 0, 0.6);
  }

  dialog::backdrop {
    background: var(--overlay);
  }

  .head {
    display: flex;
    gap: 12px;
    padding: 18px 20px 4px;
  }

  .icon {
    flex: none;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent);
  }

  .icon :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--text-strong);
  }

  .who {
    margin: 2px 0 0;
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .command {
    margin: 12px 20px;
    padding: 9px 12px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface-1);
    font: 12.5px var(--mono);
    color: var(--text-strong);
    overflow-wrap: anywhere;
  }

  .command small {
    display: block;
    margin-bottom: 3px;
    font: 11px var(--sans);
    color: var(--text-faint);
  }

  .prompt {
    margin: 12px 20px 0;
    white-space: pre-wrap;
    font: 12px var(--mono);
    color: var(--text-muted);
  }



  .foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
    padding: 12px 20px;
    border-top: 1px solid var(--border);
    background: var(--surface-1);
    font-size: 11.5px;
    color: var(--text-faint);
  }

</style>

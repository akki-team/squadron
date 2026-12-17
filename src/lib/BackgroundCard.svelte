<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { clock, stopWait } from './agents.svelte'
  import { duration } from './format'
  import { t } from './i18n/index.svelte'
  import Icon from './Icon.svelte'
  import StatusIcon from './StatusIcon.svelte'
  import TaskOutput from './TaskOutput.svelte'
  import { pullWait } from './pulls.svelte'
  import { calls, folded, type Agent } from './stream'

  let { agent, onterminal }: { agent: Agent; onterminal: (command: string) => void } = $props()

  const wait = $derived(pullWait(agent))
  const merge = $derived(wait?.merge ? wait.pull : null)
  const own = $derived(agent.pullWait)
  const plain = $derived(!merge && !own)
  const fold = (value: boolean) => agent.background.forEach((b) => (b.folded = value))
  const started = $derived(own?.since ?? Math.min(...agent.background.map((b) => b.started)))
  const commandOf = (id: string) => String(calls(agent).find((c) => c.id === id)?.input?.command ?? '')
</script>

{#if plain && folded(agent)}
  <button class="tucked" aria-expanded="false" onclick={() => fold(false)}>
    <span class="chevron" aria-hidden="true"><Icon name="next" size={12} /></span>
    <span aria-hidden="true"><StatusIcon status="background" size={12} /></span>
    <span class="gist">{t('conversation.tuckedTasks', { count: agent.background.length })}<span class="names"> — {agent.background.map((b) => b.name).join(', ')}</span></span>
    <span class="mono">{duration(clock.now - started)}</span>
  </button>
{:else}
<section class="background" class:merge aria-label={t('conversation.inBackground')}>
  <div class="head">
    {#if merge}
      <span class="icon" aria-hidden="true"><Icon name="pull" size={15} /></span>
      <span class="what">
        <strong>{t('conversation.pullMergeWait', { number: String(merge.number) })}</strong>
        <small>{t('conversation.pullMergeResumes')}</small>
      </span>
      <span class="mono">{duration(clock.now - started)}</span>
      {#if merge.url}<button class="btn open" onclick={() => invoke('open_link', { url: merge.url })}>{t('conversation.openPullPage')}</button>{/if}
      {#if own}<button class="btn btn-secondary" onclick={() => stopWait(agent)}>{t('conversation.stopWait')}</button>{/if}
    {:else if own}
      <span class="icon" aria-hidden="true"><StatusIcon status="background" size={16} /></span>
      <span class="what">
        <strong>{t(wait?.auto ? 'conversation.pullAutoMergeWait' : 'conversation.pullChecksWait', { number: String(own.number) })}</strong>
        <small>{t(wait?.auto ? 'conversation.pullAutoMergeResumes' : 'conversation.pullChecksResumes')}</small>
      </span>
      <span class="mono">{duration(clock.now - started)}</span>
      {#if own.url}<button class="btn btn-secondary" onclick={() => invoke('open_link', { url: own.url })}>{t('conversation.openPullPage')}</button>{/if}
      <button class="btn btn-secondary" onclick={() => stopWait(agent)}>{t('conversation.stopWait')}</button>
    {:else}
      <span class="icon" aria-hidden="true"><StatusIcon status="background" size={16} /></span>
      <span class="what">
        <strong>{t('conversation.inBackground')}</strong>
        <small>{t('conversation.resumesAlone')}</small>
      </span>
      <span class="mono">{duration(clock.now - started)}</span>
      <button class="btn btn-ghost" title={t('conversation.hideTaskHelp')} onclick={() => fold(true)}><Icon name="eye-off" size={12} />{t('conversation.hideTask')}</button>
    {/if}
  </div>
  {#each agent.background as task (task.id)}
    {@const command = commandOf(task.toolUseId)}
    <div class="task">
      <div class="row">
        <button class="toggle" aria-expanded={!!task.open} onclick={() => (task.open = !task.open)}>
          <span class="chevron" aria-hidden="true"><Icon name="next" size={12} /></span>
          <span class="name">
            <span>{task.name}</span>
            {#if !task.open}<span class="command">{command}</span>{/if}
          </span>
        </button>
        <span class="mono">{duration(clock.now - task.started)}</span>
        <button class="btn btn-secondary" onclick={() => invoke('stop_task', { id: agent.id, taskId: task.id })}>{t('conversation.stopTask')}</button>
      </div>
      {#if task.open}<TaskOutput session={agent.sessionId} task={task.id} {command} {onterminal} />{/if}
    </div>
  {/each}
</section>
{/if}

<style>
  .background,
  .tucked {
    --hop: var(--background);
  }

  .background {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--background-line);
  }

  .merge {
    background: var(--wait-bg);
    box-shadow: inset 0 0 0 1px var(--wait-border);
  }

  .merge .icon {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .merge strong {
    color: var(--wait-text);
  }

  .merge small,
  .merge .mono {
    color: var(--wait-muted);
  }

  .merge .task {
    background: var(--wait-note);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--wait-border) 70%, transparent);
  }

  .open {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .icon {
    flex: none;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--background-bg);
  }

  .what,
  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  small {
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .mono {
    flex: none;
    font: 12px var(--mono);
    color: var(--text-muted);
  }

  .task {
    border-radius: 4px;
    background: var(--bg-main);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .row,
  .toggle {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .row {
    padding: 8px 12px;
  }

  .toggle {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .toggle:hover .command {
    color: var(--text-muted);
  }

  .toggle .chevron :global(svg) {
    transition: transform 0.15s;
  }

  .toggle[aria-expanded='true'] .chevron :global(svg) {
    transform: rotate(90deg);
  }

  .command {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .btn {
    height: 28px;
    padding: 0 12px;
  }

  .tucked {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 2px 0;
    font-size: 12.5px;
    color: var(--text-muted);
    text-align: left;
  }

  .tucked:hover .gist {
    color: var(--text-2);
  }

  .chevron {
    flex: none;
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 3px;
    background: var(--surface-3);
  }

  .gist {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .names {
    color: var(--text-dim);
  }
</style>

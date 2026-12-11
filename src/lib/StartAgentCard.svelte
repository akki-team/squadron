<script lang="ts">
  import Icon from './Icon.svelte'
  import { hiddenCount } from './invisible'
  import Marked from './Marked.svelte'
  import ReadState from './ReadState.svelte'
  import PersonaChip from './PersonaChip.svelte'
  import { settleStart } from './agents.svelte'
  import type { StartRequest } from './asking.svelte'
  import { effortLabel, modelLabel } from './format'
  import GroupTile from './GroupTile.svelte'
  import { groupOf } from './groups'
  import { chain } from './grouptabs'
  import { projects } from './projects.svelte'
  import { t } from './i18n/index.svelte'
  import type { Agent, Ask } from './stream'

  let { agent, ask }: { agent: Agent; ask: Ask } = $props()

  const request = $derived(ask.input as StartRequest)
  const from = $derived(logo(request.from.path))
  const to = $derived(logo(request.to.path))

  function logo(path?: string) {
    const project = projects.list.find((p) => p.path === path)
    if (!project) return
    if (project.icon || project.image) return project
    return chain(projects.groups, groupOf(projects.groups, project))
      .reverse()
      .find((g) => g.icon || g.image)
  }
  const MODES = {
    default: ['settings.modeDefault', 'settings.modeDefaultHint'],
    plan: ['settings.modePlan', 'settings.modePlanHint'],
    acceptEdits: ['settings.modeAcceptEdits', 'settings.modeAcceptEditsHint'],
    auto: ['settings.modeAuto', 'settings.modeAutoHint'],
  } as const
  let box = $state<HTMLElement>()
  let overflow = $state(false)
</script>

<section class="card" aria-label={t('shell.pilotStartTitle')}>
  <div class="head">
    <span class="icon" aria-hidden="true"><Icon name="plus" size={16} /></span>
    <strong>{t('shell.pilotStartTitle')}</strong>
  </div>

  <div class="band">
    <div class="side" style:--project={request.from.color}>
      {#if from}<span class="tile logo"><GroupTile group={from} size={38} /></span>{:else}<span class="tile">{request.from.name.slice(0, 1).toUpperCase()}</span>{/if}
      <span class="label"><b>{request.from.name}</b><span>{request.caller}</span></span>
    </div>
    <svg class="path" viewBox="0 0 100 12" preserveAspectRatio="none" aria-label={t('shell.pilotStartTo')}>
      <defs>
        <linearGradient id="start-{ask.id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">
          <stop offset="0" stop-color={request.from.color} stop-opacity="0.55" />
          <stop offset="1" stop-color={request.to.color} />
        </linearGradient>
      </defs>
      <line x1="2" y1="6" x2="98" y2="6" stroke="url(#start-{ask.id})" vector-effect="non-scaling-stroke" />
    </svg>
    <div class="side to" style:--project={request.to.color}>
      {#if to}<span class="tile new logo"><GroupTile group={to} size={38} /></span>{:else}<span class="tile new">{request.to.name.slice(0, 1).toUpperCase()}</span>{/if}
      <span class="label"><b>{request.to.name}</b><span>{t('shell.pilotStartNew')}</span></span>
    </div>
  </div>

  <p class="name" class:unnamed={!request.name}>{request.name || t('shell.pilotStartUnnamed')}</p>

  <div class="msg">
    <small>{t('shell.pilotStartMessage')}</small>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="body" bind:this={box} tabindex={overflow ? 0 : undefined} role="region" aria-label={t('shell.pilotStartMessage')}><Marked text={request.prompt} /></div>
  </div>
  <ReadState {box} lines={request.prompt.split('\n').length} hidden={hiddenCount(request.prompt)} waiting bind:overflow />
  {#if request.goal}
    <div class="goal"><Icon name="check" size={13} /><span>{t('shell.pilotStartGoal', { goal: request.goal })}</span></div>
  {/if}

  <div class="meta">
    <span class="mode tone-{request.mode}" title={t(MODES[request.mode][1])}>{t(MODES[request.mode][0])}</span>
    {#if request.persona}<PersonaChip name={request.persona} />{/if}
    {#if request.card}<span class="chip"><Icon name="kanban" size={12} />{request.card}</span>{/if}
    <span class="chip">{modelLabel(request.model)} · {effortLabel(request.effort)}</span>
    {#if request.worktree}<span class="chip" title={request.worktree}><Icon name="branch" size={12} />{request.worktree.split('/').pop()}</span>{/if}
  </div>

  <div class="actions">
    <button class="btn refuse" onclick={() => settleStart(agent, ask, '')}>{t('shell.pilotStartRefuse')}</button>
    <button class="btn start" onclick={() => settleStart(agent, ask, true)}>{t('shell.pilotStartOk')}</button>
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
    box-shadow: 0 0 0 1px var(--wait-border);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .head strong {
    font-weight: 600;
    color: var(--wait-text);
  }

  .icon {
    width: 30px;
    height: 30px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
  }

  .band {
    display: grid;
    grid-template-columns: minmax(0, auto) 1fr minmax(0, auto);
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--wait-note);
  }

  .side {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .side.to {
    flex-direction: row-reverse;
    text-align: right;
  }

  .tile {
    position: relative;
    flex: none;
    width: 38px;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: color-mix(in srgb, var(--project) 18%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--project) 60%, transparent);
    color: var(--project);
    font-size: 16px;
    font-weight: 700;
  }

  .tile.logo {
    background: none;
    box-shadow: none;
  }

  .tile.new {
    animation: pop 420ms cubic-bezier(0.3, 1.6, 0.5, 1) 450ms both;
  }

  .tile.new::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 6px;
    box-shadow: 0 0 0 2px var(--project);
    opacity: 0;
    animation: halo 2.6s cubic-bezier(0, 0, 0.2, 1) 700ms infinite;
  }

  .label {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .label b {
    font-weight: 600;
    color: var(--wait-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .label span {
    font-size: 12px;
    color: var(--wait-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .path {
    width: 100%;
    min-width: 24px;
    height: 12px;
    overflow: visible;
  }

  .path line {
    stroke-width: 2;
    stroke-dasharray: 4 5;
    animation:
      trace 2.6s linear infinite,
      draw 700ms ease-out both;
  }

  @keyframes draw {
    from {
      clip-path: inset(0 100% 0 0);
    }
  }

  @keyframes pop {
    from {
      transform: scale(0.4);
      opacity: 0;
    }
  }

  @keyframes halo {
    from {
      transform: scale(1);
      opacity: 0.8;
    }
    to {
      transform: scale(1.45);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile.new,
    .path line {
      animation: none;
    }

    .tile.new::after {
      display: none;
    }
  }

  .name {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.35;
    color: var(--wait-text);
    overflow-wrap: anywhere;
  }

  .name.unnamed {
    color: var(--wait-muted);
  }

  .msg {
    padding: 10px 14px;
    border-radius: 4px;
    background: var(--bg-app);
    box-shadow: inset 0 0 0 1px #4a2e29;
  }

  .msg small {
    display: block;
    margin-bottom: 4px;
    font-size: 11px;
    color: var(--text-dim);
  }

  .body {
    max-height: min(220px, 35vh);
    overflow: auto;
    font-size: 12.5px;
    line-height: 1.6;
    color: var(--text-2);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .body:focus-visible {
    outline: 2px solid var(--accent-soft);
    outline-offset: 2px;
  }

  .goal {
    display: flex;
    gap: 8px;
    font-size: 12.5px;
    color: var(--wait-text-2);
  }

  .goal :global(.icon) {
    flex: none;
    margin-top: 3px;
    color: var(--done);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mode {
    --tone: var(--mode-auto);
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--tone) 13%, transparent);
    color: var(--tone);
    font-size: 12px;
    font-weight: 600;
  }

  .mode.tone-acceptEdits {
    --tone: var(--mode-accept);
  }

  .mode.tone-plan {
    --tone: var(--mode-plan);
  }

  .mode.tone-default {
    --tone: var(--mode-default);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    height: 22px;
    padding: 0 7px;
    border-radius: 3px;
    background: var(--wait-btn);
    color: var(--wait-btn-text);
    font: 11.5px var(--mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .actions .btn {
    height: 36px;
  }

  .start {
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
  }

  .refuse {
    background: var(--surface-3);
    color: #e3d7cf;
  }
</style>

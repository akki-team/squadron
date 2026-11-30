<script lang="ts" module>
  type Process = { pid: number; name: string; cpu: number; memory: number; agent: string | null }
  type Sample = { cores: number[]; used: number; total: number; cache: number; agents: number; processes: Process[] }

  let last: Sample | null = null
</script>

<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { onMount } from 'svelte'
  import { find, show } from './agents.svelte'
  import { projects } from './projects.svelte'
  import { number, t } from './i18n/index.svelte'

  let { kind, left, bottom, onenter, onleave, onclose }: { kind: 'cpu' | 'memory'; left: number; bottom: number; onenter: () => void; onleave: () => void; onclose: () => void } =
    $props()

  let sample = $state<Sample | null>(last)

  onMount(() => {
    let alive = true
    const read = () =>
      invoke<Sample | null>('system_processes')
        .then((s) => alive && (sample = last = s))
        .catch(() => {})
    read()
    const timer = setInterval(read, 2000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  })

  const GB = 2 ** 30
  const gb = (bytes: number) => number(bytes / GB, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const size = (bytes: number) => (bytes >= GB ? t('shell.gigabytesOne', { value: gb(bytes) }) : t('shell.megabytes', { value: number(Math.round(bytes / 2 ** 20)) }))
  const share = (value: number) => {
    const digits = value < 10 ? 1 : 0
    return number(value / 100, { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits })
  }
  const level = (ratio: number) => (ratio >= 0.9 ? 'high' : ratio >= 0.75 ? 'warm' : '')

  const value = (p: Process) => (kind === 'cpu' ? p.cpu : p.memory)
  const top = $derived(sample ? [...sample.processes].sort((a, b) => value(b) - value(a)).slice(0, 8) : [])
  const max = $derived(Math.max(...top.map(value), 1e-9))
  const cpu = $derived(sample?.cores.length ? sample.cores.reduce((a, b) => a + b, 0) / sample.cores.length : 0)
  const parts = $derived(
    sample
      ? ([
          ['agents', 'shell.memoryAgents', sample.agents],
          ['apps', 'shell.memoryApps', Math.max(0, sample.used - sample.agents)],
          ['cache', 'shell.memoryCache', sample.cache],
          ['free', 'shell.memoryFree', Math.max(0, sample.total - sample.used - sample.cache)],
        ] as const)
      : [],
  )

  function open(id: string) {
    const agent = find(id)
    if (!agent) return
    show(agent)
    onclose()
  }
</script>

{#if sample}
  <div class="processes" style:left="{left}px" style:bottom="{bottom}px" role="dialog" tabindex="-1" aria-label={kind === 'cpu' ? t('shell.processor') : t('shell.memory')} onmouseenter={onenter} onmouseleave={onleave}>
    <header>
      <span class="name">{kind === 'cpu' ? t('shell.processor') : t('shell.memory')}</span>
      <span class="sum">
        {#if kind === 'cpu'}{share(cpu)} · {t('shell.cores', { count: sample.cores.length })}{:else}{t('shell.gigabytes', { used: gb(sample.used), total: gb(sample.total) })}{/if}
      </span>
    </header>
      {#if kind === 'cpu'}
        <div class="cores" style:grid-template-columns="repeat({Math.min(sample.cores.length, 32)}, 1fr)">
          {#each sample.cores as core, i (i)}
            <div class="core" title={share(core)}><span class={level(core / 100)} style:height="{Math.max(4, core)}%"></span></div>
          {/each}
        </div>
      {:else}
        <div class="stack" aria-hidden="true">
          {#each parts.slice(0, 3) as [id, , bytes] (id)}<span class={id} style:width="{(bytes / sample.total) * 100}%"></span>{/each}
        </div>
        <div class="legend">
          {#each parts as [id, key, bytes] (id)}<span><i class={id}></i>{t(key)}<span class="mono">{gb(bytes)}</span></span>{/each}
        </div>
      {/if}
      <h3>{t('shell.topProcesses')}<span>{kind === 'cpu' ? t('shell.cpu') : t('shell.memory')}</span></h3>
      {#each top as p (p.pid)}
        {@const agent = p.agent ? find(p.agent) : undefined}
        {@const color = agent && projects.list.find((x) => x.path === agent.project)?.color}
        {@const cells = [share(p.cpu), size(p.memory)]}
        {#snippet body()}
          {#if agent}<span class="square" style:--project={color || undefined}></span>{:else}<span class="dot"></span>{/if}
          <span class="n"><b>{agent?.name ?? p.name}</b><small>{agent ? p.name : p.pid}</small></span>
          <span class="v" class:on={kind === 'cpu'}>{cells[0]}</span>
          <span class="v" class:on={kind === 'memory'}>{cells[1]}</span>
          <span class="meter" aria-hidden="true"><span style:width="{(value(p) / max) * 100}%"></span></span>
        {/snippet}
        {#if agent}
          <button class="row agent" title={t('shell.openAgent')} onclick={() => open(agent.id)}>{@render body()}</button>
        {:else}
          <div class="row">{@render body()}</div>
        {/if}
      {/each}
  </div>
{/if}

<style>
  .processes {
    position: fixed;
    z-index: 30;
    width: 420px;
    max-height: min(480px, 80vh);
    overflow-y: auto;
    padding: 6px 6px 8px;
    border-radius: 8px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 18px 44px rgba(0, 0, 0, 0.55);
    font-size: 12.5px;
    color: var(--text-2);
    white-space: normal;
  }

  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 6px;
  }

  header .name {
    font-weight: 600;
    font-size: 13.5px;
    color: var(--text-strong);
  }

  header .sum {
    margin-left: auto;
    font: 12px var(--mono);
    color: var(--text-muted);
  }

  .cores {
    display: grid;
    gap: 4px;
    margin: 4px 10px 8px;
  }

  .core {
    display: flex;
    align-items: flex-end;
    height: 26px;
    border-radius: 2px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .core span {
    width: 100%;
    background: var(--ok-line);
  }

  .core span.warm {
    background: var(--accent);
  }

  .core span.high {
    background: var(--err);
  }

  .stack {
    display: flex;
    height: 8px;
    margin: 4px 10px 6px;
    border-radius: 2px;
    overflow: hidden;
    background: var(--surface-3);
  }

  .agents {
    background: var(--remote-dot);
  }

  .apps {
    background: var(--ok-line);
  }

  .cache {
    background: var(--surface-5);
  }

  .free {
    background: var(--surface-3);
  }

  .legend {
    display: flex;
    gap: 14px;
    margin: 0 10px 6px;
    font-size: 11.5px;
    color: var(--text-dim);
  }

  .legend i {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 2px;
  }

  .legend .mono {
    margin-left: 4px;
    font-family: var(--mono);
    color: var(--text-2);
  }

  h3 {
    display: flex;
    justify-content: space-between;
    margin: 10px 10px 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  h3 span {
    font: 11px var(--mono);
    letter-spacing: 0;
  }

  .row {
    display: grid;
    grid-template-columns: 14px minmax(0, 1fr) 48px 56px 32px;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 28px;
    padding: 0 10px;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    text-align: left;
  }

  .row:hover {
    background: var(--menu-hover);
  }

  .n {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .n b {
    flex: 0 0 auto;
    max-width: 75%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 500;
  }

  .agent .n b {
    font-weight: 600;
    color: var(--text-strong);
  }

  .n small {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 11px var(--mono);
    color: var(--text-faint);
  }

  .v {
    text-align: right;
    font: 12px var(--mono);
    color: var(--text-muted);
  }

  .v.on {
    color: var(--text-strong);
  }

  .square {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: var(--project, var(--text-faint));
  }

  .dot {
    width: 6px;
    height: 6px;
    margin-left: 1px;
    border-radius: 50%;
    background: var(--surface-5);
  }

  .meter {
    height: 3px;
    border-radius: 2px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .meter span {
    display: block;
    height: 100%;
    background: var(--ok-line);
  }
</style>

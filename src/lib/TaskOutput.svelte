<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { onMount, tick } from 'svelte'
  import Icon from './Icon.svelte'
  import { t } from './i18n/index.svelte'
  import { plain } from './shell'

  let { session, task, command, onterminal }: { session: string | null; task: string; command: string; onterminal: (command: string) => void } = $props()

  let output = $state<{ path: string; text: string } | null>(null)
  let pre = $state<HTMLPreElement>()
  let follow = true

  const text = $derived(plain(output?.text ?? ''))

  onMount(() => {
    let alive = true
    const read = () =>
      invoke<{ path: string; text: string } | null>('task_output', { session: session ?? '', taskId: task })
        .then((found) => {
          if (alive && found) output = found
        })
        .catch(() => {})
    read()
    const timer = setInterval(read, 1000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  })

  $effect(() => {
    if (text && follow) tick().then(() => pre?.scrollTo({ top: pre.scrollHeight }))
  })
</script>

<div class="details">
  {#if command}
    <div class="cap"><span>{t('conversation.taskCommand')}</span></div>
    <pre class="command">{command}</pre>
  {/if}
  <div class="cap">
    <span>{t('conversation.taskOutput')}</span>
    {#if output}<button class="btn btn-ghost" onclick={() => onterminal(`tail -f '${output?.path}'\n`)}><Icon name="terminal" size={12} />{t('shell.openInTerminal')}</button>{/if}
  </div>
  {#if text}
    <pre class="output" bind:this={pre} onscroll={() => pre && (follow = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 24)}>{text}</pre>
  {:else}
    <p>{t('conversation.noOutputYet')}</p>
  {/if}
</div>

<style>
  .details {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--border);
  }

  .cap {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 28px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .cap span {
    flex: 1;
  }

  .btn {
    height: 28px;
    padding: 0 12px;
    font-size: 12.5px;
    letter-spacing: 0;
    text-transform: none;
  }

  pre {
    margin: 0;
    padding: 8px 10px;
    border-radius: 3px;
    background: var(--surface-1);
    font: 12px/1.5 var(--mono);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    overflow-y: auto;
    user-select: text;
  }

  .command {
    max-height: 160px;
    color: var(--text);
  }

  .output {
    max-height: 200px;
    color: var(--text-3);
  }

  p {
    margin: 0;
    font-size: 12.5px;
    color: var(--text-dim);
  }
</style>

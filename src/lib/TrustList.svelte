<script lang="ts" module>
  export type TrustItem = { kind: string; detail: string; code: string; hidden: boolean; file: string; line: number }

  export const KINDS = ['file', 'hook', 'allow', 'env', 'mcp', 'plugin', 'command'] as const
</script>

<script lang="ts">
  import { ui } from './actions.svelte'
  import { revealFile } from './editor.svelte'
  import { t } from './i18n/index.svelte'

  let { items, project, dir, waiting = false }: { items: TrustItem[]; project: string; dir: string; waiting?: boolean } = $props()

  const groups = $derived(KINDS.map((kind) => ({ kind, list: items.filter((i) => i.kind === kind) })).filter((g) => g.list.length))
  const prefix = $derived(dir.startsWith(project + '/') ? dir.slice(project.length + 1) + '/' : '')
</script>

<div class="list" class:waiting>
  {#each groups as group (group.kind)}
    <h5>{t(`trust.${group.kind}`)} <b>{group.list.length}</b></h5>
    {#each group.list as item, i (i)}
      <div class="item">
        <div class="body">
          <code>{item.code}{#if item.hidden}<span class="hidden">{t('trust.hidden')}</span>{/if}</code>
          <small>
            {#if item.detail}<span class="mono">{item.detail}</span> ·{/if}
            {t(`trust.${group.kind}Help`)} · <span class="mono">{item.file}:{item.line}</span>
          </small>
        </div>
        <button type="button" class="btn btn-ghost" onclick={() => ((ui.settings = null), revealFile(project, prefix + item.file, item.line))}>{t('trust.open')}</button>
      </div>
    {/each}
  {/each}
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    max-height: 320px;
    overflow: auto;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .list.waiting {
    background: var(--wait-note);
    box-shadow: none;
  }

  h5 {
    margin: 0;
    padding: 12px 14px 6px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  h5 b {
    font-family: var(--mono);
    color: var(--text-faint);
  }

  .item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 14px;
    border-top: 1px solid var(--border);
  }

  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  code {
    padding: 0;
    background: none;
    font: 12.5px var(--mono);
    color: var(--text-strong);
    overflow-wrap: anywhere;
  }

  .hidden {
    margin-left: 6px;
    font: italic 12px var(--sans);
    color: var(--text-faint);
  }

  small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .mono {
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .btn {
    flex: none;
    height: 26px;
    padding: 0 9px;
    font-size: 12px;
  }

  .waiting h5,
  .waiting small,
  .waiting .mono {
    color: var(--wait-muted);
  }

  .waiting .item {
    border-color: var(--wait-border);
  }

  .waiting code {
    color: var(--wait-text);
  }

  .waiting .btn {
    color: var(--wait-btn-text);
    box-shadow: inset 0 0 0 1px var(--wait-border);
  }
</style>

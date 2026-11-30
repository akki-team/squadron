<script lang="ts" module>
  export type Change = 'added' | 'modified' | 'deleted'
  export type Editing = { mode: 'file' | 'folder' | 'rename'; folder: string; path: string; error: string }
  export type Dragging = { path: string; over: string | null }
  export type Field = 'enter' | 'escape' | 'blur' | 'input'
</script>

<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import FileTree from './FileTree.svelte'
  import { errorText, list, t, type Key } from './i18n/index.svelte'

  type Entry = { name: string; dir: boolean; gone?: boolean }

  const ORDER: Change[] = ['added', 'modified', 'deleted']

  let {
    project,
    path = '',
    depth = 0,
    gone = false,
    version,
    expanded,
    active,
    status,
    folders,
    authors,
    editing,
    dragging,
    onopen,
    ontoggle,
    onmenu,
    onkey,
    onpress,
    onfield,
  }: {
    project: string
    path?: string
    depth?: number
    gone?: boolean
    version: string
    expanded: string[]
    active: string
    status: Map<string, Change>
    folders: Map<string, Set<Change>>
    authors: Map<string, string[]>
    editing: Editing | null
    dragging: Dragging | null
    onopen: (path: string) => void
    ontoggle: (path: string) => void
    onmenu: (event: MouseEvent, path: string, dir: boolean) => void
    onkey: (event: KeyboardEvent, path: string, dir: boolean) => void
    onpress: (event: PointerEvent, path: string) => void
    onfield: (how: Field, value?: string) => void
  } = $props()

  let entries = $state<Entry[] | null>(null)
  let error = $state('')

  $effect(() => {
    void version
    if (gone) {
      entries = []
      return
    }
    invoke<Entry[]>('list_dir', { project, path })
      .then((list) => ((entries = list), (error = '')))
      .catch((e) => (error = errorText(e)))
  })

  const indent = (extra: number) => `${8 + depth * 12 + extra}px`

  const shown = $derived.by(() => {
    if (!entries) return null
    const names = new Set(entries.map((e) => e.name))
    const prefix = path ? `${path}/` : ''
    const ghosts = new Map<string, boolean>()
    for (const [file, change] of status) {
      if (change !== 'deleted' || !file.startsWith(prefix)) continue
      const rest = file.slice(prefix.length).split('/')
      if (!names.has(rest[0])) ghosts.set(rest[0], ghosts.get(rest[0]) || rest.length > 1)
    }
    return [...entries, ...[...ghosts].map(([name, dir]) => ({ name, dir, gone: true }))].sort(
      (a, b) => Number(b.dir) - Number(a.dir) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
    )
  })

  const CHANGES: Record<Change, [Key, Key, Key]> = {
    added: ['shell.fileAdded', 'shell.fileAddedBy', 'shell.containsAdded'],
    modified: ['shell.fileModified', 'shell.fileModifiedBy', 'shell.containsModified'],
    deleted: ['shell.fileDeleted', 'shell.fileDeletedBy', 'shell.containsDeleted'],
  }

  const renaming = (full: string) => editing?.mode === 'rename' && editing.path === full
  const moving = (full: string) => !!dragging && (full === dragging.path || full.startsWith(`${dragging.path}/`))

  function place(node: HTMLInputElement, end: number) {
    node.focus()
    node.setSelectionRange(0, end)
  }

  function key(event: KeyboardEvent) {
    const value = (event.currentTarget as HTMLInputElement).value
    if (event.key === 'Enter') (event.preventDefault(), onfield('enter', value))
    else if (event.key === 'Escape') (event.preventDefault(), event.stopPropagation(), onfield('escape'))
  }

  function title(full: string) {
    const change = status.get(full)
    const by = authors.get(full)
    if (!by?.length) return change && t(CHANGES[change][0])
    return t(change ? CHANGES[change][1] : 'shell.changedByNames', { names: list(by) })
  }
</script>

{#snippet field(pad: string, dir: boolean, name: string)}
  {@const dot = name.lastIndexOf('.')}
  <div class="row editing" style:padding-left={pad}>
    {#if dir}<span class="caret" aria-hidden="true">▸</span>{/if}
    <input
      class:bad={!!editing?.error}
      aria-label={editing?.mode === 'rename' ? t('shell.newNameOf', { name }) : t(editing?.mode === 'folder' ? 'shell.folderName' : 'shell.fileName')}
      aria-invalid={!!editing?.error}
      spellcheck="false"
      value={name}
      use:place={dir || dot <= 0 ? name.length : dot}
      onkeydown={key}
      oninput={(e) => onfield('input', e.currentTarget.value)}
      onblur={(e) => onfield('blur', e.currentTarget.value)}
    />
  </div>
  {#if editing?.error}<p class="msg" role="alert">{editing.error}</p>{/if}
{/snippet}

{#if editing && editing.mode !== 'rename' && editing.folder === path && !gone}
  <li>{@render field(indent(editing.mode === 'folder' ? 0 : 14), editing.mode === 'folder', '')}</li>
{/if}
{#if error}
  <li class="row muted" style:padding-left={indent(12)}>{error}</li>
{:else if shown}
  {#each shown as entry (entry.name)}
    {@const full = path ? `${path}/${entry.name}` : entry.name}
    {#if entry.dir}
      {@const open = expanded.includes(full)}
      {@const live = !gone && !entry.gone}
      <li>
        {#if renaming(full)}
          {@render field(indent(0), true, entry.name)}
        {:else}
          <button
            class="row"
            class:deleted={entry.gone}
            class:target={dragging?.over === full}
            class:dim={moving(full)}
            style:padding-left={indent(0)}
            aria-expanded={open}
            data-drop={live ? full : undefined}
            onclick={() => ontoggle(full)}
            oncontextmenu={live ? (e) => onmenu(e, full, true) : undefined}
            onkeydown={live ? (e) => onkey(e, full, true) : undefined}
            onpointerdown={live ? (e) => onpress(e, full) : undefined}
          >
            <span class="caret" aria-hidden="true">{open ? '▾' : '▸'}</span>
            <span class="name">{entry.name}</span>
            {#each ORDER.filter((c) => folders.get(full)?.has(c)) as change (change)}
              <span class="square {change}" title={t(CHANGES[change][2])}></span>
            {/each}
          </button>
        {/if}
        {#if open}
          <ul>
            <FileTree
              {project}
              path={full}
              depth={depth + 1}
              gone={gone || !!entry.gone}
              {version}
              {expanded}
              {active}
              {status}
              {folders}
              {authors}
              {editing}
              {dragging}
              {onopen}
              {ontoggle}
              {onmenu}
              {onkey}
              {onpress}
              {onfield}
            />
          </ul>
        {/if}
      </li>
    {:else}
      {@const live = !gone && !entry.gone}
      <li>
        {#if renaming(full)}
          {@render field(indent(14), false, entry.name)}
        {:else}
          <button
            class="row {status.get(full) ?? ''}"
            class:active={active === full}
            class:dim={moving(full)}
            style:padding-left={indent(14)}
            title={title(full)}
            disabled={entry.gone}
            data-drop={live ? path : undefined}
            onclick={() => onopen(full)}
            oncontextmenu={live ? (e) => onmenu(e, full, false) : undefined}
            onkeydown={live ? (e) => onkey(e, full, false) : undefined}
            onpointerdown={live ? (e) => onpress(e, full) : undefined}
          >
            <span class="name">{entry.name}</span>
          </button>
        {/if}
      </li>
    {/if}
  {/each}
{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding-right: 8px;
    border-radius: 3px;
    color: var(--text-muted);
    text-align: left;
    white-space: nowrap;
  }

  .row:hover {
    background: var(--surface-1);
    color: var(--text);
  }

  .row.active {
    background: var(--menu);
    color: var(--text-strong);
  }

  .row.added,
  .square.added {
    --tint: #9ad6cb;
  }

  .row.modified,
  .square.modified {
    --tint: #f0c987;
  }

  .row.deleted,
  .square.deleted {
    --tint: #f59e8c;
  }

  .row.added,
  .row.modified,
  .row.deleted {
    background: color-mix(in srgb, var(--tint) 10%, transparent);
    color: var(--tint);
  }

  .row.added:hover,
  .row.modified:hover,
  .row.deleted:not(:disabled):hover {
    background: color-mix(in srgb, var(--tint) 22%, transparent);
    color: var(--tint);
  }

  .row.added.active,
  .row.modified.active {
    background: color-mix(in srgb, var(--tint) 30%, transparent);
  }

  .row.deleted .name {
    text-decoration: line-through;
  }

  .row:disabled {
    cursor: default;
  }

  .square {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 2px;
    background: var(--tint);
  }

  .caret {
    width: 8px;
    flex: none;
    color: var(--text-dim);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row.target {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--accent);
    color: var(--text-strong);
  }

  .row.dim {
    opacity: 0.4;
  }

  .row.editing:hover {
    background: none;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 22px;
    padding: 0 6px;
    border: none;
    border-radius: 3px;
    outline: none;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 2px var(--border-focus);
    color: var(--text);
    font: inherit;
  }

  input.bad {
    box-shadow: inset 0 0 0 2px var(--err);
  }

  .msg {
    margin: 0;
    padding: 0 8px 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--err-text);
    white-space: normal;
  }

  .muted {
    color: var(--text-faint);
    font-size: 12px;
  }
</style>

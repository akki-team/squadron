<script lang="ts">
  import { untrack } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { COLUMNS, type Card, type Column } from './board'
  import { find, show, startCard } from './agents.svelte'
  import { defaultsFor, projects, setCards, showBoard } from './projects.svelte'
  import { progress, pullOf, stateLabel } from './pulls.svelte'
  import { codeOf, nameOf } from './taskref'
  import { t, type Key } from './i18n/index.svelte'
  import type { Options, Status } from './stream'
  import CardForm from './CardForm.svelte'
  import Dialog from './Dialog.svelte'
  import Markdown from './Markdown.svelte'
  import Attachment from './Attachment.svelte'
  import StatusIcon from './StatusIcon.svelte'

  let { id, onclose }: { id: string; onclose: () => void } = $props()

  type Filter = 'active' | 'todo' | 'done' | 'all'
  const STATUS: Record<Status, Key> = {
    working: 'board.statusWorking',
    waiting: 'board.statusWaiting',
    done: 'board.statusDone',
    interrupted: 'board.statusInterrupted',
    error: 'board.statusError',
  }
  const ORDER: Column[] = ['progress', 'review', 'todo', 'done']
  const FILTERS: [Filter, Key, (c: Card) => boolean][] = [
    ['active', 'board.subtasksActive', (c) => c.column === 'progress' || c.column === 'review'],
    ['todo', 'board.columnTodo', (c) => c.column === 'todo'],
    ['done', 'board.columnDone', (c) => c.column === 'done'],
    ['all', 'board.subtasksAll', () => true],
  ]
  const MANY = 8

  let shown = $state(untrack(() => id))
  let filter = $state<Filter | null>(null)
  let query = $state('')
  let editing = $state<{ card: Card; fresh: boolean } | null>(null)

  const project = $derived(projects.list.find((p) => p.cards.some((c) => c.id === shown)))
  const card = $derived(project?.cards.find((c) => c.id === shown))
  const agent = $derived(card?.agent ? find(card.agent) : undefined)
  const pull = $derived(agent ? pullOf(agent) : null)
  const branch = $derived(pull ? `${pull.branch} → ${pull.base}` : (agent?.worktree?.branch ?? ''))
  const parent = $derived(card?.parent ? project?.cards.find((c) => c.id === card.parent) : undefined)
  const kids = $derived(project && card ? project.cards.filter((c) => c.parent === card.id) : [])
  const counts = $derived(Object.fromEntries(FILTERS.map(([f, , keep]) => [f, kids.filter(keep).length])) as Record<Filter, number>)
  const current = $derived(filter ?? (kids.length > MANY && counts.active ? 'active' : 'all'))
  const listed = $derived.by(() => {
    const q = query.trim().toLowerCase()
    const keep = FILTERS.find(([f]) => f === current)![2]
    return kids.filter((c) => (q ? c.title.toLowerCase().includes(q) : keep(c)))
  })

  const columnLabel = (column: Column) => t(COLUMNS.find(([c]) => c === column)![1])

  function go(next: string) {
    shown = next
    filter = null
    query = ''
  }

  function board() {
    if (!project) return
    projects.current = project.path
    showBoard()
    onclose()
  }

  function subtask() {
    if (!card) return
    editing = { card: { id: crypto.randomUUID(), key: '', title: '', prompt: '', goal: '', files: [], column: 'todo', agent: null, parent: card.id }, fresh: true }
  }

  function save(next: Card, start: false | { options: Options; worktree: string | null }) {
    if (!project || !editing) return
    const path = project.path
    const fresh = editing.fresh
    setCards(path, fresh ? [...project.cards, next] : project.cards.map((c) => (c.id === next.id ? next : c)))
    editing = null
    if (start) startCard(path, next.id, next.title, start.options, [next.title, next.prompt].filter(Boolean).join('\n\n'), next.goal ?? '', start.worktree, next.files ?? [])
  }

  function remove() {
    if (!project || !editing) return
    const gone = editing.card.id
    setCards(project.path, project.cards.filter((c) => c.id !== gone))
    editing = null
    if (gone === shown) parent ? go(parent.id) : onclose()
  }
</script>

{#if card && project}
<Dialog title={nameOf(card.title)} width={920} {onclose}>
  {#snippet badge()}
    {#if codeOf(card.title)}<span class="code">{codeOf(card.title)}</span>{/if}
  {/snippet}
  {#snippet actions()}
    <button class="btn btn-ghost edit" onclick={() => (editing = { card: $state.snapshot(card), fresh: false })}>{t('common.edit')}</button>
  {/snippet}
  {#if parent}
    <button class="crumb" title={t('board.openParent')} onclick={() => go(parent.id)}>
      <span aria-hidden="true">↑</span>{#if codeOf(parent.title)}<span class="ccode">{codeOf(parent.title)}</span>{/if}{nameOf(parent.title)}
    </button>
  {/if}
  <div class="body">
    <div class="main">
      {#if kids.length}
        <section>
          <div class="sechead">
            <h2>{t('board.subtasks')}</h2>
            <span class="count">{kids.length}</span>
            <span class="stack" aria-hidden="true">
              {#each ['done', 'review', 'progress', 'todo'] as const as column (column)}
                {@const n = kids.filter((c) => c.column === column).length}
                {#if n}<span class="seg-{column}" style:flex={n}></span>{/if}
              {/each}
            </span>
          </div>
          {#if kids.length > MANY}
            <div class="tools">
              <div class="chips" role="group" aria-label={t('board.subtasks')}>
                {#each FILTERS as [f, label] (f)}
                  <button aria-pressed={!query.trim() && current === f} onclick={() => ((filter = f), (query = ''))}>
                    {#if f !== 'all'}<span class="dot {f}" aria-hidden="true"></span>{/if}{t(label)}<b>{counts[f]}</b>
                  </button>
                {/each}
              </div>
              <label class="field search">
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
                <input bind:value={query} placeholder={t('board.subtasksSearch')} aria-label={t('board.subtasksSearch')} />
              </label>
            </div>
          {/if}
          <div class="subs" class:long={kids.length > MANY}>
            {#each ORDER as column (column)}
              {@const group = listed.filter((c) => c.column === column)}
              {#if group.length}
                <div class="gh"><span class="dot {column}" aria-hidden="true"></span>{columnLabel(column)} · {group.length}</div>
                {#each group as kid (kid.id)}
                  {@const a = kid.agent ? find(kid.agent) : undefined}
                  {@const p = a ? pullOf(a) : null}
                  <button class="sub" class:finished={column === 'done'} onclick={() => go(kid.id)}>
                    <span class="scode">{codeOf(kid.title) ?? ''}</span>
                    <span class="sname">{nameOf(kid.title)}</span>
                    <span class="sstate">
                      {#if p}#{p.number} · {stateLabel(p)}
                      {:else if a}<StatusIcon status={a.status} />{t(STATUS[a.status])}
                      {:else}{t('board.taskNoAgent')}{/if}
                    </span>
                  </button>
                {/each}
              {/if}
            {/each}
            {#if !listed.length}<p class="empty">{t('board.subtasksNone')}</p>{/if}
          </div>
          <button class="add" onclick={subtask}>+ {t('board.subtask')}</button>
        </section>
      {/if}
      {#if card.goal}
        <section>
          <h2>{t('board.taskGoal')}</h2>
          <div class="goal">{card.goal}</div>
        </section>
      {/if}
      {#if card.prompt}
        <section>
          <h2>{t('board.taskDescription')}</h2>
          <Markdown text={card.prompt} />
        </section>
      {/if}
      {#if card.files?.length}
        <section>
          <h2>{t('board.taskFiles')}</h2>
          <div class="files">{#each card.files as file (file)}<Attachment path={file} look="card" />{/each}</div>
        </section>
      {/if}
    </div>
    <aside>
      <div>
        <h3>{t('board.taskColumn')}</h3>
        <button class="pill" title={t('board.taskShowBoard')} onclick={board}>{columnLabel(card.column)} ›</button>
      </div>
      <div>
        <h3>{t('board.taskAgent')}</h3>
        {#if agent}
          <button class="agent" title={t('board.taskShowAgent')} onclick={() => (show(agent), onclose())}>
            <StatusIcon status={agent.status} /><span class="strong">{agent.name}</span><span class="go">›</span>
          </button>
          {#if agent.status === 'working' && agent.action}<div class="muted">{agent.action}</div>{/if}
        {:else}
          <span class="muted">{t('board.taskNoAgent')}</span>
        {/if}
      </div>
      {#if pull}
        <div>
          <h3>{t('board.taskPull')}</h3>
          <button class="agent" title={t('board.taskOpenPull')} onclick={() => invoke('open_link', { url: pull.url })}>
            <span class="strong">#{pull.number}</span> <span class="pill">{stateLabel(pull)}</span><span class="go">↗</span>
          </button>
          {#if progress(pull)}<div class="muted">{progress(pull)}</div>{/if}
        </div>
      {/if}
      {#if branch}
        <div>
          <h3>{t('board.taskBranch')}</h3>
          <code>{branch}</code>
        </div>
      {/if}
      {#if !kids.length}
        <div>
          <h3>{t('board.subtasks')}</h3>
          <button class="add" onclick={subtask}>+ {t('board.subtask')}</button>
        </div>
      {/if}
    </aside>
  </div>
</Dialog>
{#if editing}
  <CardForm
    card={editing.card}
    cards={project.cards}
    fresh={editing.fresh}
    linked={!!project.cards.find((c) => c.id === editing?.card.id)?.agent}
    startable={project.exists}
    options={defaultsFor(project.path)}
    onclose={() => (editing = null)}
    onsave={save}
    onremove={editing.fresh ? undefined : remove}
  />
{/if}
{/if}

<style>
  .code {
    padding: 3px 9px;
    border-radius: 5px;
    background: var(--surface-3);
    font: 13px var(--mono);
    color: var(--text-strong);
  }

  .edit {
    height: 32px;
    margin-left: auto;
  }

  .crumb {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 44px);
    height: 26px;
    margin: 0 0 0 16px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 12.5px;
    color: var(--text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .crumb:hover {
    background: var(--surface-3);
    color: var(--text-2);
  }

  .ccode,
  .scode {
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .body {
    display: grid;
    grid-template-columns: 1fr 280px;
    min-height: 360px;
    max-height: calc(100vh - 220px);
    margin-top: 14px;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }

  .main {
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 20px 22px;
    overflow: auto;
  }

  h2 {
    margin: 0 0 6px;
    font-size: 11.5px;
    font-weight: 500;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  .sechead {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
  }

  .sechead h2 {
    margin: 0;
  }

  .count {
    font: 12px var(--mono);
    color: var(--text-faint);
  }

  .stack {
    flex: 1;
    display: flex;
    gap: 2px;
    height: 6px;
  }

  .stack span {
    border-radius: 2px;
  }

  .seg-todo {
    background: var(--surface-4);
  }

  .seg-progress {
    background: var(--sub-running);
  }

  .seg-review {
    background: var(--accent-soft);
  }

  .seg-done {
    background: var(--done);
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  .chips {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .chips button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border-radius: 3px;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .chips button:hover {
    color: var(--text-2);
  }

  .chips button[aria-pressed='true'] {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .chips b {
    font: 500 11.5px var(--mono);
    color: var(--text-faint);
  }

  .chips button[aria-pressed='true'] b {
    color: var(--text-2);
  }

  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 3px;
  }

  .dot.active,
  .dot.progress {
    background: var(--sub-running);
  }

  .dot.review {
    background: var(--accent);
  }

  .dot.todo {
    background: var(--text-faint);
  }

  .dot.done {
    background: var(--done);
  }

  .search {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 10px;
  }

  .search svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    color: var(--text-faint);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    background: none;
    outline: none;
    color: var(--text);
    font: inherit;
    font-size: 12.5px;
  }

  .subs {
    display: flex;
    flex-direction: column;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
    overflow: hidden;
  }

  .subs.long {
    max-height: 372px;
    overflow-y: auto;
  }

  .subs > * {
    flex: none;
  }

  .gh {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 12px;
    border-top: 1px solid var(--border);
    background: var(--surface-2);
    font-size: 10.5px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  .gh:first-child {
    border-top: none;
  }

  .sub {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 40px;
    padding: 0 12px;
    border-top: 1px solid var(--border);
    font-size: 13px;
    text-align: left;
  }

  .sub:hover {
    background: var(--surface-2);
  }

  .scode {
    flex: none;
    width: 64px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-2);
  }

  .sub.finished .sname {
    color: var(--text-dim);
  }

  .sstate {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-dim);
    white-space: nowrap;
  }

  .empty {
    margin: 0;
    padding: 18px 12px;
    font-size: 12.5px;
    color: var(--text-faint);
  }

  .add {
    height: 32px;
    margin-top: 8px;
    padding: 0 12px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-dashed);
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .add:hover {
    background: var(--surface-2);
    color: var(--text-strong);
  }

  aside .add {
    margin-top: 2px;
  }

  .goal {
    padding: 10px 14px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .files {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  aside {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 20px;
    overflow: auto;
    border-left: 1px solid var(--border);
    background: var(--surface-1);
    font-size: 13px;
  }

  h3 {
    margin: 0 0 4px;
    font-size: 11.5px;
    font-weight: 400;
    color: var(--text-faint);
  }

  .pill {
    padding: 1px 8px;
    border-radius: 10px;
    background: var(--surface-3);
    font-size: 12px;
  }

  button.pill:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .agent {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 -6px;
    padding: 3px 6px;
    border-radius: 4px;
    font-size: 13px;
    text-align: left;
  }

  .agent:hover {
    background: var(--surface-3);
  }

  .go {
    margin-left: auto;
    color: var(--text-faint);
  }

  .strong {
    color: var(--text-strong);
  }

  .muted {
    color: var(--text-muted);
  }

  code {
    font: 12.5px var(--mono);
    overflow-wrap: anywhere;
  }
</style>

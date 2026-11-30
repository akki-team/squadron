<script lang="ts">
  import { untrack } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { COLUMNS, type Card, type Column } from './board'
  import { find, show, startCard } from './agents.svelte'
  import { defaultsFor, projects, setCards, showBoard } from './projects.svelte'
  import { progress, pullOf, stateLabel } from './pulls.svelte'
  import { codeOf, nameOf } from './taskref'
  import { dossiers, failed, loadDossier, writeDossier, writing } from './dossier.svelte'
  import { changedFiles } from './diff'
  import { ago } from './format'
  import { t, type Key } from './i18n/index.svelte'
  import { calls, type Options, type Status } from './stream'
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

  const dossier = $derived(card ? dossiers[card.id] : undefined)
  const marks = $derived(dossier ? (['done', 'failing', 'open'] as const).map((s) => dossier.state.filter((i) => (i.status === s || (s === 'open' && !['done', 'failing'].includes(i.status)))).length) : [0, 0, 0])
  const edits = $derived(agent ? changedFiles(calls(agent)) : [])
  const changes = (path: string) => edits.find((f) => f.path === path || f.path.endsWith(`/${path}`))
  let now = $state(Date.now())

  $effect(() => {
    if (card) loadDossier(card.id)
  })

  $effect(() => {
    const tick = setInterval(() => (now = Date.now()), 30_000)
    return () => clearInterval(tick)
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

{#snippet rich(text: string)}{#each text.split('`') as part, i (i)}{#if i % 2}<code class="inline">{part}</code>{:else}{part}{/if}{/each}{/snippet}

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
      {#if dossier || agent?.sessionId || writing[card.id]}
        <div class="hero">
          <div class="herotop">
            <span class="lbl">{card.goal ? t('board.taskGoal') : t('board.dossierSummary')}</span>
            <span class="fresh">
              {#if writing[card.id]}
                <span class="dot writing" aria-hidden="true"></span>{t('board.dossierWriting')}
              {:else if dossier}
                <span class="dot" aria-hidden="true"></span>{t('board.dossierBy', { when: ago(dossier.written, now) })}
              {:else}
                {t('board.dossierNone')}
              {/if}
              {#if agent?.sessionId}
                <button class="btn btn-ghost mini" disabled={writing[card.id]} onclick={() => writeDossier(project.path, card)}>{dossier ? t('board.dossierUpdate') : t('board.dossierWrite')}</button>
              {/if}
            </span>
          </div>
          {#if card.goal}<p class="goaltext">{card.goal}</p>{/if}
          {#if dossier?.summary}<p class="summary">{@render rich(dossier.summary)}</p>{/if}
          {#if dossier?.state.length}
            <div class="meter">
              {#each dossier.state as item, i (i)}<span class="seg {item.status === 'done' || item.status === 'failing' ? item.status : 'open'}"></span>{/each}
              <span class="tally">{t('board.dossierTally', { done: marks[0], failing: marks[1], open: marks[2] })}</span>
            </div>
          {/if}
          {#if failed[card.id]}<p class="error" role="alert">{failed[card.id]}</p>{/if}
        </div>
      {:else if card.goal}
        <section>
          <h2>{t('board.taskGoal')}</h2>
          <div class="goal">{card.goal}</div>
        </section>
      {/if}
      {#if dossier?.state.length}
        <section>
          <h2>{t('board.dossierState')}</h2>
          <ul class="checks">
            {#each dossier.state as item, i (i)}
              <li class={item.status === 'done' || item.status === 'failing' ? item.status : 'open'}>
                <span class="ic" aria-hidden="true">{item.status === 'done' ? '✓' : item.status === 'failing' ? '!' : ''}</span><span>{@render rich(item.text)}</span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
      {#if dossier?.next.length}
        <section>
          <h2>{t('board.dossierNext')}</h2>
          <ol class="next">{#each dossier.next as step, i (i)}<li>{@render rich(step)}</li>{/each}</ol>
        </section>
      {/if}
      {#if dossier?.decisions.length}
        <section>
          <h2>{t('board.dossierDecisions')}</h2>
          <div class="decs">
            {#each dossier.decisions as d, i (i)}
              <div class="dec"><span class="who">{d.by === 'user' ? t('board.dossierByUser') : t('board.dossierByAgent')}</span><span>{@render rich(d.text)}</span></div>
            {/each}
          </div>
        </section>
      {/if}
      {#if dossier?.files.length}
        <section>
          <h2>{t('board.dossierFiles')}</h2>
          <div class="flist">
            {#each dossier.files as f, i (i)}
              {@const c = changes(f.path)}
              {@const cut = f.path.lastIndexOf('/') + 1}
              <div class="frow">
                <span class="path"><span class="dir">{f.path.slice(0, cut)}</span><span class="fname">{f.path.slice(cut)}</span></span>
                <span class="role">{@render rich(f.role)}</span>
                {#if c}<span class="nums">{#if c.add}<span class="plus">+{c.add}</span>{/if}{#if c.del}<span class="minus">−{c.del}</span>{/if}</span>{/if}
              </div>
            {/each}
          </div>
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

  .hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .herotop {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .lbl {
    font-size: 11.5px;
    font-weight: 500;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  .fresh {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    font-size: 12px;
    color: var(--text-faint);
  }

  .fresh .dot {
    background: var(--ok);
  }

  .fresh .dot.writing {
    background: var(--sub-running);
    animation: blink 1.2s ease-in-out infinite;
  }

  @keyframes blink {
    50% {
      opacity: 0.3;
    }
  }

  .mini {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
  }

  .goaltext {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-strong);
  }

  .summary {
    margin: 0;
    color: var(--text-muted);
  }

  .meter {
    display: flex;
    align-items: center;
    gap: 3px;
  }

  .meter .seg {
    flex: 1;
    max-width: 48px;
    height: 4px;
    border-radius: 2px;
  }

  .seg.done {
    background: var(--ok);
  }

  .seg.failing {
    background: var(--err);
  }

  .seg.open {
    background: var(--surface-4);
  }

  .tally {
    margin-left: 8px;
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .error {
    margin: 0;
    font-size: 12.5px;
    color: var(--err-text);
  }

  .checks {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .checks li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    line-height: 1.45;
  }

  .checks li.open {
    color: var(--text-dim);
  }

  .ic {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    margin-top: 1px;
    border-radius: 8px;
    font-size: 10px;
    font-weight: 700;
  }

  .done .ic {
    background: var(--ok);
    color: var(--ink);
  }

  .failing .ic {
    background: var(--err);
    color: var(--ink);
  }

  .open .ic {
    box-shadow: inset 0 0 0 1.5px var(--text-faint);
  }

  .next {
    margin: 0;
    padding-left: 20px;
    color: var(--text-2);
    line-height: 1.6;
  }

  .decs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .dec {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
    line-height: 1.45;
  }

  .who {
    font-size: 11.5px;
    color: var(--text-faint);
  }

  .flist {
    display: flex;
    flex-direction: column;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .frow {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 36px;
    padding: 0 12px;
    border-top: 1px solid var(--border);
    font-size: 12.5px;
  }

  .frow:first-child {
    border-top: none;
  }

  .path {
    min-width: 0;
    flex: 0 1 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--mono);
  }

  .dir {
    color: var(--text-faint);
  }

  .fname {
    color: var(--text-2);
  }

  .role {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-dim);
  }

  .nums {
    display: flex;
    gap: 6px;
    font: 11.5px var(--mono);
  }

  .plus {
    color: var(--ok);
  }

  .minus {
    color: var(--err);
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

  .inline {
    padding: 0 4px;
    border-radius: 3px;
    background: var(--surface-3);
    font-size: 0.92em;
    color: var(--text-2);
  }
</style>

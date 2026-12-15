<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { tick } from 'svelte'
  import Avatar from './Avatar.svelte'
  import Icon from './Icon.svelte'
  import Reviewers from './Reviewers.svelte'
  import { hostName, progress, refreshPull, type Pull, type Reviewer } from './pulls.svelte'
  import { errorText, t, type Key } from './i18n/index.svelte'

  type Person = { id: string; login: string; name: string; avatar: string }

  let { dir, pull }: { dir: string; pull: Pull } = $props()

  let open = $state(false)
  let query = $state('')
  let people = $state<Person[]>([])
  let looking = $state(false)
  let problem = $state('')
  let pending = $state<Record<string, { doing: 'add' | 'remove'; person: Person }>>({})
  let search = $state<HTMLInputElement>()
  let asked = 0
  let typing: ReturnType<typeof setTimeout> | undefined

  const VERDICT: Record<Reviewer['verdict'], Key> = {
    approved: 'review.verdictApproved',
    changes_requested: 'review.verdictChangesRequested',
    commented: 'review.verdictCommented',
    waiting: 'review.verdictWaiting',
  }

  const host = $derived(hostName(pull))
  const current = $derived([
    ...pull.reviewers.map((r) => ({ id: r.id ?? '', name: r.name, avatar: r.avatar, verdict: r.verdict })),
    ...Object.values(pending)
      .filter((p) => p.doing === 'add' && !pull.reviewers.some((r) => r.id === p.person.id))
      .map((p) => ({ id: p.person.id, name: p.person.name, avatar: p.person.avatar, verdict: 'waiting' as const })),
  ])
  const candidates = $derived(people.filter((p) => !current.some((r) => r.id === p.id)))

  async function look() {
    const mine = ++asked
    looking = true
    try {
      const found = await invoke<Person[]>('pull_people', { dir, number: pull.number, query })
      if (mine === asked) people = found
    } catch (e) {
      if (mine === asked) problem = errorText(e)
    } finally {
      if (mine === asked) looking = false
    }
  }

  async function toggle() {
    open = !open
    if (!open) return
    problem = ''
    query = ''
    look()
    await tick()
    search?.focus()
  }

  function typed() {
    clearTimeout(typing)
    typing = setTimeout(look, 250)
  }

  async function change(person: Person, doing: 'add' | 'remove') {
    problem = ''
    pending[person.id] = { doing, person }
    try {
      await invoke('pull_reviewers', { dir, number: pull.number, add: doing === 'add' ? [person.id] : [], remove: doing === 'remove' ? [person.id] : [] })
      await refreshPull(dir, pull.number)
    } catch (e) {
      problem = errorText(e)
    } finally {
      delete pending[person.id]
    }
    if (doing === 'add') search?.focus()
  }

  const personOf = (r: { id: string; name: string; avatar: string }): Person => people.find((p) => p.id === r.id) ?? { id: r.id, login: '', name: r.name, avatar: r.avatar }
</script>

<svelte:window onclick={(e) => open && !(e.target as HTMLElement).closest('[data-reviewers]') && (open = false)} onkeydown={(e) => e.key === 'Escape' && open && (open = false)} />

<span class="pick" data-reviewers>
  {#if current.length || pull.approvals}
    <button class="people" title={t('review.manageReviewers')} aria-haspopup="dialog" aria-expanded={open} onclick={toggle}>
      <Reviewers reviewers={pull.reviewers} />
      <span class="count">{progress(pull)}</span>
      <span class="grow"><Icon name="plus" size={11} /></span>
    </button>
  {:else}
    <button class="ask" aria-haspopup="dialog" aria-expanded={open} onclick={toggle}><Icon name="plus" size={12} />{t('review.reviewersButton')}</button>
  {/if}
  {#if open}
    <div class="picker" role="dialog" aria-label={t('review.reviewersButton')}>
      <div class="head">{t('review.reviewersButton')}<span class="n">{current.length}</span></div>
      {#if current.length}
        <div class="rows">
          {#each current as r (r.id || r.name)}
            {@const busy = pending[r.id]}
            {@const kept = r.verdict !== 'waiting'}
            <div class="person">
              <Avatar name={r.name} src={r.avatar} size={22} />
              <span class="name">
                <b>{r.name}</b>
                <small class:ok={r.verdict === 'approved'} class:bad={r.verdict === 'changes_requested'}>
                  {busy ? t(busy.doing === 'add' ? 'review.askingOn' : 'review.removingOn', { host }) : t(VERDICT[r.verdict])}
                </small>
              </span>
              <button
                class="drop"
                disabled={!!busy || kept || !r.id}
                title={kept ? t('review.reviewKept', { host }) : t('review.stopAsking', { name: r.name })}
                aria-label={kept ? t('review.reviewKept', { host }) : t('review.stopAsking', { name: r.name })}
                onclick={() => change(personOf(r), 'remove')}
              >
                <Icon name={busy ? 'spinner' : 'close'} />
              </button>
            </div>
          {/each}
        </div>
        <span class="rule" role="separator"></span>
      {/if}
      <label class="search">
        <Icon name="search" size={13} />
        <input bind:this={search} bind:value={query} oninput={typed} placeholder={t('review.addReviewer')} aria-label={t('review.addReviewer')} spellcheck="false" />
      </label>
      <div class="rows candidates">
        {#each candidates as p (p.id)}
          <button class="person" title={t('review.askReviewer', { name: p.name })} onclick={() => change(p, 'add')}>
            <Avatar name={p.name} src={p.avatar} size={22} />
            <span class="name">
              <b>{p.name}</b>
              {#if p.login && p.login !== p.name}<small class="login">{p.login}</small>{/if}
            </span>
            <span class="add"><Icon name="plus" /></span>
          </button>
        {:else}
          <span class="none">{looking ? t('review.lookingUpPeople') : query.trim() ? t('review.noOneMatches') : t('review.everyoneAsked')}</span>
        {/each}
      </div>
      {#if problem}<span class="problem" role="alert">{problem}</span>{/if}
    </div>
  {/if}
</span>

<style>
  .pick {
    position: relative;
    display: inline-flex;
  }

  .people {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 8px 0 6px;
    border-radius: 4px;
    white-space: nowrap;
  }

  .people:hover,
  .people[aria-expanded='true'] {
    background: var(--surface-3);
  }

  .count {
    font-size: 12px;
    color: var(--text-2);
  }

  .grow {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    color: var(--text-dim);
    box-shadow: inset 0 0 0 1px var(--border-dashed);
  }

  .people:hover .grow {
    color: var(--text-strong);
  }

  .ask {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-dashed);
    color: var(--text-2);
    font: 500 12.5px var(--sans);
    white-space: nowrap;
  }

  .ask:hover,
  .ask[aria-expanded='true'] {
    background: var(--surface-3);
    color: var(--text-strong);
  }

  .picker {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    width: 320px;
    display: flex;
    flex-direction: column;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    white-space: normal;
    text-align: left;
  }

  @container (max-width: 760px) {
    .picker {
      right: auto;
      left: 0;
    }
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .n {
    font: 500 11.5px var(--mono);
    letter-spacing: 0;
    color: var(--text-faint);
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .person {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 36px;
    padding: 0 6px 0 8px;
    border-radius: 4px;
  }

  .name {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name b,
  .name small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name b {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }

  .name small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .name small.ok {
    color: var(--ok-text);
  }

  .name small.bad {
    color: var(--err-text);
  }

  .name small.login {
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .drop,
  .add {
    flex: none;
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .drop:hover:not(:disabled) {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .drop:disabled {
    opacity: 0.4;
  }

  button.person {
    width: 100%;
    text-align: left;
  }

  button.person:hover,
  button.person:focus-visible {
    background: var(--menu-hover);
    outline: none;
  }

  button.person:hover .add {
    color: var(--text-strong);
  }

  .rule {
    height: 1px;
    margin: 6px;
    background: var(--border-strong);
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
    margin: 2px 2px 6px;
    color: var(--text-dim);
  }

  .search :global(svg.icon) {
    position: absolute;
    left: 10px;
  }

  .search input {
    width: 100%;
    height: 34px;
    padding: 0 10px 0 32px;
    border: none;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text);
    font: 13px var(--sans);
    outline: none;
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .search input:focus {
    box-shadow: inset 0 0 0 2px var(--border-focus);
  }

  .candidates {
    max-height: 190px;
    overflow: auto;
  }

  .none {
    padding: 8px;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .problem {
    padding: 6px 8px 2px;
    font-size: 12.5px;
    color: var(--err-text);
  }
</style>

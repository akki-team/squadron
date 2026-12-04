<script lang="ts">
  import { primary } from './shortcuts'
  import { untrack } from 'svelte'
  import { open as chooseFiles } from '@tauri-apps/plugin-dialog'
  import Attachment from './Attachment.svelte'
  import type { Card } from './board'
  import Dialog from './Dialog.svelte'
  import { t } from './i18n/index.svelte'
  import LaunchOptions from './LaunchOptions.svelte'
  import ParentPicker from './ParentPicker.svelte'
  import { imagePaste } from './paste'
  import type { Options } from './stream'
  import { codeOf, nameOf } from './taskref'

  let {
    card: initial,
    cards,
    fresh,
    linked,
    startable,
    options: defaults,
    onclose,
    onsave,
    onremove,
  }: {
    card: Card
    cards: Card[]
    fresh: boolean
    linked: boolean
    startable: boolean
    options: Options
    onclose: () => void
    onsave: (card: Card, start: false | { options: Options; worktree: string | null }) => void
    onremove?: () => void
  } = $props()

  let card = $state(untrack(() => $state.snapshot(initial)))
  let options = $state(untrack(() => ({ ...defaults })))
  let attachError = $state('')
  const parent = $derived(cards.find((c) => c.id === card.parent))

  function attach(paths: string[]) {
    const files = card.files ?? []
    card.files = [...files, ...paths.filter((p) => !files.includes(p))]
  }

  const clip = imagePaste(attach, (e) => (attachError = e))

  async function browseFiles() {
    const chosen = await chooseFiles({ multiple: true })
    if (chosen) attach(Array.isArray(chosen) ? chosen : [chosen])
  }

  function submit(event: Event, start = false) {
    event.preventDefault()
    if (!card.title.trim()) return
    const next = { ...$state.snapshot(card), title: card.title.trim(), prompt: card.prompt.trim(), goal: card.goal?.trim() ?? '', parent: card.parent || undefined }
    onsave(next, start ? { options: $state.snapshot(options), worktree: null } : false)
  }
</script>

<Dialog title={fresh ? t(card.parent ? 'board.newSubtask' : 'board.newTask') : t('board.task')} width={640} {onclose}>
  <form onsubmit={(e) => submit(e)}>
    {#if parent}
      <p class="linked">
        {t('board.subtaskOf')}
        {#if codeOf(parent.title)}<span class="code">{codeOf(parent.title)}</span>{/if}<span class="name">{nameOf(parent.title)}</span>
      </p>
    {/if}
    <div class="fields">
      <div class="group">
        <label for="card-title">{t('common.title')}</label>
        <!-- svelte-ignore a11y_autofocus -->
        <input id="card-title" class="field" bind:value={card.title} autofocus />
      </div>
      <div class="group">
        <label for="card-prompt">{t('common.description')}</label>
        <textarea
          id="card-prompt"
          class="field"
          rows="4"
          bind:value={card.prompt}
          placeholder={t('board.taskPromptPlaceholder')}
          onkeydown={(e) => (clip.key(e), primary(e) && e.key === 'Enter' && submit(e))}
          onpaste={clip.paste}
        ></textarea>
        <div class="files" aria-label={t('board.taskFiles')}>
          {#each card.files ?? [] as file, i (file)}<Attachment path={file} onremove={linked ? undefined : () => card.files?.splice(i, 1)} />{/each}
          {#if !linked}
            <button type="button" class="btn btn-secondary attach" title={t('board.attachTitle')} onclick={browseFiles}>
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                ><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" /></svg
              >{t('board.attach')}
            </button>
          {/if}
          {#if attachError}<span class="attach-error" role="alert">{attachError}</span>{/if}
        </div>
      </div>
      {#if linked}
        <div class="group">
          <label for="card-parent">{t('board.parentTask')}</label>
          <ParentPicker id="card-parent" {cards} self={card.id} bind:value={card.parent} />
        </div>
      {:else}
        <LaunchOptions bind:options open={!fresh && !!card.goal}>
          {#snippet before()}
            <div class="group">
              <label for="card-parent">{t('board.parentTask')}</label>
              <ParentPicker id="card-parent" {cards} self={card.id} bind:value={card.parent} />
            </div>
            <div class="group">
              <label for="card-goal">{t('common.doneWhen')}</label>
              <textarea id="card-goal" class="field" rows="2" bind:value={card.goal} placeholder={t('board.taskGoalPlaceholder')}></textarea>
            </div>
          {/snippet}
        </LaunchOptions>
      {/if}
    </div>
    <footer>
      {#if onremove}
        <button type="button" class="btn btn-danger" onclick={onremove}>{t('common.delete')}</button>
      {/if}
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" onclick={onclose}>{t('common.cancel')}</button>
      {#if linked}
        <button class="btn btn-primary" disabled={!card.title.trim()}>{t('common.save')}</button>
      {:else}
        <button type="button" class="btn btn-secondary" disabled={!card.title.trim()} onclick={(e) => submit(e)}>{fresh ? t('board.createTask') : t('common.save')}</button>
        <button type="button" class="btn btn-primary" disabled={!card.title.trim() || !startable} onclick={(e) => submit(e, true)}
          >{fresh ? t('board.createAndStart') : t('board.saveAndStart')}</button
        >
      {/if}
    </footer>
  </form>
</Dialog>

<style>
  .linked {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 0 22px 4px;
    font-size: 12.5px;
    color: var(--text-faint);
  }

  .linked .code {
    font: 11.5px var(--mono);
  }

  .linked .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-dim);
  }

  .fields {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 10px 22px 20px;
  }

  .group {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  label {
    font-weight: 600;
  }

  textarea {
    height: auto;
    padding: 12px 14px;
    resize: none;
    line-height: 1.5;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 16px 22px 20px;
    border-top: 1px solid var(--border);
  }

  footer .btn {
    height: 40px;
  }

  .spacer {
    flex: 1;
  }

  .files {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .attach {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
  }

  .attach-error {
    flex-basis: 100%;
    font-size: 12.5px;
    color: var(--err-text);
  }

  .btn-danger {
    background: #3a2420;
    color: #f8d5cc;
  }
</style>

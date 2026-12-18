<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { listen } from '@tauri-apps/api/event'
  import { ui } from './actions.svelte'
  import { cancelDownload, dictation, download, loadModel, setDictation, updateModel } from './dictation.svelte'
  import UpdateAction from './UpdateAction.svelte'
  import type { DictationConfig, Word } from './dictation'
  import { date, errorText, t } from './i18n/index.svelte'
  import { projects } from './projects.svelte'
  import { hint, settings } from './settings.svelte'

  type Input = { id: string; name: string }

  let error = $state('')
  let folder = $state('')
  let inputs = $state<Input[]>([])
  let level = $state(0)
  let hasKey = $state(false)
  let key = $state('')
  let keySaved = $state(false)
  let testing = $state(false)
  let tested = $state('')
  let project = $state(projects.current || projects.list[0]?.path || '')

  const config = $derived(settings.dictation)
  const mb = (bytes: number) => Math.round(bytes / 1e6)
  const fail = (e: unknown) => (error = errorText(e))
  const day = (at: string) => date(new Date(at), { month: 'short', day: 'numeric' })
  const trying = $derived(!!dictation.download && dictation.download.total > 0 && dictation.download.done >= dictation.download.total)

  loadModel().catch(fail)
  invoke<string>('dictation_folder').then((path) => (folder = path), fail)
  invoke<Input[]>('dictation_inputs').then((found) => (inputs = found), fail)
  invoke<boolean>('dictation_has_key').then((found) => (hasKey = found), fail)

  $effect(() => {
    void config.input
    invoke('dictation_monitor', { on: true }).catch(fail)
    const unlisten = listen<number>('dictation-monitor', ({ payload }) => (level = payload))
    return () => {
      invoke('dictation_monitor', { on: false })
      unlisten.then((stop) => stop())
    }
  })

  function change(patch: Partial<DictationConfig>) {
    error = ''
    setDictation(patch).then(() => dictation.error && ((error = dictation.error), (dictation.error = '')))
  }

  async function saveKey() {
    if (!key.trim()) return
    try {
      await invoke('dictation_set_key', { key })
      key = ''
      hasKey = keySaved = true
    } catch (e) {
      fail(e)
    }
  }

  async function test() {
    testing = true
    tested = ''
    error = ''
    const started = performance.now()
    try {
      await invoke('dictation_test')
      tested = t('dictation.connected', { time: ((performance.now() - started) / 1000).toFixed(1) })
    } catch (e) {
      fail(e)
    } finally {
      testing = false
    }
  }

  async function remove() {
    try {
      await invoke('dictation_remove')
      await loadModel()
    } catch (e) {
      fail(e)
    }
  }

  const add = (list: Word[], text: string) => (list.some((w) => w.text === text) ? list : [...list, { text, heard: '' }])

  function words(where: 'all' | string, next: (list: Word[]) => Word[]) {
    if (where === 'all') change({ words: next(config.words) })
    else change({ project_words: { ...config.project_words, [where]: next(config.project_words[where] ?? []) } })
  }

  function typed(e: KeyboardEvent & { currentTarget: HTMLInputElement }, where: string, list: Word[]) {
    const input = e.currentTarget
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault()
      words(where, (all) => add(all, input.value.trim()))
      input.value = ''
    }
    if (e.key === 'Backspace' && !input.value && list.length) words(where, (all) => all.slice(0, -1))
  }
</script>

{#snippet chips(where: string, list: Word[])}
  <div class="chips">
    {#each list as word, i (i)}
      <span class="chip"
        >{word.text}{#if word.heard}<span class="from">← {word.heard}</span>{/if}<button
          type="button"
          aria-label={t('dictation.removeWord', { word: word.text })}
          title={t('dictation.removeWord', { word: word.text })}
          onclick={() => words(where, (all) => all.filter((_, j) => j !== i))}>×</button
        ></span
      >
    {/each}
    <input placeholder={t('dictation.addWord')} aria-label={t('dictation.addWord')} onkeydown={(e) => typed(e, where, list)} />
  </div>
{/snippet}

<p class="intro">{t('dictation.intro')}</p>

<h3>{t('dictation.engine')}</h3>
<div class="options">
  <div class="option">
    <span class="label"><strong>{t('dictation.transcription')}</strong><small>{config.engine === 'local' ? t('dictation.localHelp') : t('dictation.serverHelp')}</small></span>
    <div class="segments">
      <button type="button" aria-pressed={config.engine === 'local'} onclick={() => change({ engine: 'local' })}>{t('dictation.thisComputer')}</button>
      <button type="button" aria-pressed={config.engine === 'server'} onclick={() => change({ engine: 'server' })}>{t('dictation.server')}</button>
    </div>
  </div>
</div>

{#if config.engine === 'local'}
  <div class="options">
    <div class="option">
      <span class="label">
        <span
          ><span class="name">parakeet-tdt-0.6b-v3</span>{#if dictation.model}<span class="size">{t('dictation.size', { size: mb(dictation.model.bytes) })}</span>{/if}{#if dictation.newer}<span
              class="newer">{day(dictation.newer.from)} → {day(dictation.newer.date)}</span
            >{/if}</span
        >
        {#if dictation.updating === 'busy'}
          <small>{trying ? t('dictation.updateTesting') : t('dictation.updateDownloading')}</small>
        {:else if dictation.updating === 'done'}
          <small class="done">{t('dictation.updateDone')}</small>
        {:else if dictation.updating === 'error'}
          <small class="bad">{dictation.updateError ? t('dictation.updateError', { error: dictation.updateError }) : t('dictation.updateFailed')}</small>
        {:else if dictation.newer}
          <small>{t('dictation.newerHelp', { date: day(dictation.newer.date) })}</small>
        {:else}
          <small>{t('dictation.credit')}</small>
        {/if}
      </span>
      {#if dictation.updating === 'busy' && trying}
        <UpdateAction kind="busy" label={t('dictation.updateChecking')} />
      {:else if (dictation.phase === 'download' || dictation.updating === 'busy') && dictation.download}
        {@const { done, total } = dictation.download}
        <span class="dl">
          <span>{t('dictation.progress', { done: mb(done), total: mb(total) })}</span>
          <span class="track"><i style:width="{total ? (done / total) * 100 : 0}%"></i></span>
        </span>
        <button type="button" class="btn btn-ghost" onclick={cancelDownload}>{t('common.cancel')}</button>
      {:else if dictation.model?.ready}
        {#if dictation.updating === 'done'}
          <UpdateAction kind="done" label={t('extensions.updated')} />
        {:else if dictation.updating === 'error'}
          <UpdateAction kind="retry" label={t('common.retry')} onclick={updateModel} />
        {:else if dictation.newer}
          <UpdateAction kind="go" label={t('extensions.updateNow')} onclick={updateModel} />
        {/if}
        <button type="button" class="icon-btn" aria-label={t('dictation.remove')} title={t('dictation.remove')} onclick={remove}>
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
        </button>
      {:else if dictation.model?.available}
        <button type="button" class="btn btn-ghost" onclick={() => download(false)}>{t('dictation.download')}</button>
      {/if}
    </div>
    <div class="option sub">
      <span class="label"><small>{t('dictation.folder', { path: folder })}{#if dictation.model?.ready}{' · '}{t('dictation.checkedDaily')}{/if}</small></span>
    </div>
  </div>
{:else}
  <div class="options">
    <label class="option">
      <span class="label"><strong>{t('dictation.address')}</strong><small>{t('dictation.addressHelp')}</small></span>
      <input class="field mono" value={config.server_url} placeholder="http://localhost:8000/v1" onchange={(e) => change({ server_url: e.currentTarget.value })} />
    </label>
    <label class="option">
      <span class="label"><strong>{t('dictation.model')}</strong><small>{t('dictation.modelHelp')}</small></span>
      <input class="field mono" value={config.server_model} onchange={(e) => change({ server_model: e.currentTarget.value })} />
    </label>
    <label class="option">
      <span class="label"><strong>{t('dictation.key')}</strong><small>{keySaved ? t('dictation.keySaved') : t('dictation.keyHelp')}</small></span>
      <input
        class="field"
        type="password"
        autocomplete="off"
        bind:value={key}
        placeholder={hasKey ? t('dictation.keyKept') : ''}
        onchange={saveKey}
        onkeydown={(e) => e.key === 'Enter' && saveKey()}
      />
    </label>
    <div class="option sub">
      <span class="label"><small>{#if tested}<span class="ok">{tested}</span>{:else}{t('dictation.testHelp')}{/if}</small></span>
      <button type="button" class="btn btn-ghost" disabled={testing || !config.server_url} onclick={test}>{testing ? t('dictation.testing') : t('dictation.test')}</button>
    </div>
  </div>
{/if}

<h3>{t('dictation.microphone')}</h3>
<div class="options">
  <label class="option">
    <span class="label"><strong>{t('dictation.input')}</strong><small>{t('dictation.inputHelp')}</small></span>
    <span class="meterbar" aria-hidden="true"><i style:width="{Math.min(1, level * 2) * 100}%"></i></span>
    <select class="field" value={config.input} onchange={(e) => change({ input: e.currentTarget.value })}>
      <option value="">{t('dictation.systemDefault')}</option>
      {#each inputs as input (input.id)}<option value={input.id}>{input.name}</option>{/each}
    </select>
  </label>
  <div class="option">
    <span class="label"><strong>{t('dictation.pushToTalk')}</strong><small>{t('dictation.pushHelp')}</small></span>
    <button type="button" class="key" onclick={() => (ui.settings = 'shortcuts')}>{hint('dictate')}</button>
  </div>
</div>

<h3>{t('dictation.vocabulary')}</h3>
<div class="options">
  <div class="option stack">
    <span class="label"><strong>{t('dictation.yourWords')}</strong><small>{t('dictation.yourWordsHelp')}</small></span>
    {@render chips('all', config.words)}
  </div>
  <div class="option stack">
    <div class="top">
      <span class="label"><strong>{t('dictation.projectWords')}</strong><small>{t('dictation.projectWordsHelp')}</small></span>
      <select class="field project" bind:value={project}>
        {#each projects.list as p (p.path)}<option value={p.path}>{p.name}</option>{/each}
      </select>
    </div>
    {#if project}{@render chips(project, config.project_words[project] ?? [])}{/if}
  </div>
</div>

{#if error}<p class="bad" role="alert">{error}</p>{/if}

<style>
  .intro {
    margin: 0;
    font-size: 13px;
    color: var(--text-dim);
  }

  h3 {
    margin: 6px 0 -8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .options {
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    padding: 8px 14px;
  }

  .option + .option {
    border-top: 1px solid var(--border);
  }

  .option.sub {
    min-height: 44px;
    padding-left: 40px;
  }

  .option .label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    font-weight: 400;
  }

  .option strong {
    font-size: 13px;
    font-weight: 600;
  }

  .option small {
    color: var(--text-dim);
    font-size: 12px;
  }

  .option .field {
    width: 260px;
    height: 32px;
    padding: 0 10px;
    font-size: 12.5px;
  }

  .option .field.mono {
    font-family: var(--mono);
    font-size: 12px;
  }

  .option .field.project {
    width: 200px;
  }

  .option .btn-ghost {
    height: 30px;
  }

  .segments {
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border-radius: 4px;
    background: var(--bg-main);
  }

  .segments button {
    height: 26px;
    padding: 0 12px;
    border-radius: 3px;
    color: var(--text-2);
    font-size: 12.5px;
  }

  .segments button[aria-pressed='true'] {
    background: var(--surface-4);
    color: var(--text-strong);
    font-weight: 600;
  }

  .name {
    font: 600 12.5px var(--mono);
    color: var(--text-strong);
  }

  .size {
    margin-left: 8px;
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .newer {
    display: inline-flex;
    margin-left: 8px;
    padding: 1px 6px;
    border-radius: 3px;
    background: var(--surface-3);
    font: 11.5px var(--mono);
    color: var(--text-2);
    white-space: nowrap;
  }

  .option small.done {
    color: var(--ok-text);
  }

  .option small.bad {
    color: var(--err-text);
  }

  .dl {
    width: 150px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .track,
  .meterbar {
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .meterbar {
    width: 120px;
  }

  .track i,
  .meterbar i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--ok);
  }

  .meterbar i {
    transition: width 0.08s;
  }

  .icon-btn {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    color: var(--text-faint);
  }

  .icon-btn:hover {
    background: var(--surface-3);
    color: var(--err-text);
  }

  .icon-btn svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ok {
    font: 12px var(--mono);
    color: var(--ok-text);
  }

  .key {
    min-width: 96px;
    height: 30px;
    padding: 0 10px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font: 12.5px var(--mono);
    color: var(--text-2);
  }

  .key:hover {
    background: var(--surface-3);
  }

  .stack {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding-bottom: 12px;
  }

  .stack .top {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .chips {
    width: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px;
    border-radius: 4px;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .chips:focus-within {
    box-shadow: inset 0 0 0 2px var(--border-focus);
  }

  .chip {
    height: 22px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 4px 0 8px;
    border-radius: 3px;
    background: var(--surface-3);
    font: 12px var(--mono);
    color: var(--text-3);
  }

  .from {
    margin-left: 2px;
    color: var(--text-faint);
  }

  .chip button {
    width: 16px;
    height: 16px;
    display: grid;
    place-items: center;
    border-radius: 3px;
    color: var(--text-faint);
    font-size: 13px;
  }

  .chip button:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .chips input {
    flex: 1;
    min-width: 140px;
    height: 22px;
    border: none;
    outline: none;
    background: none;
    color: var(--text);
    font: 12px var(--mono);
  }

  .chips input::placeholder {
    color: var(--text-faint);
    font-family: var(--sans);
  }

  .bad {
    margin: 0;
    color: var(--err-text);
  }
</style>

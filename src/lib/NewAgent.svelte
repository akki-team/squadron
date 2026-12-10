<script lang="ts">
  import { hint, is, settings } from './settings.svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { getCurrentWebview } from '@tauri-apps/api/webview'
  import { open as chooseFiles } from '@tauri-apps/plugin-dialog'
  import { ui } from './actions.svelte'
  import AgentDefinition from './AgentDefinition.svelte'
  import AgentPicker from './AgentPicker.svelte'
  import { agents, find } from './agents.svelte'
  import Attachment from './Attachment.svelte'
  import { draftClosed, draftNames, draftRegenerate, draftStarted, kept, type OpenDraft } from './drafts.svelte'
  import { brand, named } from './extension-pages.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import { fill, type Chip, type Draft, type DraftStatus, type Label } from './newAgentDraft'
  import { agentTypes, catalogs, models, type Definition } from './catalogs.svelte'
  import { families, find as findCommand, options as argumentsOf } from './commands'
  import Trans from './Trans.svelte'
  import Icon from './Icon.svelte'
  import { t, type Key } from './i18n/index.svelte'
  import GroupTile from './GroupTile.svelte'
  import OptionsButton from './OptionsButton.svelte'
  import { chain, logoFor } from './grouptabs'
  import { groupOf } from './groups'
  import { bottomShare, openPanel, sideSpan } from './layout.svelte'
  import LaunchOptions from './LaunchOptions.svelte'
  import { defaultsFor, projects, type Project } from './projects.svelte'
  import { tick, untrack, type Snippet } from 'svelte'
  import { Mention } from './mention.svelte'
  import { imagePaste } from './paste'
  import Composer from './Composer.svelte'
  import DictationMic from './DictationMic.svelte'
  import DictationSetup from './DictationSetup.svelte'
  import DictationHint from './DictationHint.svelte'
  import FixWord from './FixWord.svelte'
  import { cancel as cancelDictation, dictation, learn, start as startDictation, stop as stopDictation, wordsFor } from './dictation.svelte'
  import { corrected, promptFor } from './dictation'
  import { binding, combo } from './shortcuts'
  import type { Options } from './stream'

  let {
    project,
    draft = { name: '', text: '' },
    linked,
    start,
    onclose,
    tools,
    panels,
  }: {
    project: Project
    draft?: { name: string; text: string }
    linked?: OpenDraft
    start: (name: string, options: Options, text: string, goal: string, worktree: string | null, files: string[], link?: Chip) => unknown
    onclose: () => void
    tools?: Snippet
    panels?: Snippet
  } = $props()

  const saved = untrack(() => (linked ? undefined : kept.get(project.path)))
  let name = $state(untrack(() => linked?.draft.name ?? saved?.name ?? draft.name))
  let text = $state(untrack(() => linked?.draft.text ?? saved?.text ?? draft.text))
  let options = $state<Options>(untrack(() => saved?.options ?? defaultsFor(project.path)))
  let goal = $state(untrack(() => linked?.draft.goal ?? saved?.goal ?? ''))
  let applied = untrack(() => ({ name, text, goal }))
  let tied = $state(untrack(() => !!linked))
  let link = $state(untrack(() => linked?.draft.link ?? null))
  let picks = $state(untrack(() => linked?.draft.choices ?? null))
  let status = $state<DraftStatus | null>(untrack(() => linked?.draft.status ?? null))
  let context = $state(untrack(() => linked?.draft.context ?? ''))
  let preparing = untrack(() => (status?.state === 'running' ? status.text : undefined))
  let started = false
  const running = $derived(tied && status?.state === 'running')
  let since = $state(0)
  let now = $state(0)
  const elapsed = $derived(`${Math.floor((now - since) / 60000)}:${String(Math.floor((now - since) / 1000) % 60).padStart(2, '0')}`)

  $effect(() => {
    if (!running) return
    since = now = Date.now()
    const timer = setInterval(() => (now = Date.now()), 1000)
    return () => clearInterval(timer)
  })
  const said = (label: Label | undefined) => (label === undefined ? '' : typeof label === 'string' ? label : named(label))

  function apply(update: Draft) {
    const next = fill({ name, text, goal }, applied, update)
    ;({ name, text, goal } = next.form)
    applied = next.applied
    if (update.context !== undefined) context = update.context
    if (update.link !== undefined) link = update.link
    if (update.choices !== undefined) picks = update.choices
    if (update.status !== undefined) status = update.status
    if (status?.state === 'running' && status.text) preparing = status.text
  }

  $effect(() => {
    const updates = linked?.updates
    if (!updates?.length) return
    untrack(() => {
      for (const update of updates.splice(0)) if (tied) apply(update)
    })
  })

  function regenerate() {
    if (!linked) return
    text = applied.text = ''
    status = { state: 'running', text: preparing }
    draftRegenerate(linked, picks?.items.filter((c) => c.on).map((c) => c.id) ?? [])
  }

  function toggle(id: string | null, on: boolean) {
    for (const c of picks?.items ?? []) if (id === null || c.id === id) c.on = on
    if (text === applied.text) regenerate()
  }

  function unlink() {
    if (linked) draftClosed(linked)
    tied = false
    link = picks = status = null
    context = ''
  }

  $effect(() => () => {
    if (linked && tied && !started) draftClosed(linked)
  })
  let worktree = $state<string | null>(untrack(() => saved?.worktree ?? null))
  let files = $state<string[]>(untrack(() => saved?.files ?? []))

  $effect(() => {
    const draft = { name, text, goal, files: $state.snapshot(files), worktree, options: $state.snapshot(options) }
    if (!linked && !started) kept.set(project.path, draft)
  })

  $effect(() => {
    draftNames[project.path] = name
  })

  let headerHeight = $state(0)
  let renaming = $state(false)
  let tuning = $state(false)
  let goalOpen = $state(untrack(() => !!goal))
  let confirming = $state(false)
  const heading = `board.draftHeading${1 + Math.floor(Math.random() * 8)}` as Key
  const lineage = $derived(chain(projects.groups, groupOf(projects.groups, project)))
  const logo = $derived(lineage.length ? logoFor(projects.groups, lineage[0], project) : null)
  const levels = $derived(models().find((m) => m.value === options.model)?.supportedEffortLevels)

  let held = false
  let down = false
  let fixing = $state<null | { from: number; to: number; text: string; rect: { left: number; right: number; top: number } }>(null)
  $effect(() => () => void cancelDictation())

  function dictate() {
    if (dictation.phase === 'rec') return finishDictation()
    if (dictation.phase !== 'idle' && dictation.phase !== 'need') return
    const words = wordsFor(project.path)
    startDictation({ show: (done, partial) => message.hear(corrected(done, words), corrected(partial, words)), drop: () => message.unhear() })
  }

  function finishDictation() {
    held = false
    const words = wordsFor(project.path)
    const hints = [project.name, project.branch ?? '', ...mentions.paths.map((p) => p.split('/').pop() ?? '')]
    stopDictation(promptFor(hints, words.map((w) => w.text)), words, (said) => message.dictate(said))
  }

  function dictationKeys(e: KeyboardEvent) {
    const shortcut = binding(settings.keys, 'dictate')
    const own = combo(e).split('+').pop() === shortcut.split('+').pop()
    if (e.type === 'keyup') {
      if (own) down = false
      return held && finishDictation()
    }
    if (own && down) {
      e.preventDefault()
      e.stopPropagation()
    } else if (combo(e) === shortcut) {
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      down = true
      held = dictation.phase !== 'rec'
      dictate()
    } else if (e.key === 'Escape' && (fixing || cancelDictation())) {
      e.preventDefault()
      e.stopPropagation()
      held = false
      fixing = null
    }
  }

  function fixWord(fixed: string, where: 'project' | 'all') {
    if (!fixing) return
    const { from, to, text: heard } = fixing
    fixing = null
    message.fix(from, to, fixed)
    learn(heard, fixed, where, project.path, () => message.slice(from, from + fixed.length) === fixed && message.fix(from, from + fixed.length, heard))
  }

  function toggleGoal() {
    goalOpen = !goalOpen
    if (goalOpen) tick().then(() => document.getElementById('done-when')?.focus())
  }

  function clear() {
    if (!confirming) {
      confirming = true
      return
    }
    confirming = false
    reset()
  }

  function reset() {
    name = text = goal = ''
    applied = { name, text, goal }
    files = []
    attachError = ''
    message.focus()
  }
  let attachError = $state('')
  let prefilled = $state(false)
  let reading = $state<string | null>(null)

  function persona(agent: string | undefined, found: Definition | null) {
    options.agent = agent
    prefilled = false
    if (!agent) return
    const model = found?.model ?? agentTypes(project.path).find((a) => a.name === agent)?.model
    if (model && (families(models()).includes(model) || models().some((m) => m.value === model))) {
      options.model = model
      prefilled = true
    }
    const effort = found?.effort as Options['effort'] | undefined
    if (effort && ['low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) {
      options.effort = effort
      prefilled = true
    }
  }

  function attach(paths: string[]) {
    files = [...files, ...paths.filter((p) => !files.includes(p))]
  }

  const clip = imagePaste(attach, (e) => (attachError = e))

  $effect(() => {
    let stop: (() => void) | undefined
    let gone = false
    untrack(() => ui.drops++)
    getCurrentWebview()
      .onDragDropEvent(({ payload }) => payload.type === 'drop' && attach(payload.paths))
      .then((unlisten) => (gone ? unlisten() : (stop = unlisten)))
      .catch(() => {})
    return () => {
      gone = true
      ui.drops--
      stop?.()
    }
  })

  type Choice = { value: string; label: string; text: string; at?: number; detail?: string; usage?: string }

  let message: ReturnType<typeof Composer>
  let form: HTMLFormElement

  $effect(() => {
    if (!running) return
    return () =>
      untrack(() => {
        if (!running && !form.contains(document.activeElement)) message.focus()
      })
  })
  let dismissed = $state('')
  let chosen = $state('')
  let pick = $state(0)
  const mentions = new Mention(() => text, () => project.path)
  const skills = $derived(
    agents.list.findLast((a) => a.project === project.path && !a.review && a.skills.length)?.skills ?? agents.list.findLast((a) => a.skills.length)?.skills ?? [],
  )
  const commands = $derived(
    catalogs[project.path]?.commands.filter((c) => !c.builtin) ??
      (Object.values(catalogs).at(-1)?.commands ?? skills.map((name) => ({ name, description: '' }))).filter((c) =>
        skills.some((s) => s === c.name || s.endsWith(`:${c.name}`)),
      ),
  )
  const stage = $derived.by(() => {
    if (text === dismissed || mentions.found) return null
    const m = /^\/(\S*)(?:\s+(\S*))?$/.exec(text)
    if (!m) return null
    if (m[2] === undefined) return { query: m[1].toLowerCase() }
    const command = findCommand(commands, m[1])
    return command ? { command, query: m[2].toLowerCase() } : null
  })
  const choices = $derived.by((): Choice[] => {
    if (text === dismissed) return []
    if (!stage) return mentions.choices
    const q = stage.query
    if (!stage.command)
      return commands
        .filter((c) => c.name.toLowerCase().includes(q))
        .map((c) => ({ value: c.name, label: `/${c.name}`, detail: c.description, usage: c.argumentHint, text: `/${c.name} ` }))
        .sort((a, b) => Number(!a.value.startsWith(q)) - Number(!b.value.startsWith(q)) || a.value.localeCompare(b.value))
    const name = stage.command.name
    return argumentsOf(stage.command)
      .filter((o) => `${o.value} ${o.label ?? ''}`.toLowerCase().includes(q))
      .map((o) => ({ value: o.value, label: o.label ?? o.value, detail: o.detail, text: `/${name} ${o.value} ` }))
  })
  const usage = $derived(stage?.command && (choices.length || !stage.query) ? stage.command : null)

  $effect(() => {
    void mentions.found?.query
    void stage?.command
    pick = 0
  })

  function choose(choice: Choice) {
    text = choice.text
    chosen = choice.at === undefined ? choice.text : ''
    const at = (mentions.caret = choice.at ?? choice.text.length)
    message.focus()
    tick().then(() => message.setSelectionRange(at, at))
  }

  function keys(event: KeyboardEvent) {
    clip.key(event)
    if (choices.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      pick = (pick + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
      tick().then(() => document.querySelector('.mentions [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }))
    } else if (choices.length && (is(event, 'suggestion') || (event.key === 'Enter' && !is(event, 'start') && !event.shiftKey))) {
      event.preventDefault()
      choose(choices[pick])
    } else if (event.key === 'Backspace' && text === chosen && text.endsWith(' ') && message.selection().from === text.length) {
      event.preventDefault()
      text = chosen = text.replace(/[^\s/]+ $/, '')
    } else if ((choices.length || usage) && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dismissed = text
    } else if (is(event, 'start')) submit(event)
  }

  async function browseFiles() {
    const chosen = await chooseFiles({ multiple: true })
    if (chosen) attach(Array.isArray(chosen) ? chosen : [chosen])
  }

  const ready = true

  function submit(event?: Event) {
    event?.preventDefault()
    if (!ready) return
    started = true
    if (!linked) kept.delete(project.path)
    const from = tied ? linked : undefined
    const launched = start(
      name.trim(),
      $state.snapshot(options),
      [text.trim(), tied ? context.trim() : ''].filter(Boolean).join('\n\n'),
      goal.trim(),
      worktree,
      $state.snapshot(files),
      from && link ? { ...$state.snapshot(link), extension: from.extension } : undefined,
    )
    if (from)
      Promise.resolve(launched).then((id) => {
        const agent = typeof id === 'string' ? find(id) : undefined
        if (agent) draftStarted(from, agent)
      })
    delete draftNames[project.path]
    onclose()
  }
</script>

<main style:--panel-top="{headerHeight}px" style:--panel-share={bottomShare(openPanel(project.path))} style:--panel-side={sideSpan(openPanel(project.path))}>
  <section class="conversation" aria-label={t('common.newAgent')}>
    <div class="top" bind:offsetHeight={headerHeight}>
      <div class="title">
        <div class="heading">
          {#if renaming}
            <!-- svelte-ignore a11y_autofocus -->
            <input
              id="agent-name"
              class="rename"
              aria-label={t('common.name')}
              bind:value={name}
              placeholder={t('board.namePlaceholder')}
              autofocus
              onkeydown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.preventDefault(), (renaming = false))}
              onblur={() => (renaming = false)}
            />
          {:else}
            <h1><button type="button" class="name" class:unnamed={!name.trim()} title={t('board.namePlaceholder')} onclick={() => (renaming = true)}>{name.trim() || t('common.newAgent')}</button></h1>
          {/if}
        </div>
        <span class="meta" data-options>
          <span class="info"><OptionsButton {options} {levels} expanded={tuning} onclick={() => (tuning = !tuning)} /></span>
          <button type="button" class="chip" class:persona={!!options.agent} aria-expanded={tuning} onclick={() => (tuning = !tuning)}>
            <Icon name="persona" size={13} />{options.agent ?? t('board.draftAgentDefault')}
          </button>
          <button type="button" class="chip" aria-pressed={goalOpen} onclick={toggleGoal}>
            <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>{t('common.doneWhen')}
          </button>
          {#if tuning}
            <div class="tuning" role="dialog" aria-label={t('board.draftOptions')}>
              <LaunchOptions bind:options bare>
                {#snippet picker()}
                  <AgentPicker project={project.path} agent={options.agent} onpick={persona} onread={(agent) => (reading = agent)} />
                {/snippet}
              </LaunchOptions>
              {#if prefilled}<p class="prefilled">{t('persona.prefilled')}</p>{/if}
            </div>
          {/if}
        </span>
      </div>
      {@render tools?.()}
    </div>
    <div class="stack">
      <div class="middle">
        <div class="hero">
          <h2>
            {#if project.icon || project.image}<GroupTile group={project} size={32} />{:else if logo && (logo.image || logo.icon || logo.color)}<GroupTile group={logo} size={32} />{:else}<span class="square" style:background={project.color} aria-hidden="true"></span>{/if}
            {t(heading, { project: project.name })}
          </h2>
          <p>{t('board.draftIn', { project: project.name })}{#if project.branch} · <code>{project.branch}</code>{/if}</p>
        </div>
      </div>
      <form class="composer" bind:this={form} onsubmit={submit}>
        {#if tied && link && linked}
          <div class="linked wide">
            <ExtensionLogo {...brand(linked.extension)} size={20} />
            {#if link.url}
              {@const url = link.url}
              <button type="button" class="key" title={t('board.draftOpenLink')} onclick={() => invoke('open_link', { url })}>{link.key}</button>
            {:else}
              <span class="key">{link.key}</span>
            {/if}
            <span class="title">{link.title}</span>
            <button type="button" class="unlink" aria-label={t('board.draftUnlink')} title={t('board.draftUnlink')} onclick={unlink}>✕</button>
          </div>
        {/if}
        {#if tied && picks?.items.length}
          {@const on = picks.items.filter((c) => c.on).length}
          <details class="context wide">
            <summary>
              <span class="chevron" aria-hidden="true">›</span>{said(picks.label)}
              <span class="count">· {t('board.draftChoices', { count: on, total: picks.items.length })}</span>
            </summary>
            <div class="context-fields">
              <label class="all"><input type="checkbox" checked={on === picks.items.length} onchange={(e) => toggle(null, e.currentTarget.checked)} />{t('board.draftAll')}</label>
              {#each picks.items as c (c.id)}
                <label><input type="checkbox" checked={c.on} onchange={(e) => toggle(c.id, e.currentTarget.checked)} />{said(c.label)}</label>
              {/each}
            </div>
          </details>
        {/if}
        {#if tied && status && !running}
          <div class="brief wide" class:failed={status.state === 'error'} role="status">
            <span class="pulse" aria-hidden="true"></span>
            <span class="what">{said(status.text) || t(status.state === 'done' ? 'board.draftDone' : 'board.draftFailed')}</span>
            <button type="button" class="regen" onclick={regenerate}>↻ {t('board.draftRegenerate')}</button>
          </div>
        {/if}
        {#if running}
          <div class="haiku wide" role="status">
            <span class="spark" aria-hidden="true">✦</span>
            <span class="doing">{said(status?.text) || t('board.draftRunning')}</span>
            <span class="elapsed">{elapsed}</span>
          </div>
        {/if}
        {#if goalOpen}
          <div class="goal wide">
            <label for="done-when">{t('common.doneWhen')}</label>
            <textarea id="done-when" class="field" rows="2" bind:value={goal} placeholder={t('board.agentGoalPlaceholder')} onkeydown={(e) => is(e, 'start') && submit(e)}></textarea>
          </div>
        {/if}
        {#if files.length || attachError}
          <div class="files wide" aria-label={t('board.taskFiles')}>
            {#each files as file, i (file)}<Attachment path={file} onremove={() => files.splice(i, 1)} />{/each}
            {#if attachError}<span class="attach-error" role="alert">{attachError}</span>{/if}
          </div>
        {/if}
        <div class="write wide">
          {#if choices.length || usage}
            <div class="mentions" role="listbox" aria-label={usage ? t('agent.argumentsOf', { command: usage.name }) : stage ? t('agent.skills') : t('agent.files')}>
              {#if usage}
                <div class="usage" role="presentation">
                  <span class="name">/{usage.name}</span>
                  <span class="what">{usage.description}</span>
                  {#if usage.argumentHint}<code>{usage.argumentHint}</code>{/if}
                </div>
              {:else if stage}
                <div class="section" role="presentation">{t('agent.skills')}</div>
              {/if}
              {#each choices as choice, i (choice.value)}
                <button type="button" role="option" aria-selected={i === pick} onmousemove={() => (pick = i)} onmousedown={(e) => e.preventDefault()} onclick={() => choose(choice)}>
                  <span class="line">{choice.label}{#if i === pick && choice.usage}<code>{choice.usage}</code>{/if}</span>
                  {#if i === pick && choice.detail}<span class="about">{choice.detail}</span>{/if}
                </button>
              {/each}
              {#if stage}
                <div class="keys-help" role="presentation">
                  {#if choices.length}<Trans k="agent.keysMove">{#snippet up()}<kbd>↑</kbd>{/snippet}{#snippet down()}<kbd>↓</kbd>{/snippet}</Trans>{' · '}<Trans k="agent.keysChoose"
                      >{#snippet tab()}<kbd>{hint('suggestion')}</kbd>{/snippet}{#snippet enter()}<kbd>{t('agent.keyEnter')}</kbd>{/snippet}</Trans
                    >{' · '}{/if}{#if text === chosen && text.endsWith(' ')}<Trans k="agent.keysBack">{#snippet key()}<kbd>⌫</kbd>{/snippet}</Trans>{' · '}{/if}<Trans k="agent.keysClose"
                    >{#snippet key()}<kbd>{t('agent.keyEsc')}</kbd>{/snippet}</Trans
                  >
                </div>
              {/if}
            </div>
          {/if}
          <DictationSetup />
          <div class="bar" class:preparing={running} class:listening={dictation.phase === 'rec'}>
            <div class="message">
              <Composer
                id="first-message"
                label={t('board.firstMessage')}
                bind:value={text}
                bind:this={message}
                placeholder={running ? '' : t('board.draftPlaceholder')}
                autofocus={!running}
                onkeydown={keys}
                onpaste={(e) => clip.paste(e, message)}
                oncaret={mentions.track}
                files={mentions.paths}
                onfix={(word) => (fixing = word)}
              />
              {#if running && !text}<div class="skeleton" aria-hidden="true"><span></span><span></span></div>{/if}
            </div>
            {#if !tied && (text || goal || files.length)}
              <button type="button" class="btn-icon" class:confirming aria-label={t(confirming ? 'board.clearConfirm' : 'board.clearDraft')} title={t(confirming ? 'board.clearConfirm' : 'board.clearDraft')} onclick={clear} onmouseleave={() => (confirming = false)}
                ><Icon name="retry" size={14} /></button
              >
            {/if}
            <DictationMic onclick={dictate} />
            <button type="button" class="btn-icon" aria-label={t('board.attach')} title={t('board.attachTitle')} onclick={browseFiles}>
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                ><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" /></svg
              >
            </button>
            <button class="btn btn-primary send">{t('board.startAgent')}<span class="keys">{#each hint('start').split(' ') as key, i (i)}<kbd>{key}</kbd>{/each}</span></button>
          </div>
          <DictationHint project={project.name} />
          {#if fixing}
            <FixWord heard={fixing.text} rect={fixing.rect} project={project.name} onfix={fixWord} onclose={() => (fixing = null)} />
          {/if}
          {#if tied && context}
            <p class="added">{link ? t('board.draftAdded', { key: link.key }) : t('board.draftAddedContext')}</p>
          {/if}
        </div>
      </form>
    </div>
  </section>
  {@render panels?.()}
</main>

{#if reading}<AgentDefinition project={project.path} name={reading} onclose={() => (reading = null)} />{/if}

<svelte:window
  onpointerdown={(e) => tuning && !(e.target as Element).closest('[data-options]') && (tuning = false)}
  onkeydowncapture={dictationKeys}
  onkeyupcapture={dictationKeys}
  onblur={() => (down = false)}
/>

<style>
  main {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    background: var(--bg-main);
  }

  .conversation {
    position: relative;
    flex: 1;
    align-self: flex-start;
    min-width: 360px;
    height: calc(100% - (100% - var(--panel-top, 0px)) * var(--panel-share, 0));
    padding-right: var(--panel-side, 0px);
    display: flex;
    flex-direction: column;
  }

  .top {
    position: relative;
    z-index: 22;
    min-height: 60px;
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 12px;
    padding: 10px 20px;
    border-bottom: 1px solid var(--border);
  }

  .title {
    flex: 1;
    min-width: min-content;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .heading {
    contain: inline-size;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  h1 .name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: 3px;
    text-align: left;
  }

  h1 .name:hover {
    box-shadow: 0 0 0 4px var(--surface-2);
    background: var(--surface-2);
  }

  .rename {
    width: min(420px, 100%);
    height: 26px;
    padding: 0 6px;
    margin-left: -6px;
    border: none;
    border-radius: 3px;
    outline: none;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 2px var(--border-focus);
    font-size: 15px;
    font-weight: 600;
  }

  .rename::placeholder {
    color: var(--text-faint);
    font-weight: 400;
  }

  .meta {
    position: relative;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .info {
    display: inline-flex;
    align-items: center;
    margin-right: 6px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 12px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 13px;
    color: var(--text-2);
    white-space: nowrap;
  }

  .chip:hover,
  .chip[aria-expanded='true'] {
    background: var(--surface-3);
  }

  .chip.persona {
    background: var(--persona-bg);
    box-shadow: inset 0 0 0 1px var(--persona-line);
    color: var(--persona);
    font-family: var(--mono);
    font-size: 12.5px;
  }

  .chip[aria-pressed='true'] {
    background: var(--surface-5);
    box-shadow: inset 0 0 0 1px var(--text-faint);
    color: var(--text-strong);
  }

  .chip svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tuning {
    position: absolute;
    top: 42px;
    left: 0;
    z-index: 30;
    width: 480px;
    max-width: calc(100vw - 40px);
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border-radius: 6px;
    background: var(--bg-main);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    font-size: 13.5px;
    color: var(--text);
  }

  .tuning :global(.option-menu),
  .tuning :global(.option-row .menu) {
    top: calc(100% + 2px);
    bottom: auto;
  }

  .stack {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .middle {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .hero {
    padding: 20px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    max-width: var(--conversation-width);
    text-align: center;
  }

  .hero h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    color: var(--text-strong);
    text-wrap: balance;
  }

  .hero :global(.tile) {
    border-radius: 6px;
  }

  .square {
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 3px;
  }

  .hero p {
    margin: 0;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .hero code {
    font: 11.5px var(--mono);
    color: var(--text-3);
  }

  .composer {
    position: relative;
    flex: 0 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 20px 18px;
    border-top: 1px solid var(--border);
  }

  .composer > * {
    flex: none;
  }

  .composer > .write {
    flex: 0 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .write > * {
    flex: none;
  }

  .write > :global(.hint) {
    flex: none;
    width: 100%;
  }

  .write > .bar {
    flex: 0 1 auto;
    min-height: 0;
  }

  .wide {
    width: 100%;
    max-width: var(--conversation-width);
    margin: 0 auto;
  }

  .goal {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .goal label {
    font-size: 13px;
    font-weight: 600;
  }

  textarea {
    height: auto;
    padding: 12px 14px;
    resize: none;
    line-height: 1.5;
  }

  .write {
    position: relative;
  }

  .write .mentions {
    top: auto;
    bottom: calc(100% + 4px);
    max-height: 340px;
  }

  .bar {
    display: flex;
    align-items: flex-end;
    gap: 10px;
    padding: 8px 8px 8px 18px;
    border-radius: 6px;
    background: var(--surface-2);
  }

  .bar.listening {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--recording) 55%, transparent);
  }

  .message {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }

  .message :global(.composer-field),
  .message :global(.cm-editor) {
    flex: 0 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .bar :global(.cm-scroller) {
    min-height: 38px;
    padding: 9px 0;
    overflow-y: auto;
  }

  .btn-icon.confirming {
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err-text);
  }

  .send {
    gap: 10px;
    font-weight: 600;
  }

  .bar.preparing {
    position: relative;
  }

  .bar.preparing::after {
    content: '';
    position: absolute;
    inset: 0;
    padding: 1.5px;
    border-radius: 6px;
    pointer-events: none;
    background: conic-gradient(
      from var(--snake),
      color-mix(in srgb, var(--background) 25%, transparent) 0deg 230deg,
      var(--background) 300deg,
      color-mix(in srgb, var(--background) 15%, white) 345deg,
      color-mix(in srgb, var(--background) 25%, transparent) 360deg
    );
    -webkit-mask:
      linear-gradient(black 0 0) content-box,
      linear-gradient(black 0 0);
    mask:
      linear-gradient(black 0 0) content-box,
      linear-gradient(black 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
    animation: snake 2.4s linear infinite;
  }

  .haiku {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 14px 0 18px;
    font-size: 12.5px;
    color: var(--text-2);
  }

  .what {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 12.5px;
  }

  .usage .what {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--text-muted);
  }

  .added {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--text-faint);
  }

  .count {
    color: var(--text-dim);
  }

  @keyframes grow {
    0% {
      transform: scaleX(0);
      opacity: 0;
    }
    25% {
      transform: scaleX(1);
      opacity: 1;
    }
    85% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  .linked {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 8px 0 10px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 13px;
  }

  .linked .key {
    font: 600 12.5px var(--mono);
    color: var(--text-strong);
  }

  button.key:hover {
    color: var(--accent-link);
  }

  .linked .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-2);
  }

  .unlink {
    width: 24px;
    height: 24px;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .unlink:hover {
    background: var(--surface-3);
  }

  .context summary {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    color: var(--text-muted);
    cursor: pointer;
    list-style: none;
  }

  .context summary::-webkit-details-marker {
    display: none;
  }

  .chevron {
    display: inline-grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    background: var(--surface-3);
    transition: transform 0.15s;
  }

  .context[open] .chevron {
    transform: rotate(90deg);
  }

  .context-fields {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px 12px;
    margin-top: 10px;
    padding: 12px;
    border-radius: 6px;
    background: var(--surface-1);
    font-size: 12.5px;
  }

  .context-fields label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 400;
    color: var(--text-2);
    cursor: pointer;
  }

  .context-fields input {
    accent-color: var(--accent);
  }

  .context-fields .all {
    grid-column: 1 / -1;
    font-weight: 600;
  }

  .brief {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
    padding: 0 10px 0 12px;
    border-radius: 6px;
    background: var(--ok-bg);
    box-shadow: inset 0 0 0 1px var(--ok-line);
    font-size: 12.5px;
    color: var(--text-2);
  }

  .brief.failed {
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err-text);
  }

  .pulse {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
  }

  .brief.failed .pulse {
    background: var(--err);
  }

  .regen {
    flex: none;
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    font-size: 12px;
    color: var(--text-2);
  }

  .regen:hover {
    background: var(--surface-3);
  }

  .prefilled {
    margin: -4px 0 0;
    color: var(--persona);
    font-size: 12px;
  }

  .mentions {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 20;
    max-height: 240px;
    overflow-y: auto;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .mentions button {
    display: block;
    width: 100%;
    min-height: 32px;
    padding: 6px 10px;
    border-radius: 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: left;
    font: 13px var(--mono);
    color: var(--text-strong);
  }

  .mentions button[aria-selected='true'] {
    background: var(--menu-hover);
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .mentions code {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font: 12px var(--mono);
    color: var(--accent-soft);
  }

  .about {
    display: block;
    margin-top: 3px;
    font: 12.5px/18px var(--sans);
    color: var(--text-muted);
  }

  .section {
    padding: 6px 10px 4px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--accent-soft);
  }

  .usage {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: baseline;
    gap: 4px 12px;
    margin: -6px -6px 6px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
  }

  .usage .name {
    font: 13px var(--mono);
    color: var(--text-strong);
  }

  .usage code {
    grid-column: 1 / -1;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .keys-help {
    position: sticky;
    bottom: -6px;
    margin: 6px -6px -6px;
    padding: 7px 16px;
    border-top: 1px solid var(--border);
    background: var(--surface-2);
    font-size: 11.5px;
    color: var(--text-dim);
  }

  .keys-help kbd {
    padding: 0 4px;
    border: 0;
    border-radius: 3px;
    background: var(--surface-3);
    font: 11px var(--mono);
    color: var(--text-2);
  }

  .spark {
    color: var(--background);
    animation: pulse 1.6s ease-in-out infinite;
  }

  .doing {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .elapsed {
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .message {
    position: relative;
    align-self: stretch;
  }

  .skeleton {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 9px;
    pointer-events: none;
  }

  .skeleton span {
    height: 9px;
    border-radius: 2px;
    background: var(--surface-3);
    transform-origin: left;
    animation: grow 3.6s ease-out infinite;
  }

  .skeleton span:nth-child(1) {
    width: 92%;
  }

  .skeleton span:nth-child(2) {
    width: 84%;
    animation-delay: 0.5s;
  }

  .files {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .attach-error {
    flex-basis: 100%;
    font-size: 12.5px;
    color: var(--err-text);
  }

  .keys {
    display: flex;
    gap: 3px;
    opacity: 0.5;
  }

  kbd {
    padding: 1px 5px;
    border: 1px solid currentColor;
    border-radius: 4px;
    font: 500 11px var(--mono);
  }
</style>

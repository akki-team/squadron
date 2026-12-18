<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { ui } from './actions.svelte'
  import { t } from './i18n/index.svelte'
  import { editProject, type Project } from './projects.svelte'
  import { REVIEW_PROMPT, ruleParts } from './pulls.svelte'
  import { saveSettings, settings } from './settings.svelte'

  let { project, act }: { project?: Project; act: (work: () => Promise<unknown>) => Promise<void> } = $props()

  const change = (review_prompt: string) => act(() => saveSettings({ ...$state.snapshot(settings), review_prompt }))

  let side = $state<'from' | 'into'>('from')
  let pattern = $state('')
  let field = $state<HTMLInputElement>()

  onMount(async () => {
    if (!project || ui.settingsAnchor !== 'skip') return
    ui.settingsAnchor = ''
    await tick()
    field?.scrollIntoView({ block: 'center' })
  })
  const skip = (skip_pulls: string[]) => act(() => editProject(project!.path, { skip_pulls }))

  function addRule(e: SubmitEvent) {
    e.preventDefault()
    const rule = `${side} ${pattern.replace(/\s+/g, '')}`
    if (!project || !pattern.trim()) return
    pattern = ''
    if (!project.skip_pulls.includes(rule)) skip([...project.skip_pulls, rule])
  }
</script>

<section>
  <h4>{t('settings.projectReview')}</h4>
  {#if !project}
    <div class="options">
      <div class="option column">
        <span class="label">
          <strong>{t('review.promptTitle')}</strong>
          <small>{t('review.promptIntro')}</small>
        </span>
        <textarea
          class="field prompt"
          rows="5"
          aria-label={t('review.promptTitle')}
          value={settings.review_prompt || REVIEW_PROMPT}
          onchange={(e) => change(e.currentTarget.value.trim() === REVIEW_PROMPT ? '' : e.currentTarget.value.trim())}
        ></textarea>
        {#if settings.review_prompt}
          <span><button class="btn btn-ghost" onclick={() => change('')}>{t('review.promptReset')}</button></span>
        {/if}
      </div>
    </div>
  {:else}
    <div class="options">
      <label class="option">
        <span class="label">
          <strong>{t('review.autoReview')}</strong>
          <small>{settings.pilot ? t('review.autoReviewHint') : t('review.askAgentNeedsPilot')}</small>
        </span>
        <input type="checkbox" class="switch" checked={project.auto_review} onchange={(e) => act(() => editProject(project.path, { auto_review: e.currentTarget.checked }))} />
      </label>
      <label class="option">
        <span class="label">
          <strong>{t('review.projectPrompt')}</strong>
          <small>{t('review.projectPromptHint')}</small>
        </span>
        <input
          type="checkbox"
          class="switch"
          checked={!!project.review_prompt}
          onchange={(e) => act(() => editProject(project.path, { review_prompt: e.currentTarget.checked ? settings.review_prompt || REVIEW_PROMPT : '' }))}
        />
      </label>
      {#if project.review_prompt}
        <div class="option column">
          <textarea
            class="field prompt"
            rows="8"
            aria-label={t('review.projectPromptOf', { name: project.name })}
            value={project.review_prompt}
            onchange={(e) => act(() => editProject(project.path, { review_prompt: e.currentTarget.value }))}
          ></textarea>
        </div>
      {/if}
      <div class="option column">
        <span class="label">
          <strong>{t('review.skipPulls')}</strong>
          <small>{t('review.skipPullsHint')}</small>
        </span>
        {#if project.skip_pulls.length}
          <span class="names">
            {#each project.skip_pulls as rule (rule)}
              {@const parts = ruleParts(rule)}
              <button class="name" title={t('review.stopSkipping', { rule: `${parts.side} ${parts.pattern}` })} aria-label={t('review.stopSkipping', { rule: `${parts.side} ${parts.pattern}` })} onclick={() => skip(project.skip_pulls.filter((r) => r !== rule))}>
                <span class="side">{parts.side}</span><span class="pattern">{parts.pattern}</span><span aria-hidden="true">×</span>
              </button>
            {/each}
          </span>
        {/if}
        <form class="add" onsubmit={addRule}>
          <span class="segments" role="group" aria-label={t('review.skipSide')}>
            <button type="button" aria-pressed={side === 'from'} onclick={() => (side = 'from')}>{t('review.skipSideFrom')}</button>
            <button type="button" aria-pressed={side === 'into'} onclick={() => (side = 'into')}>{t('review.skipSideInto')}</button>
          </span>
          <input class="field pattern" placeholder={side === 'from' ? 'release/*' : 'main'} aria-label={t('review.skipPattern')} title={t('review.skipPattern')} spellcheck="false" bind:value={pattern} bind:this={field} />
          <button class="btn btn-ghost" disabled={!pattern.trim()}>{t('common.add')}</button>
        </form>
      </div>
    </div>
  {/if}
</section>

<style>
  .names {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .name {
    height: 26px;
    padding: 0 10px;
    border-radius: 4px;
    background: var(--surface-3);
    color: var(--text-2);
    font-size: 12.5px;
  }

  .name:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .name span:last-child {
    margin-left: 8px;
  }

  .side {
    margin-right: 6px;
    color: var(--text-faint);
  }

  .pattern {
    font-family: var(--mono);
  }

  .segments {
    display: inline-flex;
    flex: none;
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
</style>

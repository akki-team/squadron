<script lang="ts">
  import ColorPick from './ColorPick.svelte'
  import GroupTile from './GroupTile.svelte'
  import { chain, GROUP_ICONS, initials, readImage } from './grouptabs'
  import { projects, restyleGroup, type Group, type Look } from './projects.svelte'
  import { errorText, t } from './i18n/index.svelte'

  let { id, x, y }: { id: string; x: number; y: number } = $props()

  const group = $derived(projects.groups.find((g) => g.id === id))
  let guessed = $state(false)
  let error = $state('')

  async function look(change: Look) {
    error = ''
    try {
      await restyleGroup(id, change)
    } catch (e) {
      error = errorText(e)
    }
  }

  async function upload(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      const { image, color } = await readImage(file)
      await look({ image, color })
      guessed = true
    } catch {
      error = t('shell.groupImageError')
    }
  }
</script>

{#if group}
  <div class="menu look" role="dialog" aria-label={t('shell.groupLook')} style:left="{x}px" style:top="{y}px">
    <span class="sec">{t('shell.groupColor')}</span>
    <div class="colors">
      <button class="none" aria-label={t('shell.groupNoColor')} title={t('shell.groupNoColor')} aria-pressed={!group.color} onclick={() => ((guessed = false), look({ color: '' }))}>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
      </button>
      <ColorPick value={group.color ?? ''} label={t('shell.groupColor')} onpick={(color) => ((guessed = false), look({ color }))} />
    </div>
    {#if guessed && group.color}<span class="guess"><i style:background={group.color}></i>{t('shell.groupGuessed')}</span>{/if}

    <span class="sec">{t('shell.groupIcon')}</span>
    <div class="icons">
      <button class="ic" aria-pressed={!group.icon && !group.image} title={t('shell.groupInitials')} onclick={() => look({ icon: '', image: '' })}>{initials(group.name)}</button>
      {#each Object.entries(GROUP_ICONS) as [name, paths] (name)}
        <button class="ic" aria-pressed={!group.image && group.icon === name} aria-label={name} onclick={() => look({ icon: name, image: '' })}>
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">{@html paths}</svg>
        </button>
      {/each}
      {#if group.image}
        <button class="ic" aria-pressed="true" title={t('shell.groupYourImage')}><img src={group.image} alt={t('shell.groupYourImage')} /></button>
      {/if}
      <label class="ic upload" title={t('shell.groupUpload')}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
        <input type="file" accept="image/*" aria-label={t('shell.groupUpload')} onchange={upload} />
      </label>
    </div>

    <span class="sec">{t('shell.groupLabel')}</span>
    <div class="segments" role="group" aria-label={t('shell.groupLabel')}>
      <button aria-pressed={!group.label} onclick={() => look({ label: '' })}>{t('shell.groupLabelNone')}</button>
      <button aria-pressed={group.label === 'top'} onclick={() => look({ label: 'top' })}>{chain(projects.groups, id)[0]?.name}</button>
      <button aria-pressed={group.label === 'low'} title={t('shell.groupLabelLowHint')} onclick={() => look({ label: 'low' })}>{t('shell.groupLabelLow')}</button>
    </div>

    <div class="preview">
      <span class="sample" style:--project={group.color || 'var(--text-faint)'}>
        <GroupTile {group} />
        {#if group.label === 'top'}<span class="gname">{chain(projects.groups, id)[0]?.name}</span>{:else if group.label === 'low'}<span class="gname">{group.name}</span>{/if}
        <span class="gcount">2</span>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </span>
      <small>{t('shell.groupPreview')}</small>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
{/if}

<style>
  .look {
    position: fixed;
    z-index: 60;
    width: 372px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .sec {
    margin-top: 4px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .colors {
    display: flex;
    gap: 8px;
  }

  .colors :global(.swatch) {
    --surface-1: var(--menu);
  }

  .none {
    flex: none;
    width: 24px;
    height: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-dim);
  }

  .none[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 1px var(--border-strong),
      0 0 0 2px var(--menu),
      0 0 0 4px var(--text-dim);
  }

  .guess {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-dim);
  }

  .guess i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }

  .icons {
    display: grid;
    grid-template-columns: repeat(9, 32px);
    gap: 4px;
  }

  .ic {
    position: relative;
    width: 32px;
    height: 32px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text-2);
    font: 700 10px var(--mono);
    cursor: pointer;
  }

  .ic:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .ic[aria-pressed='true'] {
    background: var(--surface-5);
    box-shadow: inset 0 0 0 1.5px var(--text-3);
    color: var(--text-strong);
  }

  .ic img {
    width: 22px;
    height: 22px;
    object-fit: contain;
  }

  .upload {
    box-shadow: inset 0 0 0 1px var(--border-strong);
    background: transparent;
  }

  .upload input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .segments {
    align-self: flex-start;
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .segments button {
    height: 24px;
    padding: 0 10px;
    border-radius: 3px;
    color: var(--text-2);
    font-size: 12px;
    white-space: nowrap;
  }

  .segments button[aria-pressed='true'] {
    background: var(--text);
    color: var(--ink);
    font-weight: 700;
  }

  .preview {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 4px;
    padding: 10px;
    border-radius: 6px;
    background: var(--bg-tabs);
  }

  .sample {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    padding: 0 6px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--project) 55%, transparent);
    color: var(--text-muted);
  }

  .sample svg {
    color: var(--text-dim);
  }

  .gname {
    color: var(--text);
  }

  .gcount {
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .preview small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .error {
    margin: 0;
    font-size: 12.5px;
    color: var(--err-text);
  }
</style>

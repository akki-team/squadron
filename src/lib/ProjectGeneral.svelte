<script lang="ts">
  import Icon from './Icon.svelte'
  import { open } from '@tauri-apps/plugin-dialog'
  import type { ComponentProps } from 'svelte'
  import ColorPick from './ColorPick.svelte'
  import { GROUP_ICONS, readImage } from './grouptabs'
  import { t } from './i18n/index.svelte'
  import { editProject, home, move, type Project } from './projects.svelte'

  let { project, act }: { project: Project; act: (work: () => Promise<unknown>) => Promise<void> } = $props()

  const backdrops = $derived([
    { value: 'none', name: 'settings.logoBackgroundNone', fill: 'transparent', ring: 'var(--text-3)' },
    { value: '', name: 'settings.logoBackgroundTint', fill: `color-mix(in srgb, ${project.color} 24%, var(--surface-1))`, ring: project.color },
    { value: 'light', name: 'settings.logoBackgroundLight', fill: 'var(--text)' },
    { value: 'dark', name: 'settings.logoBackgroundDark', fill: 'var(--ink)', ring: 'var(--text-3)', edge: true },
  ] satisfies ComponentProps<typeof ColorPick>['choices'])

  const look = (icon: string, image = '') => act(() => editProject(project.path, { icon, image }))

  function upload(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file)
      act(async () => {
        const { image } = await readImage(file).catch(() => {
          throw new Error(t('shell.groupImageError'))
        })
        await editProject(project.path, { icon: '', image })
      })
  }

  async function relocate() {
    const chosen = await open({ directory: true, defaultPath: project.path })
    if (typeof chosen === 'string') act(() => move(project.path, chosen))
  }
</script>

<section>
  <h4>{t('settings.projectGeneral')}</h4>
  <div class="options">
    <div class="option">
      <label class="label" for="project-name"><strong>{t('common.name')}</strong></label>
      <input id="project-name" class="field" value={project.name} onchange={(e) => act(() => editProject(project.path, { name: e.currentTarget.value }))} />
    </div>
    <div class="option">
      <span class="label"><strong>{t('settings.color')}</strong></span>
      <ColorPick value={project.color} label={t('settings.colorOf', { name: project.name })} onpick={(color) => act(() => editProject(project.path, { color }))} />
    </div>
    <div class="option column">
      <span class="label">
        <strong>{t('shell.groupIcon')}</strong>
        <small>{t('settings.projectIconHint')}</small>
      </span>
      <div class="icons" role="group" aria-label={t('shell.groupIcon')}>
        <button class="ic" aria-pressed={!project.icon && !project.image} title={t('settings.projectSquare')} aria-label={t('settings.projectSquare')} onclick={() => look('')}>
          <span class="square" style:background={project.color}></span>
        </button>
        {#each Object.entries(GROUP_ICONS) as [name, paths] (name)}
          <button class="ic" aria-pressed={!project.image && project.icon === name} aria-label={name} onclick={() => look(name)}>
            <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">{@html paths}</svg>
          </button>
        {/each}
        {#if project.image}
          <button class="ic" aria-pressed="true" title={t('shell.groupYourImage')}><img src={project.image} alt={t('shell.groupYourImage')} /></button>
        {/if}
        <label class="ic upload" title={t('shell.groupUpload')}>
          <Icon name="upload" size={15} />
          <input type="file" accept="image/*" aria-label={t('shell.groupUpload')} onchange={upload} />
        </label>
      </div>
    </div>
    {#if project.icon || project.image}
      <div class="option column">
        <span class="label">
          <strong>{t('settings.logoBackground')}</strong>
          <small>{t('settings.logoBackgroundHint')}</small>
        </span>
        <ColorPick value={project.backdrop} label={t('settings.logoBackground')} choices={backdrops} customLabel="settings.logoBackgroundCustom" onpick={(backdrop) => act(() => editProject(project.path, { backdrop }))} />
      </div>
    {/if}
    <label class="option">
      <span class="label">
        <strong>{t('settings.pinnedTab')}</strong>
        <small>{t('settings.pinHint')}</small>
      </span>
      <input type="checkbox" class="switch" checked={project.pinned} onchange={(e) => act(() => editProject(project.path, { pinned: e.currentTarget.checked }))} />
    </label>
    <div class="option">
      <span class="label">
        <strong>{t('settings.folder')}</strong>
        <small class="path">{home(project.path)}</small>
      </span>
      <button class="btn btn-ghost" onclick={relocate}>{t('settings.changeFolder')}</button>
    </div>
  </div>
</section>

<style>
  .path {
    font-family: var(--mono);
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .icons {
    display: flex;
    flex-wrap: wrap;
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

  .square {
    width: 9px;
    height: 9px;
    border-radius: 2px;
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
</style>

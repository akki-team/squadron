<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { t } from './i18n/index.svelte'
  import { set, type Project } from './projects.svelte'
  import TrustList, { KINDS, type TrustItem } from './TrustList.svelte'

  let { project, act }: { project: Project; act: (work: () => Promise<unknown>) => Promise<void> } = $props()

  let items = $state<TrustItem[]>([])
  let open = $state(false)

  $effect(() => {
    void project.trusted
    invoke<{ items: TrustItem[] }>('project_trust', { path: project.path, dir: null })
      .then((check) => (items = check.items))
      .catch(() => (items = []))
  })

  const counts = $derived(KINDS.map((kind) => ({ kind, count: items.filter((i) => i.kind === kind).length })).filter((c) => c.count))

  const toggle = (trusted: boolean) => act(async () => set(await invoke<Project[]>('set_trust', { path: project.path, trusted })))
</script>

<section>
  <h4>{t('trust.section')}</h4>
  <div class="options">
    <label class="option">
      <span class="label">
        <strong>{t('trust.apply')}</strong>
        <small>{project.trusted ? t('trust.applyOn') : t('trust.applyOff')}</small>
        <small>{t('trust.effect')}</small>
      </span>
      <input type="checkbox" class="switch" checked={project.trusted} onchange={(e) => toggle(e.currentTarget.checked)} />
    </label>
    <div class="option">
      <span class="label">
        <strong>{t('trust.holds')}</strong>
        <small>{items.length ? t('trust.holdsHint') : t('trust.nothing')}</small>
        {#if counts.length}
          <span class="counts">
            {#each counts as c (c.kind)}<span class="count"><b>{c.count}</b>{t(`trust.${c.kind}`)}</span>{/each}
          </span>
        {/if}
      </span>
      {#if items.length}<button class="btn btn-ghost" aria-expanded={open} onclick={() => (open = !open)}>{open ? t('trust.hide') : t('trust.review')}</button>{/if}
    </div>
    {#if open && items.length}
      <div class="option column"><TrustList {items} project={project.path} dir={project.path} /></div>
    {/if}
  </div>
</section>

<style>
  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }

  .count {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: var(--surface-3);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 12px;
    color: var(--text-2);
  }

  .count b {
    font: 600 11.5px var(--mono);
    color: var(--text-strong);
  }
</style>

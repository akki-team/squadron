<script lang="ts">
  import { ui } from './actions.svelte'
  import { dictation, setDictation } from './dictation.svelte'
  import { t } from './i18n/index.svelte'
  import { hint, settings } from './settings.svelte'

  let { onclick }: { onclick: () => void } = $props()

  let open = $state(false)
  const host = $derived(settings.dictation.server_url.replace(/^https?:\/\//, '').replace(/\/v1$/, ''))

  function choose(engine: 'local' | 'server') {
    open = false
    if (engine === 'server' && !settings.dictation.server_url) ui.settings = 'dictation'
    else setDictation({ engine })
  }
</script>

<svelte:window onclick={(e) => open && !(e.target as HTMLElement).closest('[data-dictation-menu]') && (open = false)} />

<div class="anchor" data-dictation-menu>
  <button
    type="button"
    class="btn-icon mic"
    class:rec={dictation.phase === 'rec'}
    class:busy={dictation.phase === 'busy'}
    aria-label={dictation.phase === 'rec' ? t('dictation.stopAndInsert') : t('dictation.dictate', { shortcut: hint('dictate') })}
    title={dictation.phase === 'rec' ? t('dictation.stopAndInsert') : t('dictation.dictate', { shortcut: hint('dictate') })}
    onmousedown={(e) => e.preventDefault()}
    {onclick}
    oncontextmenu={(e) => (e.preventDefault(), (open = !open))}
  >
    {#if dictation.phase === 'busy'}
      <span class="wheel"></span>
    {:else}
      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
    {/if}
  </button>
  {#if open}
    <div class="menu" role="menu" aria-label={t('dictation.engineMenu')}>
      <button type="button" role="menuitemradio" aria-checked={settings.dictation.engine === 'local'} onclick={() => choose('local')}>
        {t('dictation.thisComputer')}<span class="k">Parakeet</span>
      </button>
      <button type="button" role="menuitemradio" aria-checked={settings.dictation.engine === 'server'} onclick={() => choose('server')}>
        {t('dictation.server')}{#if host}<span class="k">{host}</span>{/if}
      </button>
      <hr />
      <button type="button" role="menuitem" onclick={() => ((open = false), (ui.settings = 'dictation'))}>{t('dictation.settings')}</button>
    </div>
  {/if}
</div>

<style>
  .anchor {
    position: relative;
  }

  .mic svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mic.rec {
    background: color-mix(in srgb, var(--recording) 16%, var(--surface-4));
    color: var(--recording);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--recording) 60%, transparent);
  }

  .mic.busy {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .wheel {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid var(--surface-4);
    border-top-color: var(--text);
    animation: spin 0.9s linear infinite;
  }

  .menu {
    position: absolute;
    right: 0;
    bottom: 48px;
    z-index: 5;
    width: 280px;
    padding: 4px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .menu button {
    width: 100%;
    height: 30px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 10px;
    border-radius: 4px;
    color: var(--text-2);
    font-size: 13px;
  }

  .menu button:hover {
    background: var(--menu-hover);
  }

  .menu button[aria-checked='true'] {
    color: var(--accent-soft);
    font-weight: 600;
  }

  .k {
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .menu hr {
    margin: 4px 0;
    border: none;
    border-top: 1px solid var(--border-strong);
  }
</style>

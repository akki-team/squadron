<script lang="ts">
  import { ask } from './asking.svelte'
  import { errorText, locale, t } from './i18n/index.svelte'
  import { text, themesOf } from './extensions'
  import { extensions } from './extensions.svelte'
  import { patchSettings, settings } from './settings.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import Icon from './Icon.svelte'
  import ThemeEditor from './ThemeEditor.svelte'
  import { SIZES, setZoom, zoom } from './zoom.svelte'
  import { deleteTheme, editor } from './themeDraft.svelte'
  import { baseVars, CORAL, CUIVRE, detached, mainOf, OWN_THEME, ownTheme, type OwnTheme, type Vars } from './themes'
  import { label, MOD } from './shortcuts'

  const PREVIEW = ['bg-main', 'bg-sidebar', 'surface-1', 'text', 'accent']

  const themes = $derived(themesOf(extensions.list))
  const chosen = $derived(settings.theme === 'coral' || ownTheme(settings.themes, settings.theme) || themes.some((m) => m.id === settings.theme) ? settings.theme : '')
  const bases = $derived([
    { id: '', name: 'Cuivre', vars: CUIVRE, extension: null },
    { id: 'coral', name: t('settings.themeCoral'), vars: baseVars(CORAL), extension: null },
    ...themes.map((m) => ({ id: m.id, name: text(m.manifest.name, locale()), vars: baseVars(m.manifest.contributes?.theme), extension: m })),
  ])
  const cards = $derived([
    ...bases.map((base) => ({ ...base, own: null })),
    ...settings.themes.map((own) => ({ id: OWN_THEME + own.id, name: own.name, vars: baseVars(own.vars), extension: null, own })),
  ])
  const preview = (vars: Vars) => PREVIEW.map((name) => `--${name}: ${vars[name]}`).join('; ')

  let error = $state('')
  const percent = $derived(new Intl.NumberFormat(locale(), { style: 'percent' }))

  async function act(work: () => Promise<unknown>) {
    error = ''
    try {
      await work()
    } catch (e) {
      error = errorText(e)
    }
  }

  function create() {
    editor.draft = { id: crypto.randomUUID(), name: t('theme.newName'), base: '', keys: mainOf(CUIVRE), over: {} }
  }

  function edit(own: OwnTheme) {
    const theme = $state.snapshot(own)
    const { vars: _, ...draft } = bases.some((base) => base.id === theme.base) ? theme : detached(theme)
    editor.draft = draft
  }

  async function remove(own: OwnTheme) {
    const sure = await ask(t('theme.deleteAsk', { name: own.name }), { title: t('theme.deleteTitle'), kind: 'warning', okLabel: t('common.delete'), danger: true })
    if (sure) await act(() => deleteTheme(own.id))
  }
</script>

{#if editor.draft}
<ThemeEditor bind:draft={editor.draft} {bases} />
{:else}
<p class="help">{t('theme.hint')}</p>
<div class="cards">
  {#each cards as card (card.id)}
    <div class="card" class:chosen={card.id === chosen}>
      <button class="pick" aria-pressed={card.id === chosen} onclick={() => act(() => patchSettings({ theme: card.id }))}>
        <span class="mini" style={preview(card.vars)} aria-hidden="true">
          <span class="side"><i></i><i></i><i></i></span>
          <span class="main">
            <span class="row"><span class="dot"></span><i class="title"></i></span>
            <i class="block"></i>
            <i class="faint"></i>
          </span>
        </span>
        <span class="line"><span class="name">{card.name}</span>{#if card.id === chosen}<span class="in-use">{t('settings.themeInUse')}</span>{/if}</span>
        <span class="from">
          {#if card.extension}
            <ExtensionLogo id={card.extension.id} name={card.name} logo={card.extension.logo} size={16} />{t('settings.themeExtension')}
          {:else if card.own}
            {t('theme.yours')}
          {:else if card.id}
            {t('settings.themeNative')}
          {:else}
            {t('settings.themeDefault')}
          {/if}
        </span>
      </button>
      {#if card.own}
        {@const own = card.own}
        <div class="actions">
          <button onclick={() => edit(own)}><Icon name="rename" size={12} />{t('common.edit')}</button>
          <button title={t('theme.deleteTheme', { name: own.name })} aria-label={t('theme.deleteTheme', { name: own.name })} onclick={() => remove(own)}><Icon name="trash" size={12} /></button>
        </div>
      {/if}
    </div>
  {/each}
  <button class="new" onclick={create}><Icon name="plus" />{t('theme.newTheme')}</button>
</div>

{#if error}<p class="bad" role="alert">{error}</p>{/if}

<h3>{t('settings.themeSize')}</h3>
<div class="options">
  <div class="option">
    <span class="label"><strong>{t('settings.interfaceSize')}</strong><small>{t('settings.interfaceSizeHint', { mod: label(MOD) })}</small></span>
    <div class="segments" role="group" aria-label={t('settings.interfaceSize')}>
      {#each SIZES as size (size)}
        <button aria-pressed={Math.abs(zoom() - size) < 0.001} onclick={() => setZoom(size)}>{percent.format(size)}</button>
      {/each}
    </div>
  </div>
</div>
{/if}

<style>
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

  .option .label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .option strong {
    font-size: 13px;
    font-weight: 600;
  }

  .option small {
    color: var(--text-dim);
    font-size: 12px;
  }

  .segments {
    flex: none;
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

  .help {
    margin: 0;
    color: var(--text-dim);
    font-size: 12.5px;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }

  .card {
    position: relative;
    display: flex;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .card:hover {
    background: var(--surface-2);
  }

  .card.chosen {
    background: var(--surface-3);
    box-shadow: inset 0 0 0 2px var(--text);
  }

  .pick {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: 6px;
    text-align: left;
    color: var(--text);
  }

  .actions {
    position: absolute;
    right: 8px;
    bottom: 6px;
    display: flex;
    gap: 4px;
  }

  .actions button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px;
    border-radius: 4px;
    background: var(--surface-4);
    color: var(--text-2);
    font-size: 12.5px;
  }

  .actions button:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .new {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 146px;
    border: 1px dashed var(--border-dashed);
    border-radius: 6px;
    color: var(--text-2);
    font-weight: 500;
  }

  .new:hover {
    background: var(--surface-2);
    color: var(--text-strong);
  }

  .mini {
    height: 84px;
    display: grid;
    grid-template-columns: 38px 1fr;
    overflow: hidden;
    border-radius: 4px;
    background: var(--bg-main);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .mini i {
    display: block;
    height: 6px;
    border-radius: 2px;
    background: var(--text);
  }

  .side {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px 6px;
    background: var(--bg-sidebar);
  }

  .side i {
    height: 5px;
    opacity: 0.35;
  }

  .main {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }

  .mini .title {
    width: 60%;
    opacity: 0.7;
  }

  .mini .block {
    height: 24px;
    border-radius: 3px;
    background: var(--surface-1);
  }

  .mini .faint {
    width: 40%;
    opacity: 0.3;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }

  .in-use {
    flex: none;
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 7px;
    border-radius: 999px;
    background: var(--text);
    color: var(--ink);
    font-size: 11px;
    font-weight: 700;
  }

  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-dim);
    font-size: 12px;
  }

  .bad {
    margin: 0;
    color: var(--err-text);
  }
</style>

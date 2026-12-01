<script lang="ts">
  import { ui } from './actions.svelte'
  import ExtensionPanel from './ExtensionPanel.svelte'
  import { text } from './extensions'
  import { extensionItem, pagePanel } from './extensions.svelte'
  import { locale, t } from './i18n/index.svelte'
  import { projects } from './projects.svelte'
  import Icon from './Icon.svelte'
  import { popOut } from './extensionWindows.svelte'
  import PageIcon from './PageIcon.svelte'

  let { key }: { key: string } = $props()

  const item = $derived(extensionItem('header.pages', key))
  const panel = $derived(pagePanel(key))
</script>

<main>
  {#if item && panel}
    <div class="top">
      <div>
        <h1><PageIcon {item} size={22} />{text(item.label, locale())}</h1>
        {#if item.hint}<span class="sub">{text(item.hint, locale())}</span>{/if}
      </div>
      <div class="acts">
        <button class="btn btn-ghost" title={t('shell.pageWindowHint')} onclick={() => popOut(panel)}><Icon name="external" />{t('shell.pageWindow')}</button>
        <button class="btn btn-ghost" onclick={() => (ui.settings = `ext:${item.extension}`)}><Icon name="gear" />{t('settings.title')}</button>
        <button class="close" aria-label={t('common.close')} title={t('common.close')} onclick={() => ((projects.usage = false), (projects.page = null))}>×</button>
      </div>
    </div>
    <ExtensionPanel {panel} bare />
  {/if}
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--bg-main);
  }

  .top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    padding: 24px 32px 16px;
  }

  h1 {
    margin: 0 0 4px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 22px;
    font-weight: 700;
  }

  .sub {
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .acts {
    display: flex;
    gap: 8px;
  }

  .btn-ghost {
    height: 32px;
    gap: 6px;
  }

  .close {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text-2);
  }

  .close:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }
</style>

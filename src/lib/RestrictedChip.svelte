<script lang="ts">
  import { ui } from './actions.svelte'
  import Icon from './Icon.svelte'
  import { t } from './i18n/index.svelte'

  let { path }: { path: string } = $props()
</script>

<button type="button" class="chip" title={t('trust.restrictedTip')} onclick={() => ((ui.settingsProject = path), (ui.settings = 'projects'))}>
  <Icon name="restricted" size={12} />{t('trust.restricted')}
</button>

<style>
  .chip {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: var(--surface-3);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 12px;
    font-weight: 500;
    color: var(--text-2);
  }

  .chip:hover {
    background: var(--surface-4);
    color: var(--text);
  }
</style>

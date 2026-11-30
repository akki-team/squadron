<script lang="ts">
  import { brand } from './extension-pages.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import { LOGO, type Item } from './extensions'
  import Icon from './Icon.svelte'

  let { item, size = 16 }: { item: Item; size?: number } = $props()
</script>

{#if item.icon && item.icon !== LOGO}<Icon name={item.icon} {size} />{:else}<ExtensionLogo {...brand(item.extension)} {size} />{/if}

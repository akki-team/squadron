<script lang="ts">
  import ExtensionOverlay from './ExtensionOverlay.svelte'
  import { currentBackground } from './extensions.svelte'
  import { viewShown } from './shownView'

  let { place }: { place: string } = $props()

  const inView = viewShown()
  const background = $derived(currentBackground(place))
</script>

{#if background && 'color' in background}
  <div style:background={background.color}></div>
{:else if background && inView()}
  <ExtensionOverlay overlay={background} panel />
{/if}

<style>
  div {
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    pointer-events: none;
  }
</style>

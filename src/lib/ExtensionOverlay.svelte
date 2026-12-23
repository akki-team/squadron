<script lang="ts">
  import { frames } from './frames'
  import { locale } from './i18n/index.svelte'
  import { PAGE_THEME, type Overlay } from './extensions'
  import { currentTheme, extensions } from './extensions.svelte'
  import { on } from 'svelte/events'

  let { overlay, panel = false }: { overlay: Overlay; panel?: boolean } = $props()

  // WebKit sends the wheel to this full-window iframe despite pointer-events: none, unless the page listens for wheel.
  $effect(() => on(window, 'wheel', () => {}, { passive: true }))

  let frame = $state<HTMLIFrameElement>()
  let loaded = $state(false)

  const base = frames.extensions

  function theme() {
    const style = getComputedStyle(document.documentElement)
    frame?.contentWindow?.postMessage({ squadron: 'theme', vars: Object.fromEntries(PAGE_THEME.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])), lang: locale() }, '*')
  }

  const options = () => frame?.contentWindow?.postMessage({ squadron: 'options', values: $state.snapshot(extensions.options[overlay.extension] ?? {}) }, '*')

  $effect(() => {
    currentTheme()
    theme()
  })

  $effect(() => {
    void extensions.options[overlay.extension]
    options()
  })
</script>

{#key `${overlay.extension}/${overlay.page}`}
  <iframe
    bind:this={frame}
    title=""
    aria-hidden="true"
    tabindex="-1"
    src="{base}/{overlay.extension}/{overlay.page}"
    sandbox="allow-scripts"
    referrerpolicy="no-referrer"
    class:loaded
    class:header={overlay.area === 'header'}
    class:behind={overlay.layer === 'behind'}
    class:backdrop={overlay.layer === 'backdrop'}
    class:panel
    onload={() => (theme(), options(), (loaded = true))}
  ></iframe>
{/key}

<style>
  iframe {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    background: transparent;
    /* an iframe whose color-scheme differs from its page's is painted opaque */
    color-scheme: normal;
    pointer-events: none;
    z-index: 45;
    visibility: hidden;
  }

  iframe.header {
    height: 54px;
  }

  iframe.loaded {
    visibility: visible;
  }

  iframe.behind {
    z-index: 34;
  }

  iframe.backdrop {
    z-index: -1;
  }

  iframe.panel {
    position: absolute;
    z-index: -1;
    border-radius: inherit;
  }

  :global(:root:has(iframe.behind) .app > header),
  :global(:root:has(iframe.backdrop) body),
  :global(:root:has(iframe.backdrop) .app),
  :global(:root:has(iframe.backdrop) .app > header) {
    background: transparent;
  }
</style>

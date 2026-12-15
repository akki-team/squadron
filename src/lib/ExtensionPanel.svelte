<script lang="ts">
  import { frames } from './frames'
  import { untrack } from 'svelte'
  import { locale, t } from './i18n/index.svelte'
  import { PAGE_THEME, text, type Panel } from './extensions'
  import { currentTheme, extensions, onPanelPost, panelClosed, openLink, panelHovered, panelMessage, setOption } from './extensions.svelte'
  import SidePanel from './SidePanel.svelte'
  import type { Agent } from './stream'
  import { mounting } from './slowness'
  import { framePaste } from './paste'

  $effect(mounting('ExtensionPanel'))

  let { panel, agent, project = '', bare = false, onclose, onready }: { panel: Panel; agent?: Agent; project?: string; bare?: boolean; onclose?: () => void; onready?: () => void } = $props()

  let frame = $state<HTMLIFrameElement>()
  let loaded = $state(false)
  const key = $derived(panel.key)

  const owner = $derived(extensions.list.find((m) => m.id === panel.extension)?.manifest?.name)

  const base = frames.extensions

  function theme() {
    const style = getComputedStyle(document.documentElement)
    frame?.contentWindow?.postMessage({ squadron: 'theme', vars: Object.fromEntries(PAGE_THEME.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])), lang: locale() }, '*')
  }

  $effect(() => {
    void key
    loaded = false
  })

  $effect(() => {
    currentTheme()
    theme()
  })

  const options = () => frame?.contentWindow?.postMessage({ squadron: 'options', values: $state.snapshot(extensions.options[panel.extension] ?? {}) }, '*')

  $effect(() => {
    void extensions.options[panel.extension]
    options()
  })

  $effect(() => {
    void key
    const shown = untrack(() => panel)
    return () => {
      panelHovered[shown.extension] = false
      panelClosed(shown)
    }
  })

  $effect(() => {
    if (!frame) return
    const [element, extension] = [frame, panel.extension]
    const hover = (on: boolean) => () => (panelHovered[extension] = on)
    const [enter, leave] = [hover(true), hover(false)]
    element.addEventListener('mouseenter', enter)
    element.addEventListener('mouseleave', leave)
    return () => {
      element.removeEventListener('mouseenter', enter)
      element.removeEventListener('mouseleave', leave)
    }
  })

  $effect(() => onPanelPost(panel.extension, panel.id, (message) => frame?.contentWindow?.postMessage({ squadron: 'extension', message }, '*')))

  function message(e: MessageEvent) {
    if (!frame || e.source !== frame.contentWindow) return
    if (e.data?.squadron === 'extension') panelMessage(panel, agent ?? project, e.data.message)
    if (e.data?.squadron === 'open' && document.activeElement === frame) openLink(e.data.url)
    if (e.data?.squadron === 'clipboard') framePaste(frame, e.data.id)
    if (e.data?.squadron === 'option') setOption(panel.extension, String(e.data.id), e.data.value ?? null).catch((err) => console.warn(err))
  }
</script>

<svelte:window onmessage={message} />

{#snippet page()}
  {#key key}
    <iframe bind:this={frame} title={text(panel.title, locale())} src="{base}/{panel.extension}/{panel.page}" sandbox="allow-scripts" referrerpolicy="no-referrer" class:loaded onload={() => (theme(), options(), (loaded = true), onready?.())}></iframe>
  {/key}
{/snippet}

{#if bare}
  {@render page()}
{:else}
  <SidePanel kind={panel.key} title={text(panel.title, locale())} onclose={() => onclose?.()}>
    {#snippet sub()}{t('extensions.panelOf', { name: owner ? text(owner, locale()) : panel.extension })}{/snippet}
    {@render page()}
  </SidePanel>
{/if}

<style>
  iframe {
    flex: 1;
    width: 100%;
    border: 0;
    background: var(--bg-main);
    visibility: hidden;
  }

  iframe.loaded {
    visibility: visible;
  }
</style>

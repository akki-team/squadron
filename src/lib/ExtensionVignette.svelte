<script lang="ts">
  import { PAGE_THEME } from './extensions'
  import { currentTheme } from './extensions.svelte'

  let { html, width }: { html: string; width: number } = $props()

  const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"

  const doc = $derived.by(() => {
    currentTheme()
    const style = getComputedStyle(document.documentElement)
    const vars = PAGE_THEME.map((name) => `--${name}:${style.getPropertyValue(`--${name}`).trim()}`).join(';')
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>:root{${vars}}html,body{margin:0;height:100%;overflow:hidden;background:transparent;color:var(--text);font:600 11px/18px var(--sans)}</style>${html}`
  })
</script>

<iframe title="" aria-hidden="true" tabindex="-1" sandbox="" srcdoc={doc} style:width="{width}px"></iframe>

<style>
  iframe {
    flex: none;
    height: 18px;
    border: 0;
    background: transparent;
    /* an iframe whose color-scheme differs from its page's is painted opaque */
    color-scheme: normal;
    pointer-events: none;
  }
</style>

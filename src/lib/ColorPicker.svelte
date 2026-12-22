<script lang="ts">
  import { untrack } from 'svelte'
  import { fromHsv, isHex, toHsv } from './color'
  import { COLORS } from './ColorPick.svelte'
  import { t } from './i18n/index.svelte'

  type Choice = { name: string; color: string; onpick: () => void }

  let { value, onpick, choices = [] }: { value: string; onpick: (color: string) => void; choices?: Choice[] } = $props()

  let hsv = $state(untrack(() => toHsv(value)))
  let typed = $state<string | null>(null)

  $effect.pre(() => {
    if (value === untrack(() => fromHsv(hsv))) return
    hsv = toHsv(value)
    typed = null
  })

  const wrong = $derived(typed !== null && !isHex(typed))
  const pure = $derived(`hsl(${hsv[0]} 100% 50%)`)
  const unit = (n: number) => Math.max(0, Math.min(1, n))
  const HUE = 359.9

  function set(h: number, s: number, v: number) {
    typed = null
    hsv = [Math.max(0, Math.min(HUE, h)), unit(s), unit(v)]
    onpick(fromHsv(hsv))
  }

  function type(text: string) {
    typed = text
    if (!isHex(text)) return
    hsv = toHsv(text)
    onpick(text.toLowerCase())
  }

  const drag = (move: (x: number, y: number) => void) => (node: HTMLElement) => {
    const go = (e: PointerEvent) => {
      const box = node.getBoundingClientRect()
      move(unit((e.clientX - box.left) / box.width), unit((e.clientY - box.top) / box.height))
    }
    const down = (e: PointerEvent) => (node.setPointerCapture(e.pointerId), go(e))
    const follow = (e: PointerEvent) => node.hasPointerCapture(e.pointerId) && go(e)
    node.addEventListener('pointerdown', down)
    node.addEventListener('pointermove', follow)
    return () => (node.removeEventListener('pointerdown', down), node.removeEventListener('pointermove', follow))
  }

  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

  const arrows = (move: (x: number, y: number) => void) => (e: KeyboardEvent) => {
    const step = ARROWS[e.key]
    if (!step) return
    e.preventDefault()
    move(...step)
  }
</script>

<div class="picker">
  <div
    class="area"
    style:--hue={pure}
    role="slider"
    tabindex="0"
    aria-label={t('theme.saturation')}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(hsv[1] * 100)}
    aria-valuetext={value}
    onkeydown={arrows((x, y) => set(hsv[0], hsv[1] + x * 0.02, hsv[2] + y * 0.02))}
    {@attach drag((x, y) => set(hsv[0], x, 1 - y))}
  >
    <i style:left="{hsv[1] * 100}%" style:top="{(1 - hsv[2]) * 100}%" style:background={value}></i>
  </div>
  <div
    class="hue"
    role="slider"
    tabindex="0"
    aria-label={t('theme.hue')}
    aria-valuemin="0"
    aria-valuemax="360"
    aria-valuenow={Math.round(hsv[0])}
    onkeydown={arrows((x, y) => set(hsv[0] + (x + y) * 3, hsv[1], hsv[2]))}
    {@attach drag((x) => set(x * 360, hsv[1], hsv[2]))}
  >
    <i style:left="{hsv[0] / 3.6}%" style:background={pure}></i>
  </div>
  <div class="suggested" role="group" aria-label={t('theme.suggested')}>
    {#each COLORS as color (color.value)}
      <button type="button" style:--swatch={color.value} aria-label={t(color.name)} title={t(color.name)} aria-pressed={color.value.toLowerCase() === value} onclick={() => type(color.value.toLowerCase())}></button>
    {/each}
  </div>
  <input
    class="field"
    value={typed ?? value}
    aria-label={t('theme.hexCode')}
    aria-invalid={wrong}
    maxlength="7"
    spellcheck="false"
    oninput={(e) => type(e.currentTarget.value.trim())}
    onblur={() => (typed = null)}
  />
  {#if choices.length}
    <div class="choices">
      {#each choices as choice (choice.name)}
        <button type="button" aria-pressed={choice.color === value} onclick={() => ((typed = null), choice.onpick())}><i style:background={choice.color}></i>{choice.name}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .area {
    position: relative;
    height: 120px;
    border-radius: 4px;
    background: linear-gradient(to top, black, transparent), linear-gradient(to right, white, transparent), var(--hue);
    cursor: crosshair;
    touch-action: none;
  }

  .hue {
    position: relative;
    height: 12px;
    border-radius: 6px;
    background: linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red);
    cursor: pointer;
    touch-action: none;
  }

  .area i,
  .hue i {
    position: absolute;
    top: 50%;
    width: 14px;
    height: 14px;
    margin: -7px 0 0 -7px;
    border: 2px solid white;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
    pointer-events: none;
  }

  .suggested {
    display: flex;
    justify-content: space-between;
  }

  .suggested button {
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: var(--swatch);
  }

  .suggested button[aria-pressed='true'] {
    box-shadow:
      0 0 0 2px var(--surface-2),
      0 0 0 4px var(--swatch);
  }

  .field {
    height: 32px;
    padding: 0 10px;
    background: var(--bg-main);
    font: 12.5px var(--mono);
    user-select: text;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .choices button {
    flex: 1 0 auto;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 8px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-2);
    font-size: 12px;
    white-space: nowrap;
  }

  .choices button:hover {
    background: var(--surface-3);
    color: var(--text-strong);
  }

  .choices button[aria-pressed='true'] {
    box-shadow: inset 0 0 0 2px var(--text);
    color: var(--text-strong);
  }

  .choices i {
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 3px;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
  }
</style>

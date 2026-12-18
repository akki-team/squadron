<script lang="ts" module>
  import { SvelteMap } from 'svelte/reactivity'

  const backgrounds = new SvelteMap<string, boolean>()
</script>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import { GROUP_ICONS, hasBackground, initials } from './grouptabs'
  import type { Group } from './projects.svelte'

  let { group, size = 20, children }: { group: Pick<Group, 'name' | 'color' | 'icon' | 'image'> & { backdrop?: string }; size?: number; children?: Snippet } = $props()

  const solid = $derived(group.backdrop?.startsWith('#') ? group.backdrop : null)
  const fill = $derived(!!group.image && backgrounds.get(group.image) === true)

  $effect(() => {
    const src = group.image
    if (src && !backgrounds.has(src)) hasBackground(src).then((v) => backgrounds.set(src, v))
  })
</script>

<span class="tile" class:plain={!group.color} class:pic={!!group.image} class:fill data-bg={solid ? 'solid' : group.backdrop || null} style:--g={group.color || null} style:--solid={solid} style:--size="{size}px" aria-hidden="true">
  {#if group.image}
    <img src={group.image} alt="" />
  {:else if group.icon && GROUP_ICONS[group.icon]}
    <svg width={Math.round(size * 0.6)} height={Math.round(size * 0.6)} viewBox="0 0 24 24">{@html GROUP_ICONS[group.icon]}</svg>
  {:else}
    {initials(group.name)}
  {/if}
  {@render children?.()}
</span>

<style>
  .tile {
    position: relative;
    flex: none;
    width: var(--size);
    height: var(--size);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: color-mix(in srgb, var(--g) 24%, transparent);
    color: color-mix(in srgb, var(--g) 75%, var(--text-strong));
    font: 700 calc(var(--size) * 0.46) var(--mono);
    letter-spacing: -0.02em;
  }

  .tile.plain {
    background: var(--surface-3);
    color: var(--text-2);
  }

  .tile.pic.plain,
  .tile[data-bg='none'] {
    background: transparent;
  }

  .tile[data-bg='light'],
  .tile[data-bg='solid'] {
    background: var(--solid, var(--text));
    color: var(--ink);
  }

  .tile[data-bg='dark'] {
    background: var(--ink);
  }

  .tile.fill {
    background: transparent;
  }

  img {
    width: 100%;
    height: 100%;
    padding: 2px;
    border-radius: inherit;
    object-fit: contain;
  }

  .fill img {
    padding: 0;
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>

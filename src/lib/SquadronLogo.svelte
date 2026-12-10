<script lang="ts">
  let {
    size,
    busy = false,
    intro = false,
    progress,
  }: { size: number; busy?: boolean; intro?: boolean; progress?: number } = $props()

  const PATHS = [
    'M50 32.97L50 38.5L73 61.5L73 64.75L50 87.75L27 64.75L27 61.5L32.14 56.36',
    'M50 67.03L50 61.5L27 38.5L27 35.25L50 12.25L73 35.25L73 38.5L67.86 43.64',
  ]

  let looping = $state(false)
  $effect(() => {
    if (busy) looping = true
  })
</script>

<svg
  class="logo"
  class:intro
  class:looping
  class:filling={progress !== undefined}
  viewBox="21.5 4.47 57 91.06"
  height={size}
  width={(size * 57) / 91.06}
  aria-hidden="true"
>
  {#if progress !== undefined}
    {#each PATHS as d (d)}<path class="track" {d} />{/each}
  {/if}
  {#each PATHS as d, i (d)}
    <path
      class="ink"
      {d}
      pathLength="1"
      style:stroke-dashoffset={progress === undefined ? null : 1 - progress}
      onanimationiteration={i === 0 ? () => !busy && (looping = false) : undefined}
    />
  {/each}
</svg>

<style>
  .logo {
    display: block;
    flex: none;
    overflow: visible;
  }

  path {
    fill: none;
    stroke: var(--logo, var(--accent));
    stroke-width: 11;
    stroke-linejoin: miter;
  }

  .track {
    stroke: var(--surface-3);
  }

  .filling .ink {
    stroke-dasharray: 1 1;
    transition: stroke-dashoffset 0.12s linear;
  }

  .intro .ink {
    stroke-dasharray: 1 1;
    animation: draw 1.1s cubic-bezier(0.6, 0, 0.3, 1) both;
  }

  .looping .ink {
    stroke-dasharray: 1 1;
    animation: redraw 1.8s cubic-bezier(0.6, 0, 0.3, 1) infinite;
  }

  @keyframes draw {
    from {
      stroke-dashoffset: 1;
    }
    to {
      stroke-dashoffset: 0;
    }
  }

  @keyframes redraw {
    0%,
    8% {
      stroke-dashoffset: 0;
    }
    42% {
      stroke-dashoffset: -1;
    }
    42.01% {
      stroke-dashoffset: 1;
    }
    80%,
    100% {
      stroke-dashoffset: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .intro .ink,
    .looping .ink {
      animation: none;
    }
  }
</style>

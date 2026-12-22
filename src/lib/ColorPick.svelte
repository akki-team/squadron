<script lang="ts" module>
  import { t, type Key } from './i18n/index.svelte'

  type Choice = { value: string; name: Key; fill?: string; ring?: string; edge?: boolean }

  export const COLORS: Choice[] = (
    [
      ['#F472B6', 'settings.colorPink'],
      ['#A78BFA', 'settings.colorPurple'],
      ['#2DD4BF', 'settings.colorTeal'],
      ['#60A5FA', 'settings.colorBlue'],
      ['#FACC15', 'settings.colorYellow'],
      ['#4ADE80', 'settings.colorGreen'],
      ['#A3E635', 'settings.colorLime'],
      ['#F87171', 'settings.colorRed'],
      ['#A8A29E', 'settings.colorGrey'],
    ] as const
  ).map(([value, name]) => ({ value, name }))
</script>

<script lang="ts">
  let { value, label, onpick, choices = COLORS, customLabel = 'settings.customColor' }: { value: string; label: string; onpick: (color: string) => void; choices?: Choice[]; customLabel?: Key } = $props()

  const custom = $derived(!!value && !choices.some((c) => c.value.toLowerCase() === value.toLowerCase()))
</script>

<span class="colors" role="group" aria-label={label}>
  {#each choices as choice (choice.value)}
    <button
      type="button"
      class="swatch"
      class:none={choice.value === 'none'}
      class:edge={choice.edge}
      style:background={choice.fill ?? choice.value}
      style:--ring={choice.ring ?? choice.fill ?? choice.value}
      title={choices === COLORS ? null : t(choice.name)}
      aria-label={t(choice.name)}
      aria-pressed={value.toLowerCase() === choice.value.toLowerCase()}
      onclick={() => onpick(choice.value)}
    ></button>
  {/each}
  <label class="swatch custom" class:on={custom} style:--custom={custom ? value : null} style:--ring={custom ? value : null} title={t(customLabel)}>
    <input type="color" value={value.startsWith('#') ? value : '#A78BFA'} aria-label={t(customLabel)} onchange={(e) => onpick(e.currentTarget.value.toUpperCase())} />
  </label>
</span>

<style>
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .swatch {
    width: 24px;
    height: 24px;
    border-radius: 5px;
  }

  .custom {
    position: relative;
    overflow: hidden;
    background: var(--custom, conic-gradient(#f472b6, #facc15, #4ade80, #60a5fa, #a78bfa, #f472b6));
    cursor: pointer;
  }

  .custom input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }

  .custom.on,
  .swatch[aria-pressed='true'] {
    box-shadow:
      0 0 0 2px var(--surface-1),
      0 0 0 4px var(--ring);
  }

  .none {
    position: relative;
    overflow: hidden;
    box-shadow: inset 0 0 0 1px var(--border-dashed);
  }

  .none::after {
    content: '';
    position: absolute;
    left: 50%;
    top: -4px;
    bottom: -4px;
    width: 1.5px;
    background: var(--text-faint);
    transform: rotate(45deg);
  }

  .edge {
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .none[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 1px var(--border-dashed),
      0 0 0 2px var(--surface-1),
      0 0 0 4px var(--ring);
  }

  .edge[aria-pressed='true'] {
    box-shadow:
      inset 0 0 0 1px var(--border-strong),
      0 0 0 2px var(--surface-1),
      0 0 0 4px var(--ring);
  }
</style>

<script lang="ts">
  import { accountOf, severalAccounts } from './accounts.svelte'
  import Avatar from './Avatar.svelte'
  import Icon from './Icon.svelte'
  import { advisorIdle, advising, effortLabel, modeLabel, modelLabel } from './format'
  import { t } from './i18n/index.svelte'
  import type { Options } from './stream'

  let {
    options,
    levels,
    mode,
    modeTitle,
    expanded = false,
    onclick,
  }: { options: Options; levels?: string[]; mode?: Options['mode']; modeTitle?: string; expanded?: boolean; onclick: () => void } = $props()

  const EFFORTS: Options['effort'][] = ['low', 'medium', 'high', 'xhigh', 'max']
  const shown = $derived(mode ?? options.mode)
  const effortRank = $derived(levels?.length === 0 ? -1 : EFFORTS.indexOf(options.effort))
</script>

<button type="button" class="settings" aria-haspopup="dialog" aria-expanded={expanded} title={t('agent.changeOptions')} {onclick}>
  <span class="model">{modelLabel(options.model)}</span>
  {#if effortRank >= 0}
    <span class="effort {options.effort}">
      <span class="steps" aria-hidden="true">
        {#each EFFORTS as step, i (step)}
          <i class:on={i <= effortRank} style:opacity={i <= effortRank && effortRank < 4 ? 0.55 + (0.45 * (i + 1)) / (effortRank + 1) : null} style:animation-delay="{(i - 4) * 0.2}s"></i>
        {/each}
      </span>
      <span class="bubble">{t('settings.effort')} · <b>{#each [...effortLabel(options.effort)] as letter, i}<span style:animation-delay="{(i - effortLabel(options.effort).length + 1) * 0.3}s">{letter}</span>{/each}</b></span>
    </span>
  {/if}
  {#if advising(options)}
    <span class="advisor" class:idle={advisorIdle(options)} title={advisorIdle(options) ? t('settings.advisorBelow', { model: modelLabel(options.model) }) : `${t('settings.advisor')} · ${modelLabel(options.advisor!)}`}
      ><Icon name="sparkle" size={11} />{modelLabel(options.advisor!).split(' ')[0]}</span
    >
  {/if}
  <span class="mode tone-{shown}" title={modeTitle}>{modeLabel(shown)}</span>
  {#if severalAccounts()}
    {@const { email } = accountOf(options.account)}
    <span class="account" title="{t('settings.account')} · {email}"><Avatar name={email} size={18} /></span>
  {/if}
</button>

<style>
  .settings {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 6px 0 12px;
    border-radius: 4px;
    background: var(--menu);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-muted);
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
  }

  .settings:hover,
  .settings[aria-expanded='true'] {
    background: var(--surface-5);
  }

  .settings .model {
    color: var(--text-strong);
    font-weight: 600;
  }

  .effort {
    --effort: rgb(130, 170, 220);
    position: relative;
    display: inline-flex;
    padding: 3px;
    margin: -3px;
    border-radius: 3px;
  }

  .effort:hover {
    background: var(--surface-3);
  }

  .effort.medium {
    --effort: rgb(145, 200, 130);
  }

  .effort.high {
    --effort: rgb(250, 195, 95);
  }

  .effort.xhigh {
    --effort: rgb(245, 139, 87);
  }

  .steps {
    display: inline-flex;
    flex-direction: column-reverse;
    gap: 1px;
  }

  .steps i {
    width: 8px;
    height: 2px;
    border-radius: 1px;
    background: var(--border-strong);
  }

  .steps i.on {
    background: var(--effort);
  }

  .effort.max .steps {
    filter: drop-shadow(0 0 2px rgba(255, 255, 255, 0.3));
  }

  .effort.max .steps i {
    animation: rainbow 1.6s linear infinite;
  }

  .bubble {
    position: absolute;
    top: calc(100% + 10px);
    left: 50%;
    z-index: 31;
    transform: translateX(-50%);
    padding: 5px 9px;
    border-radius: 4px;
    background: var(--bg-main);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 8px 20px rgba(0, 0, 0, 0.45);
    color: var(--text);
    font-size: 12px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s;
  }

  .effort:hover .bubble {
    opacity: 1;
  }

  .bubble b {
    color: var(--effort);
    font-weight: 600;
  }

  .effort.max .bubble b span {
    animation: rainbow-text 1.6s linear infinite;
  }

  @keyframes rainbow {
    0%,
    100% {
      background: rgb(235, 95, 87);
    }
    14% {
      background: rgb(245, 139, 87);
    }
    29% {
      background: rgb(250, 195, 95);
    }
    43% {
      background: rgb(145, 200, 130);
    }
    57% {
      background: rgb(130, 170, 220);
    }
    71% {
      background: rgb(155, 130, 200);
    }
    86% {
      background: rgb(200, 130, 180);
    }
  }

  @keyframes rainbow-text {
    0%,
    100% {
      color: rgb(235, 95, 87);
    }
    14% {
      color: rgb(245, 139, 87);
    }
    29% {
      color: rgb(250, 195, 95);
    }
    43% {
      color: rgb(145, 200, 130);
    }
    57% {
      color: rgb(130, 170, 220);
    }
    71% {
      color: rgb(155, 130, 200);
    }
    86% {
      color: rgb(200, 130, 180);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .effort.max .steps i,
    .effort.max .bubble b span {
      animation: none;
    }
  }

  .settings .advisor {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--advisor-text);
  }

  .settings .advisor.idle {
    color: var(--text-faint);
    text-decoration: line-through;
  }

  .settings .advisor :global(svg.icon) {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
  }

  .account {
    display: inline-flex;
    margin-left: -2px;
  }

  .mode {
    --tone: var(--mode-default);
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--tone) 13%, transparent);
    color: var(--tone);
    font-size: 12px;
    font-weight: 600;
  }

  .mode.tone-acceptEdits {
    --tone: var(--mode-accept);
  }

  .mode.tone-plan {
    --tone: var(--mode-plan);
  }

  .mode.tone-auto {
    --tone: var(--mode-auto);
  }
</style>

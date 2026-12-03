<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import { cubicOut } from 'svelte/easing'
  import { fly } from 'svelte/transition'
  import { locale, t } from './i18n/index.svelte'
  import { banners, closeBanner, forgetBanners, runBannerAction, setBannerStyle, setBannersOn } from './banners.svelte'
  import { CARDS, orderBanners, rolls, say, urgent, when, type Banner, type BannerStyle } from './banners'
  import { extensions } from './extensions.svelte'
  import { brand } from './extension-pages.svelte'
  import { LOGO } from './extensions'
  import { ui } from './actions.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import Icon from './Icon.svelte'
  import StatusIcon from './StatusIcon.svelte'

  const reduced = new MediaQuery('(prefers-reduced-motion: reduce)')
  const enabled = (id: string) => extensions.list.some((e) => e.id === id && e.enabled)

  const list = $derived(orderBanners(banners.list, banners.now).filter((b) => enabled(b.extension)))
  const index = $derived(Math.max(0, list.findIndex((b) => b.extension === banners.current)))
  const shown = $derived(list[index])
  let menu = $state<string | null>(null)
  let hover = $state(false)
  let dir = $state(1)

  $effect(() => forgetBanners(enabled))

  const ms = (n: number) => (reduced.current ? 0 : n)

  function page(step: number) {
    if (list.length < 2) return
    dir = step
    menu = null
    banners.current = list[(index + step + list.length) % list.length].extension
  }

  function time(b: Banner) {
    if (b.at === undefined) return ''
    const { key, minutes } = when(b.at, banners.now)
    if (key === 'now') return t('extensions.bannerNow')
    const hours = Math.round(minutes / 60)
    if (key === 'in') return minutes < 60 ? t('extensions.bannerIn', { count: minutes }) : t('extensions.bannerInHours', { count: hours })
    return minutes < 60 ? t('format.minutesAgo', { count: minutes }) : t('format.hoursAgo', { count: hours })
  }

  function open(_: HTMLElement) {
    return { duration: ms(240), easing: cubicOut, css: (t: number) => `height: ${t * 44}px` }
  }

  function roll(_: HTMLElement, { leaving }: { leaving: boolean }) {
    const sign = (leaving ? 1 : -1) * dir
    return { duration: ms(320), easing: cubicOut, css: (_t: number, u: number) => `transform: translateY(${sign * u * 100}%)` }
  }

  function choose(style: BannerStyle) {
    menu = null
    setBannerStyle(style)
  }

  function mute(b: Banner) {
    menu = null
    setBannersOn(b.extension, false)
  }

  function settingsOf(b: Banner) {
    menu = null
    ui.settings = `ext:${b.extension}`
  }

  const outside = (event: MouseEvent) => {
    if (menu && !(event.target as Element).closest('.banner-menu, .more')) menu = null
  }
</script>

<svelte:window onclick={outside} onkeydown={(event) => event.key === 'Escape' && (menu = null)} />

{#snippet logo(b: Banner, size: number)}
  {#if b.icon && b.icon !== LOGO}<span class="icon"><Icon name={b.icon} /></span>{:else}<ExtensionLogo {...brand(b.extension)} {size} />{/if}
{/snippet}

{#snippet actions(b: Banner)}
  {#if b.actions?.length}
    <span class="actions">
      {#each b.actions as a, i (a.id)}
        <button class="btn act" class:main={i === 0} onclick={() => runBannerAction(b, a)}>{say(a.label, locale())}{#if a.url}<Icon name="external" />{/if}</button>
      {/each}
    </span>
  {/if}
{/snippet}

{#snippet more(b: Banner)}
  <button class="ib more" class:open={menu === b.extension} title={t('extensions.bannerMore')} aria-label={t('extensions.bannerMore')} aria-expanded={menu === b.extension} onclick={() => (menu = menu === b.extension ? null : b.extension)}>
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
  </button>
{/snippet}

{#snippet close(b: Banner)}
  {#if b.close}
    <button class="closetxt" onclick={() => closeBanner(b)}>{say(b.close, locale())}</button>
  {:else}
    <button class="ib" title={t('extensions.bannerClose')} aria-label={t('extensions.bannerClose')} onclick={() => closeBanner(b)}>
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  {/if}
{/snippet}

{#snippet menuOf(b: Banner, style: string)}
  {@const name = brand(b.extension).name}
  <div class="banner-menu" role="menu" {style}>
    <div class="cap">{t('extensions.bannerStyle')}</div>
    <div class="seg" role="group" aria-label={t('extensions.bannerStyle')}>
      <button role="menuitemradio" aria-checked={banners.style === 'strip'} onclick={() => choose('strip')}>{t('extensions.bannerStrip')}</button>
      <button role="menuitemradio" aria-checked={banners.style === 'card'} onclick={() => choose('card')}>{t('extensions.bannerCard')}</button>
    </div>
    <div class="rule"></div>
    <button role="menuitem" onclick={() => mute(b)}><strong>{t('extensions.bannerMute', { name })}</strong><small>{t('extensions.bannerMuteWhere', { name })}</small></button>
    <div class="rule"></div>
    <button role="menuitem" onclick={() => settingsOf(b)}>{t('extensions.bannerSettings', { name })}</button>
  </div>
{/snippet}

{#if banners.style === 'strip' && shown}
  <div class="strip" role="region" aria-label={t('extensions.bannersLabel')} transition:open onmouseenter={() => (hover = true)} onmouseleave={() => (hover = false)}>
    {#key shown.extension}
      <div class="row" class:urgent={urgent(shown)} in:roll={{ leaving: false }} out:roll={{ leaving: true }}>
        {@render logo(shown, 18)}
        {#if urgent(shown)}<span class="pulse"><StatusIcon status="waiting" /></span>{/if}
        <span class="text"><strong>{say(shown.text, locale())}</strong>{#if shown.at !== undefined}<span class="when">{time(shown)}</span>{/if}{#if shown.detail}<span class="detail">{say(shown.detail, locale())}</span>{/if}</span>
        {@render actions(shown)}
        <span class="side">
          {#if list.length > 1}
            <span class="pager">
              <button class="prev" aria-label={t('extensions.bannerPrevious')} onclick={() => page(-1)}><Icon name="next" size={12} /></button>
              {index + 1}/{list.length}
              <button aria-label={t('extensions.bannerNext')} onclick={() => page(1)}><Icon name="next" size={12} /></button>
            </span>
          {/if}
          {@render more(shown)}
          {@render close(shown)}
        </span>
        {#if rolls(shown, list.length)}
          {#key index}<span class="bar" class:held={hover || menu !== null} onanimationend={() => page(1)}></span>{/key}
        {/if}
      </div>
    {/key}
  </div>
  {#if menu === shown.extension}{@render menuOf(shown, 'top: 94px; right: 44px')}{/if}
{:else if banners.style === 'card' && list.length}
  <div class="cards" role="region" aria-label={t('extensions.bannersLabel')}>
    {#each list.slice(0, CARDS) as b, i (b.extension)}
      <div class="card" class:urgent={urgent(b)} transition:fly|global={{ x: 24, duration: ms(240), easing: cubicOut }}>
        {@render logo(b, 22)}
        <span class="title">{#if urgent(b)}<span class="pulse"><StatusIcon status="waiting" /></span>{/if}<strong>{say(b.text, locale())}</strong>{#if b.at !== undefined}<span class="when">{time(b)}</span>{/if}</span>
        <span class="tools">{@render more(b)}{@render close(b)}</span>
        {#if b.detail}<span class="detail">{say(b.detail, locale())}</span>{/if}
        {@render actions(b)}
      </div>
      {#if menu === b.extension}{@render menuOf(b, `top: ${64 + i * 118}px; right: 380px`)}{/if}
    {/each}
    {#if list.length > CARDS}<span class="plus">+{list.length - CARDS}</span>{/if}
  </div>
{/if}

<style>
  .strip {
    position: relative;
    z-index: 30;
    flex: none;
    height: 44px;
    overflow: hidden;
  }

  .row {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 44px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px 0 18px;
    background: var(--surface-1);
    border-bottom: 1px solid var(--border);
    transition: background-color 0.4s, border-color 0.4s;
  }

  .row.urgent,
  .card.urgent {
    background: var(--wait-bg);
    border-bottom-color: var(--wait-border);
  }

  .text {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    font-size: 13px;
    white-space: nowrap;
  }

  strong {
    font-weight: 600;
    color: var(--text-strong);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .when {
    flex: none;
    font: 500 12px var(--mono);
    color: var(--text-muted);
  }

  .detail {
    font-size: 12.5px;
    color: var(--text-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .urgent strong {
    color: var(--wait-text);
  }

  .urgent .when {
    color: var(--accent-soft);
  }

  .urgent .detail {
    color: var(--wait-muted);
  }

  .pulse {
    display: inline-flex;
    flex: none;
    align-self: center;
    animation: pulse 1.6s ease-in-out infinite;
  }

  .icon {
    display: inline-flex;
    flex: none;
    color: var(--text-2);
  }

  .actions {
    display: flex;
    flex: none;
    gap: 6px;
  }

  .act {
    height: 28px;
    padding: 0 12px;
    gap: 6px;
    font-size: 12.5px;
    color: var(--text-2);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .act:hover {
    background: var(--surface-4);
  }

  .act.main {
    background: var(--text);
    color: var(--ink);
    font-weight: 700;
    box-shadow: none;
  }

  .urgent .act {
    background: var(--wait-btn);
    color: var(--wait-btn-text);
    box-shadow: none;
  }

  .urgent .act.main {
    background: var(--accent);
    color: var(--accent-ink);
  }

  .side {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .pager {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-right: 4px;
    font: 600 11.5px var(--mono);
    color: var(--text-dim);
  }

  .pager button {
    width: 22px;
    height: 22px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: inherit;
  }

  .pager .prev :global(svg) {
    transform: rotate(180deg);
  }

  .ib {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .ib svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .closetxt {
    height: 28px;
    padding: 0 10px;
    border-radius: 4px;
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .pager button:hover,
  .ib:hover,
  .ib.open,
  .closetxt:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .urgent .pager,
  .urgent .ib,
  .urgent .closetxt {
    color: var(--wait-muted);
  }

  .urgent .pager button:hover,
  .urgent .ib:hover,
  .urgent .ib.open,
  .urgent .closetxt:hover {
    background: var(--wait-btn);
    color: var(--wait-text);
  }

  .bar {
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 100%;
    height: 2px;
    background: var(--border-strong);
    transform-origin: left;
    animation: fill 6s linear forwards;
  }

  .bar.held,
  .strip:hover .bar {
    animation-play-state: paused;
  }

  @keyframes fill {
    from {
      transform: scaleX(0);
    }
  }

  .cards {
    position: fixed;
    top: 64px;
    right: 12px;
    z-index: 30;
    width: 360px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .card {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    column-gap: 10px;
    row-gap: 6px;
    padding: 12px 12px 12px 14px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow:
      inset 0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    transition: background-color 0.4s;
  }

  .card.urgent {
    box-shadow:
      inset 0 0 0 1px var(--wait-border),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    font-size: 13px;
    white-space: nowrap;
  }

  .tools {
    display: flex;
    gap: 2px;
  }

  .card .detail,
  .card .actions {
    grid-column: 2 / 4;
  }

  .plus {
    align-self: flex-end;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--surface-5);
    font: 600 11.5px var(--mono);
    color: var(--text-2);
  }

  .banner-menu {
    position: fixed;
    z-index: 40;
    width: 280px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
  }

  .banner-menu > button {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-height: 34px;
    padding: 6px 10px;
    border-radius: 4px;
    text-align: left;
    font-size: 13px;
  }

  .banner-menu > button:hover {
    background: var(--menu-hover);
  }

  .banner-menu small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .cap {
    padding: 6px 10px 2px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-faint);
  }

  .seg {
    display: flex;
    gap: 2px;
    margin: 4px 6px 6px;
    padding: 2px;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .seg button {
    flex: 1;
    height: 24px;
    border-radius: 3px;
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .seg button[aria-checked='true'] {
    background: var(--text);
    color: var(--ink);
    font-weight: 700;
  }

  .rule {
    height: 1px;
    margin: 4px 0;
    background: var(--border);
  }

  @media (prefers-reduced-motion: reduce) {
    .row,
    .card {
      transition: none;
    }
  }
</style>

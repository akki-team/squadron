<script lang="ts">
  import { onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import { invoke } from '@tauri-apps/api/core'
  import { boot, done } from './boot.svelte'
  import { t, type Key } from './i18n/index.svelte'
  import AkkiLogo from './AkkiLogo.svelte'

  const MARKS = [0, 0.05, 0.1, 0.9, 1]
  const CAPS = [3000, 5000, 8000, 1500]
  const MIN = 2600
  const TICKS = 72
  const TIP = 2400
  const HOLD = 900
  const TIPS = Array.from({ length: 16 }, (_, i) => `loading.tip${i + 1}` as Key)
  const DIAL = Array.from({ length: TICKS }, (_, i) => {
    const a = (i / TICKS) * 2 * Math.PI
    return { x1: 100 + 88 * Math.cos(a), y1: 100 + 88 * Math.sin(a), x2: 100 + 98 * Math.cos(a), y2: 100 + 98 * Math.sin(a) }
  })

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let phase = $state<'run' | 'end' | 'out' | 'gone'>(still ? 'gone' : 'run')
  let quick = $state(false)
  let p = $state(0)
  let tip = $state(0)
  let logo = $state<HTMLElement>()
  const lit = $derived(Math.floor(p * TICKS + 0.0001))
  const line = $derived(phase === 'run' ? t(TIPS[tip % TIPS.length]) : t('loading.end'))
  const live = () => phase === 'run' || phase === 'end'

  const ready = () => [boot.settings, boot.projects, boot.agents >= 0, boot.pulls]
  let stage = 0
  let stageAt = 0
  let pAt = 0
  function progress(now: number) {
    while (stage < 4 && (ready()[stage] || now - stageAt > CAPS[stage])) {
      stage++
      stageAt = now
    }
    let target = 1
    if (stage < 4) {
      const local = stage === 2 && boot.saved > 0 ? boot.adopted / boot.saved : 0.85 * (1 - Math.exp(-(now - stageAt) / 1200))
      target = MARKS[stage] + (MARKS[stage + 1] - MARKS[stage]) * Math.min(local, 0.98)
    }
    let next = Math.max(p, Math.min(target, p + (now - pAt) / MIN))
    pAt = now
    if (target === 1 && next > 0.996) next = 1
    return next
  }

  function leave() {
    if (!live()) return
    phase = 'out'
    setTimeout(() => (phase = 'gone'), quick ? 220 : 450)
  }

  onMount(() => {
    if (still) return
    stageAt = pAt = performance.now()
    const tips = setInterval(() => phase === 'run' && tip++, TIP)
    let frame = 0
    const step = (now: number) => {
      if (phase !== 'run') return
      p = progress(now)
      if (p === 1) {
        phase = 'end'
        setTimeout(leave, HOLD)
        return
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => (clearInterval(tips), cancelAnimationFrame(frame))
  })

  $effect(() => {
    if (phase === 'gone') done()
  })

  function skip(event: Event) {
    if (!live()) return
    if (logo?.contains(event.target as Node)) invoke('open_link', { url: 'https://www.akki.fr' }).catch(() => {})
    event.preventDefault()
    event.stopPropagation()
    quick = true
    leave()
  }
</script>

<svelte:window onkeydowncapture={skip} onpointerdowncapture={skip} />

{#if phase !== 'gone'}
  <div class="splash" class:out={phase === 'out'} class:quick>
    <div class="box">
      <div class="body">
        <div class="dial" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(p * 100)}>
          <svg viewBox="0 0 200 200" aria-hidden="true">
            {#each DIAL as d, i (i)}
              <line class="tick" class:on={i < lit} x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} />
            {/each}
          </svg>
          <span class="pct mono"><span class="num">{Math.floor(p * 100)}</span><small>%</small></span>
        </div>
        <h1 class="heading">{t('loading.title')}</h1>
        {#key line}
          <p class="tip" in:fly={{ y: 3, duration: 220, opacity: 0.2 }}>{line}</p>
        {/key}
      </div>
      <div class="foot">
        <b>Squadron</b>
        <span>{t('loading.poweredBy')}</span>
        <button class="akki" bind:this={logo} aria-label="akki.fr"><AkkiLogo height={13} /></button>
      </div>
    </div>
  </div>
{/if}

<style>
  .splash {
    position: fixed;
    inset: 0;
    z-index: 1000;
    transition: opacity 0.45s;
  }

  .splash::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--overlay);
    opacity: 0.5;
  }

  .box {
    position: absolute;
    inset: 24px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 8px;
    background: var(--bg-main);
    box-shadow: 0 0 0 1px var(--border-strong);
  }

  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    text-align: center;
  }

  .dial {
    position: relative;
    width: 200px;
    height: 200px;
    margin-bottom: 10px;
    display: grid;
    place-items: center;
  }

  .dial svg {
    position: absolute;
    inset: 0;
    overflow: visible;
    transform: rotate(-90deg);
    stroke-width: 2;
  }

  .tick {
    stroke: var(--surface-3);
    stroke-linecap: round;
  }

  .tick.on {
    stroke: var(--ok);
  }

  .pct {
    font-size: 44px;
    font-weight: 500;
    line-height: 1;
    color: var(--text-strong);
  }

  .pct small {
    margin-left: 2px;
    font-size: 0.5em;
    color: var(--text-dim);
  }

  .num {
    display: inline-block;
    min-width: 2ch;
    text-align: right;
  }

  .heading {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    color: var(--text-strong);
  }

  .tip {
    margin: 0;
    height: 22px;
    font-size: 13px;
    color: var(--text-dim);
    white-space: nowrap;
  }

  .foot {
    flex: none;
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 5px;
    padding: 12px 22px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-dim);
  }

  .foot b {
    font-weight: 600;
    color: var(--text-2);
  }

  .akki {
    display: block;
    margin-left: 2px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-2);
    cursor: pointer;
  }

  .out {
    opacity: 0;
  }

  .quick {
    transition: opacity 0.2s;
  }
</style>

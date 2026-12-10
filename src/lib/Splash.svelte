<script lang="ts">
  import { onMount } from 'svelte'
  import { fly } from 'svelte/transition'
  import { invoke } from '@tauri-apps/api/core'
  import { boot } from './boot.svelte'
  import { t, type Key } from './i18n/index.svelte'
  import AkkiLogo from './AkkiLogo.svelte'
  import SquadronLogo from './SquadronLogo.svelte'

  const MARKS = [0, 0.05, 0.1, 0.9, 1]
  const CAPS = [3000, 5000, 8000, 1500]
  const MIN = 2600
  const TIP = 2000
  const HOLD = 900
  const TIPS = Array.from({ length: 9 }, (_, i) => `loading.tip${i + 1}` as Key)
    .map((key) => ({ key, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ key }) => key)

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let phase = $state<'run' | 'end' | 'out' | 'gone'>(still ? 'gone' : 'run')
  let quick = $state(false)
  let p = $state(0)
  let tip = $state(0)
  let logo = $state<HTMLElement>()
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
    if (phase === 'gone') invoke('close_splash')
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
        <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(p * 100)}>
          <SquadronLogo size={120} progress={p} />
          <span class="pct mono"><span class="num">{Math.floor(p * 100)}</span><small>%</small></span>
        </div>
        {#key line}
          <h1 class="heading" in:fly={{ y: 3, duration: 220, opacity: 0.2 }}>{line}</h1>
        {/key}
      </div>
      <div class="foot">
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

  .progress {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    margin-bottom: 18px;
  }

  .pct {
    font-size: 15px;
    font-weight: 600;
    line-height: 1;
    color: var(--text-2);
  }

  .pct small {
    margin-left: 1px;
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

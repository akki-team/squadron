<script lang="ts">
  import { onMount } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { boot, done } from './boot.svelte'
  import AkkiLogo from './AkkiLogo.svelte'

  const WORD = 'SQUADRON'
  const ANCHOR = [0.5, 0.5, 0.2, 0.5, 0.34, 0.32, 0.5, 0.84]
  const MARKS = [0, 0.12, 0.3, 0.85, 1]
  const CAPS = [3000, 5000, 8000, 1500]
  const MIN = 2600
  const HOPS = 2
  const HOP = 440
  const HOP_HEIGHT = 1.6
  const MOVE = 300
  const ENTER = 500
  const JUMP = 1.7
  const MARBLE = 0.54
  const FILL = 150

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let phase = $state<'run' | 'landed' | 'open' | 'out' | 'gone'>(still ? 'gone' : 'run')
  let quick = $state(false)
  let root = $state<HTMLElement>()
  let word = $state<HTMLElement>()
  let logo = $state<HTMLElement>()
  let ball = $state<HTMLElement>()
  let squasher = $state<HTMLElement>()
  let mask = $state('')
  let rim = $state<{ x: number; y: number; r: number; o: number } | null>(null)
  const letters: HTMLElement[] = $state([])

  let metrics = { px: 0, base: 0, high: 0, top: [] as number[], anchors: [] as { x: number; y: number }[], em: 0 }
  const live = () => phase !== 'out' && phase !== 'gone'
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  function measure() {
    const style = getComputedStyle(word!)
    const px = parseFloat(style.fontSize)
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = `700 ${px}px ${style.fontFamily}`
    const H = ctx.measureText('H')
    const base = (px - (H.fontBoundingBoxAscent + H.fontBoundingBoxDescent)) / 2 + H.fontBoundingBoxAscent
    const top = [...WORD].map((c) => base - ctx.measureText(c).actualBoundingBoxAscent)
    const anchors = letters.map((el, i) => {
      const box = el.getBoundingClientRect()
      return { x: box.left + ANCHOR[i] * box.width, y: box.top + top[i] }
    })
    metrics = { px, base, high: Math.min(...top), top, anchors, em: parseFloat(getComputedStyle(root!).fontSize) }
  }

  function setFill(i: number, k: number) {
    const cut = k <= 0 ? metrics.px + 4 : k >= 1 ? -4 : metrics.base - k * (metrics.base - metrics.high)
    letters[i].style.setProperty('--cut', `${cut}px`)
    if (k >= 1) setTimeout(() => letters[i]?.classList.add('full'), FILL)
  }

  const ready = () => [boot.settings, boot.projects, boot.agents >= 0, boot.pulls]
  let stage = 0
  let stageAt = 0
  let p = 0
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
    p = Math.max(p, Math.min(target, p + (now - pAt) / MIN))
    pAt = now
    if (target === 1 && p > 0.996) p = 1
    return p
  }

  const place = (x: number, y: number, r: number, scale = 1) => ({ transform: `translate(${x - r}px, ${y - r}px) scale(${scale})` })

  function fly(ms: number, at: (k: number) => Keyframe, steps = 16) {
    const frames = Array.from({ length: steps + 1 }, (_, i) => at(i / steps))
    return ball!.animate(frames, { duration: ms, fill: 'forwards' }).finished.catch(() => {})
  }

  function squash() {
    squasher?.animate([{ transform: 'scale(1.32, 0.7)' }, { transform: 'scale(1)' }], { duration: 140 })
  }

  async function segment(mode: 'enter' | 'hop' | 'move', from: number) {
    const r = MARBLE * metrics.em
    const a = metrics.anchors[from]
    const b = metrics.anchors[Math.min(7, from + 1)]
    const em = metrics.em
    if (mode === 'enter') return fly(ENTER, (k) => place(a.x, lerp(a.y - 9 * em, a.y, k * k) - r, r))
    if (mode === 'move') return fly(MOVE, (k) => place(lerp(a.x, b.x, k), lerp(a.y, b.y, k) - r - (HOP_HEIGHT + 0.6) * em * 4 * k * (1 - k), r))
    return fly(HOP, (k) => place(a.x, a.y - r - HOP_HEIGHT * em * 4 * k * (1 - k), r))
  }

  function dot() {
    const found = logo!.querySelector('.dot')!.getBoundingClientRect()
    return { x: found.left + found.width / 2, y: found.top + found.height / 2, r: found.width / 2 }
  }

  async function run() {
    await document.fonts.ready
    if (!live() || !word) return
    measure()
    letters.forEach((_, i) => setFill(i, 0))
    const r = MARBLE * metrics.em
    ball!.style.width = ball!.style.height = `${2 * r}px`
    stageAt = pAt = performance.now()
    const fill = Array(8).fill(0)
    let cur = 0
    let mode: 'enter' | 'hop' | 'move' = 'enter'
    while (live()) {
      await segment(mode, cur)
      if (!live()) return
      if (mode === 'move') cur++
      if (mode !== 'enter') squash()
      let next = Math.min(1, fill[cur] + 1 / HOPS, Math.max(fill[cur], progress(performance.now()) * 8 - cur))
      if (next > 0.999) next = 1
      if (next !== fill[cur]) setFill(cur, next)
      fill[cur] = next
      if (next === 1 && cur === 7 && p === 1) break
      mode = next === 1 && cur < 7 ? 'move' : 'hop'
    }
    await wait(Math.max(590, FILL + 150))
    if (!live()) return
    const a = metrics.anchors[7]
    const from = { x: a.x, y: a.y - r }
    const to = dot()
    const lift = Math.abs(to.y - from.y) / 2 + JUMP * metrics.em
    await fly(620, (k) => place(lerp(from.x, to.x, k), lerp(from.y, to.y, k) - lift * 4 * k * (1 - k), r, lerp(1, to.r / r, k)), 24)
    if (!live()) return
    await squasher?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5, 0.55)', offset: 0.35 }, { transform: 'scale(0.9, 1.12)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' }).finished.catch(() => {})
    if (!live()) return
    phase = 'landed'
    await wait(520)
    if (!live()) return
    phase = 'open'
    const far = Math.hypot(Math.max(to.x, innerWidth - to.x), Math.max(to.y, innerHeight - to.y)) + 4
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / 850)
        if (!live()) return resolve()
        const radius = lerp(to.r, far, ease(k))
        mask = `radial-gradient(circle at ${to.x}px ${to.y}px, transparent ${radius}px, black ${radius + 0.5}px)`
        rim = { x: to.x, y: to.y, r: radius, o: k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4 }
        if (k < 1) requestAnimationFrame(tick)
        else resolve()
      }
      requestAnimationFrame(tick)
    })
    if (phase === 'open') phase = 'gone'
  }

  onMount(() => {
    if (still) return
    run()
    const resize = () => live() && word && measure()
    addEventListener('resize', resize)
    return () => removeEventListener('resize', resize)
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
    rim = null
    phase = 'out'
    setTimeout(() => (phase = 'gone'), 220)
  }
</script>

<svelte:window onkeydowncapture={skip} onpointerdowncapture={skip} />

{#if phase !== 'gone'}
  <div class="splash" class:out={phase === 'out'} class:quick bind:this={root} style:mask-image={mask || null} style:-webkit-mask-image={mask || null}>
    <div class="center">
      <div class="word" role="img" aria-label="Squadron" bind:this={word}>
        {#each WORD as c, i (i)}
          <span class="letter" bind:this={letters[i]} aria-hidden="true"><span class="ring">{c}</span><span class="fill">{c}</span></span>
        {/each}
      </div>
    </div>
    <button class="by" bind:this={logo} aria-label="akki.fr"><AkkiLogo height={30} dot={phase === 'landed' || phase === 'open'} /></button>
    <div class="ball" class:gone={phase === 'landed' || phase === 'open'} bind:this={ball} aria-hidden="true"><div class="marble" bind:this={squasher}></div></div>
    <svg class="filters" width="0" height="0" aria-hidden="true">
      <filter id="splash-ring" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
        <feMorphology in="SourceAlpha" operator="erode" radius="1.2" result="inner" />
        <feComposite in="SourceAlpha" in2="inner" operator="out" result="edge" />
        <feFlood />
        <feComposite in2="edge" operator="in" />
      </filter>
      <filter id="splash-solid" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
        <feFlood />
        <feComposite in2="SourceAlpha" operator="in" />
      </filter>
    </svg>
  </div>
  {#if rim}
    <div class="rim" style:left="{rim.x - rim.r}px" style:top="{rim.y - rim.r}px" style:width="{2 * rim.r}px" style:height="{2 * rim.r}px" style:opacity={rim.o}></div>
  {/if}
{/if}

<style>
  .splash {
    position: fixed;
    inset: 0;
    z-index: 1000;
    font-size: clamp(13px, 1.45vw, 22px);
    background: var(--bg-app);
    transition: opacity 0.5s;
  }

  .center {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .word {
    display: flex;
    font-size: 3.2em;
    font-weight: 700;
    line-height: 1;
    color: var(--text-strong);
  }

  .letter {
    position: relative;
    display: block;
    margin: 0 0.15em;
  }

  .ring {
    display: block;
    filter: url(#splash-ring);
  }

  .fill {
    position: absolute;
    inset: 0;
    filter: url(#splash-solid);
    clip-path: inset(var(--cut, 200%) -2px 0 -2px);
    transition: clip-path 150ms ease-in-out;
  }

  .letter:global(.full) .ring {
    visibility: hidden;
  }

  .filters {
    position: absolute;
  }

  .filters feFlood {
    flood-color: var(--text-strong);
  }

  .by {
    position: absolute;
    right: 1.9em;
    bottom: 1.6em;
    display: block;
    color: var(--text-2);
  }

  .by :global(svg) {
    width: auto;
    height: 2em;
  }

  .ball {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    will-change: transform;
    transform: translate(-100px, -100px);
  }

  .ball.gone {
    opacity: 0;
  }

  .marble {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: #f46153;
    transform-origin: 50% 100%;
  }

  .rim {
    position: fixed;
    z-index: 1000;
    border-radius: 50%;
    box-shadow: 0 0 0 3px #f46153;
    pointer-events: none;
  }

  .out {
    opacity: 0;
  }

  .quick {
    transition: opacity 0.2s;
  }
</style>

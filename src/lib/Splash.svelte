<script lang="ts">
  import { invoke } from '@tauri-apps/api/core'
  import { agents } from './agents.svelte'
  import { t } from './i18n/index.svelte'
  import { projects } from './projects.svelte'
  import { boot, done } from './boot.svelte'
  import Trans from './Trans.svelte'
  import AkkiLogo from './AkkiLogo.svelte'

  type Step = 'settings' | 'projects' | 'agents' | 'pulls' | 'ready'
  const STEPS: Step[] = ['settings', 'projects', 'agents', 'pulls', 'ready']
  const LABELS = { settings: 'shell.splashSettings', projects: 'shell.splashProjects', agents: 'shell.splashAgents', pulls: 'shell.splashPulls' } as const
  const NAMES = ['shell.splashStepSettings', 'shell.splashStepProjects', 'shell.splashStepAgents', 'shell.splashStepPulls'] as const
  const PACE = 700
  const HOP = 0.5
  const MOVE = 0.42

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let phase = $state<'loading' | 'ready' | 'fly' | 'landed' | 'open' | 'out' | 'gone'>(still ? 'gone' : 'loading')
  let quick = $state(false)
  let step = $state<Step>('settings')
  let total = $state(0)
  let shown = $state(0)
  let first = $state('')
  let root = $state<HTMLElement>()
  let logo = $state<HTMLElement>()
  let ball = $state<HTMLElement>()
  let squasher = $state<HTMLElement>()
  let mask = $state('')
  let rim = $state<{ x: number; y: number; r: number; o: number } | null>(null)
  const segs: HTMLElement[] = []
  const fills: HTMLElement[] = []

  const marble = { x: 0, y: 0, r: 0 }
  const filled = [0, 0, 0, 0]
  let cur = 0
  let mode: 'hop' | 'move' = 'hop'
  let beat = 0
  let squash = 0
  let since = 0
  let seen: Step = 'settings'

  invoke<string | null>('account_name').then((found) => (first = found ?? ''), () => {})

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const until = (done: () => boolean, cap = Infinity) =>
    new Promise<void>((resolve) => {
      const start = performance.now()
      const look = () => (done() || performance.now() - start > cap ? resolve() : setTimeout(look, 30))
      look()
    })
  const live = () => phase !== 'out' && phase !== 'gone'
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
  const em = () => parseFloat(getComputedStyle(root!).fontSize)
  const tween = (ms: number, each: (k: number) => void) =>
    new Promise<void>((resolve) => {
      const start = performance.now()
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / ms)
        if (live()) each(k)
        if (k < 1 && live()) requestAnimationFrame(tick)
        else resolve()
      }
      requestAnimationFrame(tick)
    })

  function draw() {
    if (!ball) return
    ball.style.transform = `translate(${marble.x - marble.r}px, ${marble.y - marble.r}px)`
    ball.style.width = ball.style.height = `${2 * marble.r}px`
  }

  let last = 0
  function frame(now: number) {
    if (phase !== 'loading' && phase !== 'ready') return
    requestAnimationFrame(frame)
    if (!root || segs.length < 4) return
    const dt = Math.min(0.04, (now - (last || now)) / 1000)
    last = now
    if (step !== seen) {
      seen = step
      since = now
    }
    const k = STEPS.indexOf(step)
    for (let i = 0; i < 4; i++) {
      const local = i === 2 ? (total ? shown / total : 1) : Math.min(1, (now - since) / PACE) * 0.9
      const want = k > i ? 1 : k === i ? local : 0
      filled[i] += (want - filled[i]) * Math.min(1, dt * 9)
      if (want === 1 && filled[i] > 0.97) filled[i] = 1
      fills[i].style.width = `${filled[i] * 100}%`
      segs[i].classList.toggle('full', filled[i] === 1)
      segs[i].classList.toggle('cur', i === Math.min(3, k))
    }
    squash = Math.max(0, squash - dt / 0.14)
    beat += dt / (mode === 'hop' ? HOP : MOVE)
    if (beat >= 1) {
      beat = 0
      squash = 1
      if (mode === 'move') cur++
      mode = cur < Math.min(3, k) && filled[cur] === 1 ? 'move' : 'hop'
    }
    const size = em()
    const box = (i: number) => segs[i].getBoundingClientRect()
    const center = (i: number) => box(i).left + box(i).width / 2
    marble.r = 0.62 * size
    marble.x = mode === 'move' ? lerp(center(cur), center(cur + 1), beat) : center(cur)
    marble.y = box(cur).top - marble.r - (mode === 'move' ? 3.2 : 1.65) * size * 4 * beat * (1 - beat)
    if (squasher) squasher.style.transform = `scale(${1 + 0.32 * squash}, ${1 - 0.3 * squash})`
    draw()
  }

  function dot() {
    const found = logo!.querySelector('.dot')!.getBoundingClientRect()
    return { x: found.left + found.width / 2, y: found.top + found.height / 2, r: found.width / 2 }
  }

  async function land() {
    phase = 'fly'
    if (squasher) squasher.style.transform = ''
    const to = dot()
    const from = { ...marble }
    const lift = 10 * em()
    await tween(900, (k) => {
      marble.x = lerp(from.x, to.x, k)
      marble.y = lerp(from.y, to.y, k * k) - lift * 4 * k * (1 - k) * (1 - k)
      marble.r = lerp(from.r, to.r, k)
      draw()
    })
    if (!live()) return
    squasher?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5, 0.55)', offset: 0.35 }, { transform: 'scale(0.9, 1.12)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' })
    await wait(260)
    if (!live()) return
    phase = 'landed'
    await wait(540)
    if (!live()) return
    phase = 'open'
    const { x, y, r } = dot()
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 4
    await tween(850, (k) => {
      const radius = lerp(r, far, ease(k))
      mask = `radial-gradient(circle at ${x}px ${y}px, transparent ${radius}px, black ${radius + 0.5}px)`
      rim = { x, y, r: radius, o: k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4 }
    })
    if (phase === 'open') phase = 'gone'
  }

  async function run() {
    requestAnimationFrame(frame)
    await Promise.all([wait(250), until(() => boot.settings, 3000)])
    if (!live()) return
    step = 'projects'
    await Promise.all([wait(380), until(() => boot.projects, 5000)])
    await wait(150)
    if (!live()) return
    step = 'agents'
    await until(() => boot.agents >= 0, 5000)
    total = Math.max(boot.agents, agents.list.length)
    for (let i = 1; i <= total && live(); i++) {
      await wait(total <= 7 ? 230 + ((i * 137) % 5) * 70 : Math.max(2600 / total, 16))
      shown = i
    }
    await wait(520)
    if (!live()) return
    step = 'pulls'
    await Promise.all([wait(300), until(() => boot.pulls, 1500)])
    if (!live()) return
    step = 'ready'
    phase = 'ready'
    await until(() => cur === 3 && filled[3] === 1, 2500)
    await wait(500)
    if (!live() || !logo) return
    land()
  }

  if (!still) run()

  $effect(() => {
    if (phase === 'gone') done()
  })

  function skip(event: Event) {
    if (!live()) return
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
  <div class="splash" class:landing={phase === 'fly' || phase === 'landed' || phase === 'open'} class:out={phase === 'out'} class:quick bind:this={root} style:mask-image={mask || null} style:-webkit-mask-image={mask || null}>
    <div class="center">
      <div class="steps" aria-hidden="true">
        {#each NAMES as name, i (name)}
          <div class="st" bind:this={segs[i]}><i bind:this={fills[i]}></i><span>{t(name)}</span></div>
        {/each}
      </div>
      <div class="label" class:done={step === 'ready'} role="status">
        {#key step}
          <span class="swap">
            {#if step !== 'ready'}
              <b>{t(LABELS[step])}</b>
            {:else if first}
              <Trans k="shell.splashReadyName">{#snippet name()}<b>{first}</b>{/snippet}</Trans>
            {:else}
              {t('shell.splashReady')}
            {/if}
          </span>
        {/key}
      </div>
      <div class="count">
        {#if step === 'agents'}
          {shown} / {total}
        {:else if step === 'ready'}
          {t('shell.splashAgentCount', { count: agents.list.length })} · {t('shell.splashProjectCount', { count: projects.list.length })}
        {:else}
          &nbsp;
        {/if}
      </div>
    </div>
    <div class="by">
      <span>{t('shell.poweredBy')}</span>
      <span class="logo" bind:this={logo}><AkkiLogo height={36} dot={phase === 'landed' || phase === 'open'} /></span>
    </div>
    <div class="ball" class:gone={phase === 'landed' || phase === 'open'} bind:this={ball} aria-hidden="true"><div class="marble" bind:this={squasher}></div></div>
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
    background: radial-gradient(ellipse at 50% 42%, var(--surface-1) 0%, var(--bg-app) 70%);
    transition: opacity 0.5s;
  }

  .center {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    transition:
      opacity 0.35s,
      transform 0.5s cubic-bezier(0.2, 0.9, 0.3, 1);
  }

  .landing .center {
    opacity: 0;
    transform: translateY(-1em);
  }

  .steps {
    display: flex;
    gap: 0.83em;
  }

  .st {
    position: relative;
    width: 8.3em;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3);
  }

  .st i {
    position: absolute;
    inset: 0 auto 0 0;
    width: 0;
    border-radius: 2px;
    background: var(--text-faint);
    transition: background 0.25s;
  }

  .st:global(.full) i {
    background: var(--accent);
  }

  .st span {
    position: absolute;
    left: 50%;
    top: 1.1em;
    transform: translateX(-50%);
    font: 0.72em var(--mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--text-faint);
    transition: color 0.25s;
  }

  .st:global(.cur) span,
  .st:global(.full) span {
    color: var(--text-2);
  }

  .label {
    margin-top: 4.4em;
    height: 1.4em;
    font-size: 0.95em;
    color: var(--text-muted);
  }

  .label b {
    color: var(--text);
    font-weight: 600;
  }

  .label.done :global(b) {
    color: var(--accent-soft);
  }

  .swap {
    display: inline-block;
    animation: swap 0.25s;
  }

  .count {
    margin-top: 0.5em;
    font-family: var(--mono);
    font-size: 0.75em;
    color: var(--text-faint);
  }

  .by {
    position: absolute;
    right: 1.9em;
    bottom: 1.6em;
    display: flex;
    align-items: baseline;
    gap: 0.7em;
    color: var(--text-2);
  }

  .by > span:first-child {
    font: 0.75em var(--mono);
    letter-spacing: 0.06em;
    color: var(--text-faint);
  }

  .logo :global(svg) {
    width: auto;
    height: 2.5em;
  }

  .ball {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
    will-change: transform;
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

  @keyframes swap {
    from {
      opacity: 0;
    }
  }
</style>

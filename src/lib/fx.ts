const LAYERS: Record<string, string> = {
  snake: '<b><i></i></b>'.repeat(4),
  sweep: '<i></i>',
  bar: '<i></i>',
  comet: '<span><i></i></span><span><i></i></span>',
  breathe: '',
}

const laps = new Set<string>()
let sheet: CSSStyleSheet | undefined

const lap = (w: number, h: number) => {
  const name = `lap-${w}-${h}`
  if (laps.has(name)) return name
  laps.add(name)
  sheet ??= document.head.appendChild(document.createElement('style')).sheet!
  const p = 2 * (w + h)
  const t = Math.round(p * 0.36)
  const pct = (u: number) => `${((u / p) * 100).toFixed(4)}%`
  ;[
    [0, w, (u: number) => `translateX(${u - t}px)`],
    [w, h, (u: number) => `translateY(${u - t}px)`],
    [w + h, w, (u: number) => `translateX(${w - u}px)`],
    [2 * w + h, h, (u: number) => `translateY(${h - u}px)`],
  ].forEach(([start, len, at], k) => {
    const s = start as number
    const l = len as number
    const move = at as (u: number) => string
    const jump = (s + l + t) % p
    const first = jump ? -jump + l + t : l + t - p
    const frames = jump
      ? `0%{transform:${move(first)}}${pct(jump - 0.01)}{transform:${move(l + t)}}${pct(jump)}{transform:${move(l + t - p)}}100%{transform:${move(first)}}`
      : `0%{transform:${move(l + t - p)}}100%{transform:${move(l + t)}}`
    sheet!.insertRule(`@keyframes ${name}-${k}{${frames}}`)
  })
  return name
}

const steady = (node: HTMLElement, layer: HTMLElement) => {
  const observer = new ResizeObserver(() => {
    const [w, h] = [Math.round(node.offsetWidth), Math.round(node.offsetHeight)]
    if (!w || !h) return
    const name = lap(w, h)
    layer.style.setProperty('--trail', `${Math.round(2 * (w + h) * 0.36)}px`)
    ;[...layer.children].forEach((side, k) => ((side.firstElementChild as HTMLElement).style.animationName = `${name}-${k}`))
  })
  observer.observe(node)
  return () => observer.disconnect()
}

export const layered = (kind: string) => kind in LAYERS

export function fx(node: HTMLElement, kind: string) {
  let layer: HTMLSpanElement | undefined
  let stop: (() => void) | undefined
  const clear = () => {
    stop?.()
    layer?.remove()
    stop = layer = undefined
  }
  const set = (next: string) => {
    if (layer?.dataset.fx === next) return
    clear()
    if (!layered(next)) return
    layer = document.createElement('span')
    layer.className = `fx fx-${next}`
    layer.dataset.fx = next
    layer.ariaHidden = 'true'
    layer.innerHTML = LAYERS[next]
    node.prepend(layer)
    if (next === 'snake') stop = steady(node, layer)
  }
  set(kind)
  return { update: set, destroy: clear }
}

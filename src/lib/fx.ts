const LAYERS: Record<string, string> = {
  snake: '<i></i>',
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
  const sides = [w / 2, h, w, h, w / 2]
  const steps = 64
  let frames = ''
  let last = -Infinity
  for (let k = 0; k <= steps; k++) {
    let s = (k / steps) * 2 * (w + h)
    let side = 0
    while (side < 4 && s > sides[side]) s -= sides[side++]
    const [x, y] = [
      [s, -h / 2],
      [w / 2, s - h / 2],
      [w / 2 - s, h / 2],
      [-w / 2, h / 2 - s],
      [s - w / 2, -h / 2],
    ][side]
    let angle = (Math.atan2(x, -y) * 180) / Math.PI
    while (angle < last) angle += 360
    last = angle
    frames += `${(k / steps) * 100}%{transform:rotate(${(angle - 345).toFixed(2)}deg)}`
  }
  sheet.insertRule(`@keyframes ${name}{${frames}}`)
  return name
}

const steady = (node: HTMLElement, layer: HTMLElement) => {
  const trail = layer.firstElementChild as HTMLElement
  const observer = new ResizeObserver(() => {
    const [w, h] = [Math.round(node.offsetWidth), Math.round(node.offsetHeight)]
    if (w && h) trail.style.animationName = lap(w, h)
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

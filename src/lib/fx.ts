const LAYERS: Record<string, string> = {
  snake: '<i></i>',
  sweep: '<i></i>',
  bar: '<i></i>',
  comet: '<span><i></i></span><span><i></i></span>',
  breathe: '',
}

export const layered = (kind: string) => kind in LAYERS

export function fx(node: HTMLElement, kind: string) {
  let layer: HTMLSpanElement | undefined
  const set = (next: string) => {
    if (layer?.dataset.fx === next) return
    layer?.remove()
    layer = undefined
    if (!layered(next)) return
    layer = document.createElement('span')
    layer.className = `fx fx-${next}`
    layer.dataset.fx = next
    layer.ariaHidden = 'true'
    layer.innerHTML = LAYERS[next]
    node.prepend(layer)
  }
  set(kind)
  return { update: set, destroy: () => layer?.remove() }
}

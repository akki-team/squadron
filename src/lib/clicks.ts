import { invoke } from '@tauri-apps/api/core'

export function links(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest?.('a[href]')
  const href = link?.getAttribute('href')
  if (!href || href.startsWith('#')) return
  event.preventDefault()
  if (/^https?:\/\//.test(href)) invoke('open_link', { url: href })
  else if (/^(\/|file:\/\/)/.test(href)) invoke('open_attachment', { path: decodeURI(href.replace(/^file:\/\//, '')) }).catch(() => {})
}

export function inView(node: HTMLElement, at: { x: number; y: number }) {
  const place = ({ x, y }: { x: number; y: number }) => {
    const [w, h] = [node.offsetWidth, node.offsetHeight]
    node.style.left = `${Math.max(4, x + w > innerWidth - 4 ? x - w : x)}px`
    node.style.top = `${Math.max(4, y + h > innerHeight - 4 ? y - h : y)}px`
  }
  place(at)
  return { update: place }
}

let opened = 0

export function rightClicks(event: PointerEvent) {
  if (event.button !== 2 || event.pointerType === 'touch') return
  const target = event.target as Element
  const native = () => clearTimeout(wait)
  const wait = setTimeout(() => {
    removeEventListener('contextmenu', native, true)
    opened = performance.now()
    const { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = event
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, view: window, button: 2, buttons: 2, clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey }))
  })
  addEventListener('contextmenu', native, { capture: true, once: true })
}

export function lateMenus(event: MouseEvent) {
  if (!event.isTrusted || performance.now() - opened > 1000) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

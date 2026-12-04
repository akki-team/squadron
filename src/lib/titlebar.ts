import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

type Win = { startDragging: () => Promise<void>; doubleClick: () => Promise<unknown> }
type Press = { button: number; detail: number; screenX: number; screenY: number; target: EventTarget | null; preventDefault: () => void }
type Move = { buttons: number; screenX: number; screenY: number }

export function titleDrag(node: EventTarget, win: Win) {
  let from: { x: number; y: number } | null = null
  return {
    down(event: Press) {
      if (event.button !== 0 || event.target !== node) return
      event.preventDefault()
      from = null
      if (event.detail === 2) win.doubleClick().catch(() => {})
      else if (event.detail === 1) from = { x: event.screenX, y: event.screenY }
    },
    move(event: Move) {
      if (!from) return
      if (!(event.buttons & 1)) return void (from = null)
      if (Math.abs(event.screenX - from.x) + Math.abs(event.screenY - from.y) < 3) return
      from = null
      win.startDragging().catch(() => {})
    },
    up() {
      from = null
    },
  }
}

// Dragging only once the mouse moves: on macOS a drag started on mousedown swallows the next click, so double-click never reaches the window.
export function dragRegion(node: HTMLElement) {
  const appWindow = getCurrentWindow()
  const drag = titleDrag(node, { startDragging: () => appWindow.startDragging(), doubleClick: () => invoke('title_bar_double_click') })
  node.addEventListener('mousedown', drag.down)
  window.addEventListener('mousemove', drag.move)
  window.addEventListener('mouseup', drag.up)
  return {
    destroy() {
      node.removeEventListener('mousedown', drag.down)
      window.removeEventListener('mousemove', drag.move)
      window.removeEventListener('mouseup', drag.up)
    },
  }
}

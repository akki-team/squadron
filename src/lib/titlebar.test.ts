import { describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({}) }))

import { titleDrag } from './titlebar'

const setup = () => {
  const node = {} as EventTarget
  const win = { startDragging: vi.fn(async () => {}), doubleClick: vi.fn(async () => {}) }
  const press = (detail: number, target: EventTarget = node, button = 0) => ({ button, detail, screenX: 10, screenY: 10, target, preventDefault: () => {} })
  return { node, win, drag: titleDrag(node, win), press }
}

describe('titleDrag', () => {
  it('runs the double click action without starting a drag', () => {
    const { win, drag, press } = setup()
    drag.down(press(1))
    drag.up()
    drag.down(press(2))
    drag.move({ buttons: 1, screenX: 40, screenY: 10 })
    expect(win.doubleClick).toHaveBeenCalledOnce()
    expect(win.startDragging).not.toHaveBeenCalled()
  })

  it('drags once the pressed mouse moves', () => {
    const { win, drag, press } = setup()
    drag.down(press(1))
    drag.move({ buttons: 1, screenX: 11, screenY: 10 })
    expect(win.startDragging).not.toHaveBeenCalled()
    drag.move({ buttons: 1, screenX: 20, screenY: 10 })
    drag.move({ buttons: 1, screenX: 30, screenY: 10 })
    expect(win.startDragging).toHaveBeenCalledOnce()
  })

  it('ignores moves after release and presses on children or other buttons', () => {
    const { win, drag, press } = setup()
    drag.down(press(1))
    drag.move({ buttons: 0, screenX: 40, screenY: 10 })
    drag.down(press(1, {} as EventTarget))
    drag.move({ buttons: 1, screenX: 40, screenY: 10 })
    drag.down(press(2, {} as EventTarget))
    drag.down(press(2, undefined, 2))
    expect(win.startDragging).not.toHaveBeenCalled()
    expect(win.doubleClick).not.toHaveBeenCalled()
  })
})

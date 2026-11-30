export function drag(event: PointerEvent, width: number, set: (width: number) => void, side: 1 | -1) {
  const handle = event.currentTarget as HTMLElement
  const from = event.clientX
  handle.setPointerCapture(event.pointerId)
  const move = (e: PointerEvent) => (e.buttons ? set(width + side * (e.clientX - from)) : up())
  const up = () => (handle.removeEventListener('pointermove', move), handle.removeEventListener('pointerup', up))
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
}

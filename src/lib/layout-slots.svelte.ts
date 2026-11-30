import { invoke } from '@tauri-apps/api/core'
import { english, locale, t } from './i18n/index.svelte'
import { text } from './extensions'
import { extensionItem, extensionItems, shownLabel } from './extensions.svelte'
import { arrange, movedAmong, slotAt, SLOTS, type Arrangement, type Slot } from './slots'

export const arrangement = $state<Record<string, Arrangement>>({})

let timer = 0
function save() {
  clearTimeout(timer)
  timer = window.setTimeout(() => invoke('set_layout', { layout: $state.snapshot(arrangement) }), 250)
}

export async function loadLayout() {
  Object.assign(arrangement, await invoke<Record<string, Arrangement>>('get_layout'))
}

const known = (slot: Slot) => {
  const ids = SLOTS[slot].items.map(([id]) => id)
  const last = SLOTS[slot].last ?? []
  return [...ids.filter((id) => !last.includes(id)), ...extensionItems(slot).map((i) => i.key), ...last]
}

export const all = (slot: Slot) => arrange(known(slot), arrangement[slot]?.order)

export const hidden = (slot: Slot, id: string) => (arrangement[slot]?.hidden ?? SLOTS[slot].hidden ?? []).includes(id)

export const shown = (slot: Slot) => all(slot).filter((id) => !hidden(slot, id))

const itemOf = (slot: Slot, id: string) => SLOTS[slot].items.find(([i]) => i === id)

const extensionText = (slot: Slot, id: string, tr: typeof t, field: 'label' | 'hint') => {
  if (field === 'label' && extensionItem(slot, id) && shownLabel(id)) return shownLabel(id)!
  const value = extensionItem(slot, id)?.[field]
  return value && text(value, tr === english ? 'en' : locale())
}

export const labelOf = (slot: Slot, id: string, tr = t) => {
  const extension = extensionText(slot, id, tr, 'label')
  if (extension) return extension
  const key = itemOf(slot, id)?.[1]
  return key ? tr(key) : id
}

export function place(slot: Slot, id: string, index: number, among = all(slot)) {
  arrangement[slot] = { ...arrangement[slot], order: movedAmong(all(slot), among, id, index) }
  save()
}

export function toggle(slot: Slot, id: string) {
  if (SLOTS[slot].locked?.includes(id)) return
  const list = arrangement[slot]?.hidden ?? SLOTS[slot].hidden ?? []
  arrangement[slot] = { ...arrangement[slot], hidden: list.includes(id) ? list.filter((h) => h !== id) : [...list, id] }
  save()
}

export function arrangeSlot(slot: Slot, order?: string[] | null, hide?: string[] | null) {
  const items = known(slot)
  const unknown = [...(order ?? []), ...(hide ?? [])].filter((id) => !items.includes(id))
  if (unknown.length) throw new Error(`Unknown items in ${slot}: ${unknown.join(', ')}. Items: ${items.join(', ')}.`)
  const locked = (hide ?? []).filter((id) => SLOTS[slot].locked?.includes(id))
  if (locked.length) throw new Error(`${locked.join(', ')} cannot be hidden.`)
  arrangement[slot] = {
    order: order ? arrange(items, order) : arrangement[slot]?.order,
    hidden: hide ?? arrangement[slot]?.hidden,
  }
  save()
}

export function reset(slot?: Slot) {
  for (const key of slot ? [slot] : Object.keys(arrangement)) delete arrangement[key]
  save()
}

export const detailOf = (slot: Slot, id: string, tr = t) => {
  if (extensionItem(slot, id)) return extensionText(slot, id, tr, 'hint') ?? ''
  const key = itemOf(slot, id)?.[2]
  return key ? tr(key) : ''
}

function swallowClick(node: HTMLElement) {
  const swallow = (e: Event) => e.stopPropagation()
  node.addEventListener('click', swallow, true)
  setTimeout(() => node.removeEventListener('click', swallow, true))
}

function slide(node: HTMLElement, change: () => void) {
  const items = [...node.querySelectorAll<HTMLElement>('[data-item]')]
  const before = new Map(items.map((el) => [el, el.getBoundingClientRect()]))
  change()
  for (const el of items) {
    el.style.transition = 'none'
    el.style.transform = ''
    el.style.opacity = ''
  }
  for (const el of items) {
    const a = before.get(el)!
    const b = el.getBoundingClientRect()
    if (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1) continue
    const line = Math.abs(a.top - b.top) > 4
    if (line) el.style.opacity = '0'
    el.style.transform = `translateX(${line ? (b.left < a.left ? 10 : -10) : a.left - b.left}px)`
    requestAnimationFrame(() => {
      el.style.transition = 'opacity 160ms ease, transform 160ms ease'
      el.style.opacity = ''
      el.style.transform = ''
    })
  }
}

function across(node: HTMLElement, item: HTMLElement, start: PointerEvent, onplace: (id: string, index: number) => void) {
  const items = [...node.querySelectorAll<HTMLElement>('[data-item]')]
  const home = items.map((el) => [el, el.nextSibling] as const)
  const from = items.indexOf(item)
  const others = items.filter((el) => el !== item)
  const shown = () => [...node.querySelectorAll<HTMLElement>('[data-item]')]
  let ghost: HTMLElement | null = null
  let grab = [0, 0]
  let pointer = [start.clientX, start.clientY]
  let settled: number[] | null = null
  let pending = -1
  let timer = 0
  const box = (el: HTMLElement) => {
    const n = (el.offsetParent ?? node).getBoundingClientRect()
    return { left: n.left + el.offsetLeft, top: n.top + el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
  }
  const move = (e: PointerEvent) => {
    if (!e.buttons) return up()
    pointer = [e.clientX, e.clientY]
    if (!ghost) {
      if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 4) return
      const r = item.getBoundingClientRect()
      grab = [start.clientX - r.left, start.clientY - r.top]
      ghost = item.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-item')
      ghost.classList.add('sort-ghost')
      Object.assign(ghost.style, { position: 'fixed', zIndex: '60', margin: '0', pointerEvents: 'none', width: `${r.width}px` })
      node.append(ghost)
      node.setPointerCapture(e.pointerId)
      item.classList.add('sort-slot')
      document.documentElement.style.userSelect = 'none'
      getSelection()?.removeAllRanges()
    }
    ghost.style.left = `${e.clientX - grab[0]}px`
    ghost.style.top = `${e.clientY - grab[1] + 26}px`
    if (settled && Math.hypot(e.clientX - settled[0], e.clientY - settled[1]) < 12) return
    const index = slotAt(others.map(box), e.clientX, e.clientY)
    if (index === pending) return
    pending = index
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      pending = -1
      if (shown().indexOf(item) === index) return
      slide(node, () => node.insertBefore(item, others[index] ?? others.at(-1)!.nextSibling))
      settled = pointer
    }, 80)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    clearTimeout(timer)
    if (!ghost) return
    const to = shown().indexOf(item)
    const r = item.getBoundingClientRect()
    for (const el of items) {
      el.style.transition = ''
      el.style.transform = ''
      el.style.opacity = ''
    }
    for (const [el, next] of [...home].reverse()) node.insertBefore(el, next)
    document.documentElement.style.userSelect = ''
    if (to !== from) onplace(item.dataset.item!, to)
    swallowClick(node)
    const g = ghost
    g.style.transition = 'left 140ms ease, top 140ms ease, transform 140ms ease'
    Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, transform: 'none' })
    setTimeout(() => {
      g.remove()
      item.classList.remove('sort-slot')
    }, 150)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

type Sortable = { enabled: boolean; onplace: (id: string, index: number) => void }

export function sortable(node: HTMLElement, options: Sortable) {
  let opts = options
  function down(event: PointerEvent) {
    const target = event.target as HTMLElement
    const item = target.closest<HTMLElement>('[data-item]')
    if (!opts.enabled || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || !item || !node.contains(item) || target.closest('[data-keep]')) return
    if (getComputedStyle(node).flexWrap === 'wrap') return across(node, item, event, (id, index) => opts.onplace(id, index))
    const items = [...node.querySelectorAll<HTMLElement>('[data-item]')]
    const from = items.indexOf(item)
    const row = getComputedStyle(node).flexDirection.startsWith('row')
    const rects = items.map((el) => el.getBoundingClientRect())
    const lead = (r: DOMRect) => (row ? r.left : r.top)
    const size = (r: DOMRect) => (row ? r.width : r.height)
    const gap = rects.length > 1 ? lead(rects[1]) - lead(rects[0]) - size(rects[0]) : 0
    const offset = size(rects[from]) + gap
    const axis = (px: number) => (px ? `translate${row ? 'X' : 'Y'}(${px}px)` : '')
    const start = row ? event.clientX : event.clientY
    let to = from
    let far = false
    const move = (e: PointerEvent) => {
      if (!e.buttons) return up()
      const delta = (row ? e.clientX : e.clientY) - start
      if (!far) {
        if (Math.abs(delta) <= 4) return
        far = true
        item.setPointerCapture(e.pointerId)
        item.classList.add('dragging')
        document.documentElement.style.userSelect = 'none'
        getSelection()?.removeAllRanges()
        for (const el of items) el.style.transition = el === item ? 'none' : 'transform 160ms ease'
      }
      item.style.transform = axis(delta)
      const center = lead(rects[from]) + size(rects[from]) / 2 + delta
      to = rects.filter((r, k) => k !== from && center > lead(r) + size(r) / 2).length
      items.forEach((el, k) => {
        if (el !== item) el.style.transform = axis(from < to && k > from && k <= to ? -offset : to < from && k >= to && k < from ? offset : 0)
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!far) return
      item.classList.remove('dragging')
      document.documentElement.style.userSelect = ''
      for (const el of items) {
        el.style.transition = 'none'
        el.style.transform = ''
      }
      if (to !== from) opts.onplace(item.dataset.item!, to)
      swallowClick(node)
      requestAnimationFrame(() => items.forEach((el) => (el.style.transition = '')))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const still = (e: DragEvent) => opts.enabled && e.preventDefault()
  node.addEventListener('pointerdown', down)
  node.addEventListener('dragstart', still)
  return {
    update: (next: Sortable) => (opts = next),
    destroy: () => (node.removeEventListener('pointerdown', down), node.removeEventListener('dragstart', still)),
  }
}

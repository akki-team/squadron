import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { tooltips } from './tooltip'

const get = (selector: string) => document.querySelector<HTMLElement>(selector)!
const over = (selector: string) => get(selector).dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
const titles = () => ['#row', '#tag'].map((s) => get(s).getAttribute('title'))
const shown = () => (get('.hover-tip').classList.contains('on') ? get('.hover-tip').textContent : null)

document.body.innerHTML = '<p id="out"></p><button id="row"><span id="name"></span><span id="tag" title="Pull"><i id="icon"></i></span></button>'
tooltips()

beforeEach(() => {
  vi.useFakeTimers()
  get('#row').title = 'Rename'
})
afterEach(() => {
  over('#out')
  vi.useRealTimers()
})

it('leaves no title for the system to show while one inside another is hovered', () => {
  over('#icon')
  vi.advanceTimersByTime(400)
  expect(shown()).toBe('Pull')
  expect(titles()).toEqual([null, null])
  over('#out')
  expect(shown()).toBe(null)
  expect(titles()).toEqual(['Rename', 'Pull'])
})

it('follows the pointer between an element and the one around it', () => {
  over('#icon')
  vi.advanceTimersByTime(400)
  over('#name')
  vi.advanceTimersByTime(400)
  expect(shown()).toBe('Rename')
  over('#tag')
  vi.advanceTimersByTime(400)
  expect(shown()).toBe('Pull')
  expect(titles()).toEqual([null, null])
})

it('keeps a title that changes around the hovered element', async () => {
  over('#icon')
  vi.advanceTimersByTime(400)
  get('#row').title = 'New'
  await Promise.resolve()
  expect(titles()).toEqual([null, null])
  expect(shown()).toBe('Pull')
  over('#out')
  expect(titles()).toEqual(['New', 'Pull'])
})

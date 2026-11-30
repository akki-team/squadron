import { describe, expect, it } from 'vitest'
import { arrange, moved, movedAmong, slotAt } from './slots'

describe('slots', () => {
  it('keeps the saved order, drops unknown items and appends new ones', () => {
    expect(arrange(['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
    expect(arrange(['a', 'b', 'c'], ['c', 'gone', 'a', 'c'])).toEqual(['c', 'a', 'b'])
  })

  it('moves an item to an index among the others', () => {
    expect(moved(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moved(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moved(['a', 'b', 'c'], 'b', 9)).toEqual(['a', 'c', 'b'])
  })

  it('moves an item among the shown ones, keeping the hidden ones in place', () => {
    expect(movedAmong(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'x', 'c', 'b'])
    expect(movedAmong(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'a', 2)).toEqual(['x', 'b', 'c', 'a'])
    expect(movedAmong(['a', 'b', 'x', 'c'], ['a', 'c'], 'c', 0)).toEqual(['c', 'a', 'b', 'x'])
  })

  it('finds the drop index on the nearest line of a wrapped bar', () => {
    const box = (left: number, top: number) => ({ left, top, width: 80, height: 32 })
    const boxes = [box(0, 0), box(84, 0), box(168, 0), box(0, 36), box(84, 36)]
    expect(slotAt(boxes, 10, 10)).toBe(0)
    expect(slotAt(boxes, 150, 10)).toBe(2)
    expect(slotAt(boxes, 400, 10)).toBe(3)
    expect(slotAt(boxes, 100, 50)).toBe(4)
    expect(slotAt(boxes, 400, 60)).toBe(5)
    expect(slotAt([], 0, 0)).toBe(0)
  })
})

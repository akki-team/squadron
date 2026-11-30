import { describe, expect, it } from 'vitest'
import { noticeOf, pinnedOf, totalOf } from './pages'

describe('extension pages', () => {
  it('reads a page notice from what its extension set: waiting first, then its badge', () => {
    expect(noticeOf(undefined)).toBeNull()
    expect(noticeOf({ badge: ' ' })).toBeNull()
    expect(noticeOf({ badge: '3' })).toEqual({ count: 3, label: '3', tone: 'info', detail: '' })
    expect(noticeOf({ badge: 'new' })).toEqual({ count: 1, label: 'new', tone: 'info', detail: '' })
    expect(noticeOf({ badge: '3', waiting: { count: 2, detail: '2 tickets to review' } })).toEqual({ count: 2, label: '2', tone: 'wait', detail: '2 tickets to review' })
    expect(noticeOf({ badge: '3', waiting: { count: 0, detail: '' } })?.tone).toBe('info')
  })

  it('adds the notices up, copper as soon as one waits for the user', () => {
    expect(totalOf([null, null])).toBeNull()
    expect(totalOf([noticeOf({ badge: '3' }), null, noticeOf({ badge: 'new' })])).toMatchObject({ count: 4, tone: 'info' })
    expect(totalOf([noticeOf({ badge: '3' }), noticeOf({ waiting: { count: 2, detail: '' } })])).toMatchObject({ count: 5, label: '5', tone: 'wait' })
  })

  it('keeps the pinned pages in menu order, up to the limit', () => {
    expect(pinnedOf(['a', 'b', 'c', 'd'], ['d', 'a', 'x', 'c'], 2)).toEqual(['a', 'c'])
  })
})

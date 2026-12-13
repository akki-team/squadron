import { describe, expect, it } from 'vitest'
import { copiedFiles, copiedLinks } from './paste'

describe('copiedFiles', () => {
  it('turns file URIs copied from a file manager into paths', () => {
    expect(copiedFiles('file:///home/me/My%20doc.pdf\r\nfile:///tmp/a.png\r\n')).toEqual(['/home/me/My doc.pdf', '/tmp/a.png'])
  })

  it('leaves web links and empty clipboards to the text paste', () => {
    expect(copiedFiles('https://example.com/a.png')).toEqual([])
    expect(copiedFiles('')).toEqual([])
  })
})

describe('copiedLinks', () => {
  it('spots a web link copied from a browser address bar', () => {
    expect(copiedLinks('https://github.com/akki-team/squadron')).toBe(true)
    expect(copiedLinks('# title\r\nhttps://example.com\r\n')).toBe(true)
  })

  it('leaves copied files and unreadable lists to the native paste', () => {
    expect(copiedLinks('file:///tmp/a.png')).toBe(false)
    expect(copiedLinks('copy\nfile:///tmp/a.png')).toBe(false)
    expect(copiedLinks('')).toBe(false)
  })
})

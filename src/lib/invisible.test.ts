import { expect, it } from 'vitest'
import { hiddenCount, marks, plain } from './invisible'

it('replaces bidi and zero-width characters with markers and keeps tabs and newlines', () => {
  const command = 'ls -la​ ./dl\n\t&& ./invoice‮fdp.sh‬'
  expect(marks(command)).toEqual([
    { text: 'ls -la' },
    { mark: 'ZWSP', code: 'U+200B' },
    { text: ' ./dl\n\t&& ./invoice' },
    { mark: 'RLO', code: 'U+202E' },
    { text: 'fdp.sh' },
    { mark: 'PDF', code: 'U+202C' },
  ])
  expect(hiddenCount(command)).toBe(3)
  expect(plain(command)).toBe('ls -la[ZWSP] ./dl\n\t&& ./invoice[RLO]fdp.sh[PDF]')
})

it('names an unlisted character by its code point', () => {
  expect(marks('a⁣b\u{e0041}')).toEqual([{ text: 'a' }, { mark: 'U+2063', code: 'U+2063' }, { text: 'b' }, { mark: 'U+E0041', code: 'U+E0041' }])
  expect(marks('git status')).toEqual([{ text: 'git status' }])
})

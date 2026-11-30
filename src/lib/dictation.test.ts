import { describe, expect, it } from 'vitest'
import { corrected, learned, promptFor } from './dictation'

describe('dictation', () => {
  it('keeps the last words when the prompt is too long', () => {
    expect(promptFor(['squadron', 'main'], ['clippy'])).toBe('squadron, main, clippy.')
    expect(promptFor(['a'.repeat(30), 'b'.repeat(30)], ['clippy'], 15)).toBe(`${'b'.repeat(30)}, clippy.`)
    expect(promptFor([], [])).toBe('')
  })

  it('replaces what Whisper heard with the fixed spelling', () => {
    const words = [
      { text: 'clippy', heard: 'clipy' },
      { text: 'Tauri', heard: '' },
    ]
    expect(corrected('lance cargo Clipy puis clipy-check', words)).toBe('lance cargo clippy puis clipy-check')
  })

  it('learns a fix once per spelling', () => {
    const first = learned([], 'clipy', 'clippy')
    expect(first).toEqual([{ text: 'clippy', heard: 'clipy' }])
    expect(learned(first, 'clippy', 'clippy')).toEqual(first)
    expect(learned([{ text: 'Akki', heard: '' }], 'aki', 'Akki')).toEqual([{ text: 'Akki', heard: 'aki' }])
    expect(learned([{ text: 'PR', heard: 'pair' }], "l'APR", 'PR')).toEqual([
      { text: 'PR', heard: 'pair' },
      { text: 'PR', heard: "l'APR" },
    ])
    expect(learned([{ text: 'PRs', heard: 'pair' }], 'pair', 'PR')).toEqual([{ text: 'PR', heard: 'pair' }])
  })
})

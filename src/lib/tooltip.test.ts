import { describe, expect, it } from 'vitest'
import { split } from './tooltip'

describe('split', () => {
  it('pulls a trailing shortcut out of the text', () => {
    expect(split('Previous comment (Shift N)')).toEqual({ text: 'Previous comment', key: 'Shift N' })
    expect(split('Interrompre (Échap)')).toEqual({ text: 'Interrompre', key: 'Échap' })
    expect(split('Kanban (⌘ K)')).toEqual({ text: 'Kanban', key: '⌘ K' })
  })

  it('leaves other parentheses alone', () => {
    expect(split('Retry (3 left)')).toEqual({ text: 'Retry (3 left)', key: '' })
    expect(split('Shift N')).toEqual({ text: 'Shift N', key: '' })
  })
})

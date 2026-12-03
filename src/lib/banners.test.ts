import { describe, expect, it } from 'vitest'
import { orderBanners, placed, rolls, say, when, type Banner } from './banners'

const at = (extension: string, since: number, tone: Banner['tone'] = 'info', expires?: number): Banner => ({ extension, text: extension, tone, since, expires })

describe('banners', () => {
  it('puts urgent banners first, then the most recent, and drops expired ones', () => {
    const list = [at('jira', 1), at('gmail', 3), at('calendar', 2, 'urgent'), at('old', 4, 'info', 10)]
    expect(orderBanners(list, 20_000).map((b) => b.extension)).toEqual(['calendar', 'gmail', 'jira'])
  })

  it('rolls only between several banners, never away from an urgent one', () => {
    expect(rolls(at('jira', 1), 2)).toBe(true)
    expect(rolls(at('jira', 1), 1)).toBe(false)
    expect(rolls(at('calendar', 1, 'urgent'), 2)).toBe(false)
  })

  it('keeps the place of a replaced banner unless it turns urgent', () => {
    const list = [at('calendar', 1), at('jira', 2)]
    expect(placed(list, { extension: 'calendar', text: 'later' }, 9).find((b) => b.extension === 'calendar')?.since).toBe(1)
    expect(placed(list, { extension: 'calendar', text: 'now', tone: 'urgent' }, 9).find((b) => b.extension === 'calendar')?.since).toBe(9)
  })

  it('says the time to a meeting and picks the language', () => {
    expect(when(1000, 1000_000 - 5 * 60_000)).toEqual({ key: 'in', minutes: 5 })
    expect(when(1000, 1000_020)).toEqual({ key: 'now', minutes: 0 })
    expect(when(1000, 1000_000 + 3 * 60_000)).toEqual({ key: 'ago', minutes: 3 })
    expect(say({ en: 'Join', fr: 'Rejoindre' }, 'fr')).toBe('Rejoindre')
    expect(say({ en: 'Join' }, 'fr')).toBe('Join')
    expect(say('Ignore', 'fr')).toBe('Ignore')
  })
})

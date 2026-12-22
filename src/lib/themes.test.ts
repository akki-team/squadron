import { describe, expect, it } from 'vitest'
import { contrast, fromHsv, hexOf, rgba, toHsv } from './color'
import { PARTS } from './themeParts'
import { baseVars, CORAL, CUIVRE, detached, mainOf, OWN_THEME, ownTheme, ownVars, themeVars, type OwnTheme } from './themes'

const neon = { bg: '#110d21', text: '#e9e6ff', accent: '#ff3ea5', ok: '#22e6f2', done: '#7dffb0', err: '#ff7a5c' }

describe('colors', () => {
  it('reads every notation a theme may use', () => {
    expect(hexOf('#ABC')).toBe('#aabbcc')
    expect(rgba('#11223380')[3]).toBeCloseTo(0.5, 1)
    expect(hexOf('rgba(12, 9, 8, 0.74)')).toBe('#0c0908')
    expect(hexOf('hsl(120, 100%, 50%)')).toBe('#00ff00')
    expect(hexOf('hsl(20 69% 62%)')).toBe('#e1885b')
  })

  it('goes through hue, saturation and value without losing the color', () => {
    for (const color of [...Object.values(neon), '#000000', '#ffffff', '#808080']) expect(fromHsv(toHsv(color))).toBe(color)
  })

  it('measures contrast', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21)
  })
})

describe('themes', () => {
  it('reads Cuivre from app.css', () => {
    expect(CUIVRE).toMatchObject({ 'bg-main': '#1c1816', accent: '#e08a5b', recording: '#e08a5b', overlay: 'rgba(12, 9, 8, 0.74)' })
    expect(CUIVRE.sans).toBeUndefined()
  })

  it('lets recording follow the accent of the theme', () => {
    expect(baseVars(CORAL).recording).toBe(CORAL.accent)
  })

  it('keeps the start theme as long as no main color moves', () => {
    for (const base of [CUIVRE, baseVars(CORAL)]) expect(themeVars({ keys: mainOf(base), over: {} }, base)).toEqual(base)
  })

  it('moves only the shades of the main color that changed', () => {
    const vars = themeVars({ keys: { ...mainOf(CUIVRE), ok: '#22e6f2' }, over: {} }, CUIVRE)
    expect(vars).toMatchObject({ ok: '#22e6f2', 'sub-running': '#22e6f2', accent: CUIVRE.accent, 'surface-1': CUIVRE['surface-1'], done: CUIVRE.done })
  })

  it('puts a color set by hand above its shade', () => {
    expect(themeVars({ keys: neon, over: { 'wait-bg': '#123456' } }, CUIVRE)['wait-bg']).toBe('#123456')
  })

  it('saves only what differs from Cuivre and gives it back whole', () => {
    expect(ownVars(CUIVRE)).toEqual({})
    const vars = themeVars({ keys: neon, over: {} }, CUIVRE)
    expect(ownVars(vars).recording).toBeUndefined()
    expect(ownVars(vars).jira).toBeUndefined()
    expect(baseVars(ownVars(vars))).toEqual(vars)
    const quiet = { ...vars, recording: CUIVRE.recording }
    expect(baseVars(ownVars(quiet))).toEqual(quiet)
  })

  it('looks the same once its start theme is gone', () => {
    const base = baseVars({ 'bg-main': '#0a0a2a', accent: '#4fa3e0', jira: '#ff0000' })
    const theme: OwnTheme = { id: 'a', name: 'A', base: 'gone', keys: { ...mainOf(base), done: '#7dffb0' }, over: {}, vars: {} }
    const before = themeVars(theme, base)
    const alone = detached({ ...theme, vars: ownVars(before) })
    expect(alone.base).toBe('')
    expect(themeVars(alone, CUIVRE)).toEqual(before)
  })

  it('finds an own theme by its setting only', () => {
    const themes = [{ id: 'coral', name: 'Mine', base: '', keys: neon, over: {}, vars: {} }]
    expect(ownTheme(themes, 'coral')).toBeUndefined()
    expect(ownTheme(themes, `${OWN_THEME}coral`)?.name).toBe('Mine')
  })

  it('lists every color of app.css in the editor, once per component', () => {
    const parts = PARTS.flatMap((g) => g.parts)
    const listed = new Set(parts.flatMap((p) => p.colors.flatMap(([, token, behind]) => (behind ? [token, behind] : [token]))))
    expect(Object.keys(CUIVRE).filter((name) => !listed.has(name))).toEqual(['merged-text'])
    expect([...listed].filter((name) => !CUIVRE[name])).toEqual([])
    for (const part of parts) expect(new Set(part.colors.map(([, token]) => token)).size).toBe(part.colors.length)
    expect(new Set(parts.map((p) => p.id)).size).toBe(parts.length)
  })
})

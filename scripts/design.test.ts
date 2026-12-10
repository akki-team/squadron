import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')
const design = read('DESIGN.md')
const css = read('src/app.css')
const sources = readdirSync('src/lib', { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.(svelte|ts)$/.test(f) && !f.endsWith('.test.ts') && !f.startsWith('i18n'))
  .map((f) => [f, read(`src/lib/${f}`)] as const)
const root = css.slice(css.indexOf(':root'), css.indexOf('\n}', css.indexOf(':root')))
const tokens = new Set(root.match(/--[a-z0-9-]+(?=:)/g))
const values = new Set(root.match(/#[0-9a-f]{3,6}\b/gi)?.map((h) => h.toLowerCase()))
const copied = new Set([
  'M10 3h11v11',
  'M12 11v5M12 8h.01',
  'M12 16V4M7 9l5-5 5 5M5 20h14',
  'M12 19V5M6 11l6-6 6 6',
  'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  'M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z',
  'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  'M12 3l9 16H3zM12 10v4M12 17h.01',
  'M12 5v14M5 12h14',
  'M12 5v14M6 13l6 6 6-6',
  'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  'M15 6l-6 6 6 6',
  'M16 16l4.5 4.5',
  'M18 6L6 18M6 6l12 12',
  'M19 12H5M11 18l-6-6 6-6',
  'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  'M20 20l-4-4',
  'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  'M4 12l5 5L20 6',
  'M4 17l6-6-6-6M12 19h8',
  'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  'M5 11a7 7 0 0 0 14 0M12 18v3',
  'M5 12.5l4.5 4.5L19 7',
  'M5 12.5l4.5 4.5L19 7.5',
  'M5 5l14 14M19 5 5 19',
  'M5 5l14 14M19 5L5 19',
  'M6 15l6-6 6 6',
  'M6 6l12 12M18 6L6 18',
  'M6 7v10M6 12h10',
  'M6 8v8M18 16V9a3 3 0 0 0-3-3h-4M13 3l-3 3 3 3',
  'M6 9l6 6 6-6',
  'M7 17L17 7M8 7h9v9',
  'M7 7l10 10M17 7L7 17',
  'M8 9l4-4 4 4M16 15l-4 4-4-4',
  'M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3',
  'M9 4h6l-1 6 4 4H6l4-4zM12 14v6',
  'M9 6l6 6-6 6',
  'm20 20-3.5-3.5',
])
const glyphs = new Map<string, Set<string>>()
for (const [file, text] of sources.filter(([f]) => f.endsWith('.svelte')))
  for (const svg of text.match(/<svg[^>]*>[\s\S]*?<\/svg>/g) ?? [])
    for (const [, d] of svg.matchAll(/\sd="([^"{]+)"/g)) glyphs.set(d.trim(), (glyphs.get(d.trim()) ?? new Set()).add(file))
const shared = [...glyphs].filter(([, files]) => files.size > 1)
const hex = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi

describe('DESIGN.md', () => {
  it('documents every token of app.css', () => {
    expect([...tokens].filter((t) => !new RegExp(`${t}(?![a-z0-9-])`).test(design))).toEqual([])
  })

  it('names only tokens that exist', () => {
    expect([...new Set(design.match(/--[a-z][a-z0-9-]*[a-z0-9](?![a-z0-9*-])/g))].filter((t) => !tokens.has(t) && t !== '--project')).toEqual([])
  })

  it('lists every hard-coded color of the components', () => {
    const known = design.toLowerCase()
    const stray = sources.flatMap(([file, text]) =>
      (text.match(hex) ?? []).map((h) => h.toLowerCase()).filter((h) => !values.has(h) && !known.includes(h)).map((h) => `${file} ${h}`),
    )
    expect(stray).toEqual([])
  })

  it('draws each glyph in one component only', () => {
    expect(shared.filter(([d]) => !copied.has(d)).map(([d, files]) => `${d} in ${[...files].join(', ')}`)).toEqual([])
  })

  it('drops from the copied list every glyph no longer copied', () => {
    expect([...copied].filter((d) => !shared.some(([s]) => s === d))).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { dominant, filled, flaggedAbove, logoFor, nameFor, tabItems, tabLogo } from './grouptabs'
import type { Group, Project } from './projects.svelte'

const group = (id: string, parent = '', more: Partial<Group> = {}): Group => ({ id, name: id, parent, ...more })
const project = (name: string, g = '') => ({ name, path: `/p/${name}`, group: g }) as Project

const groups = [
  group('symfony'),
  group('sylius', 'symfony', { tab: true, icon: 'cart', label: 'top' }),
  group('plugins', 'sylius', { color: '#FACC15' }),
  group('api', 'symfony', { tab: true }),
  group('squadron', '', { tab: true, image: 'data:image/png;base64,x' }),
]
const shop = project('shop', 'sylius')
const stripe = project('stripe', 'plugins')
const gateway = project('gateway', 'api')
const loose = project('dotfiles')

const shape = (items: ReturnType<typeof tabItems>) => items.map((i) => (i.kind === 'group' ? `${i.group.id}:${i.projects.map((p) => p.name).join('+')}` : i.project.name))

describe('tabItems', () => {
  it('groups two open projects of a flagged group into one tab, at the place of the first', () => {
    expect(shape(tabItems(groups, [loose, shop, gateway, stripe]))).toEqual(['dotfiles', 'sylius:shop+stripe', 'gateway'])
  })

  it('keeps a lone project of a flagged group as a plain tab', () => {
    expect(shape(tabItems(groups, [shop, gateway]))).toEqual(['shop', 'gateway'])
  })

  it('lets the topmost flagged ancestor take its subgroups', () => {
    const all = groups.map((g) => (g.id === 'symfony' ? { ...g, tab: true } : g))
    expect(shape(tabItems(all, [shop, gateway]))).toEqual(['symfony:shop+gateway'])
    expect(flaggedAbove(all, 'sylius')?.id).toBe('symfony')
  })

  it('gives a project its own tab next to the one of its group', () => {
    const admin = project('admin', 'sylius')
    const own = { ...stripe, own_tab: true }
    expect(shape(tabItems(groups, [own, shop, admin]))).toEqual(['stripe', 'sylius:shop+admin'])
    expect(shape(tabItems(groups, [own, shop]))).toEqual(['stripe', 'shop'])
  })

  it('leaves projects of groups without the flag alone', () => {
    const off = groups.map((g) => ({ ...g, tab: false }))
    expect(shape(tabItems(off, [shop, stripe]))).toEqual(['shop', 'stripe'])
  })
})

describe('logoFor and nameFor', () => {
  const sylius = groups[1]
  it('takes the lowest group with a logo, then with a color', () => {
    expect(logoFor(groups, sylius, stripe).id).toBe('sylius')
    const plugins = groups.map((g) => (g.id === 'plugins' ? { ...g, icon: 'box' } : g))
    expect(logoFor(plugins, plugins[1], stripe).id).toBe('plugins')
    expect(logoFor(groups, groups[3], gateway).id).toBe('api')
  })

  it('names the top group, the lowest group or nothing', () => {
    expect(nameFor(groups, sylius, stripe)).toBe('symfony')
    expect(nameFor(groups, { ...sylius, label: 'low' }, stripe)).toBe('plugins')
    expect(nameFor(groups, { ...sylius, label: '' }, stripe)).toBe('')
  })
})

describe('dominant', () => {
  it('finds the main saturated color and ignores transparent and grey pixels', () => {
    const px = (r: number, g: number, b: number, a = 255) => [r, g, b, a]
    const data = new Uint8ClampedArray([...px(0, 200, 0), ...px(0, 210, 0), ...px(120, 120, 120), ...px(255, 0, 0, 0)])
    expect(dominant(data)).toBe('#00CD00')
    expect(dominant(new Uint8ClampedArray(px(0, 0, 0, 0)))).toBe('#A8A29E')
  })
})

describe('filled', () => {
  it('sees an image whose edges are opaque as having its own background', () => {
    const image = (inner: number) => {
      const data = new Uint8ClampedArray(32 * 32 * 4)
      for (let y = 2; y < 30; y++) for (let x = 2; x < 30; x++) data[(y * 32 + x) * 4 + 3] = inner
      return data
    }
    expect(filled(image(255), 32)).toBe(true)
    expect(filled(image(0), 32)).toBe(false)
  })
})

describe('tabLogo', () => {
  it('shows the project logo with the group logo in the corner', () => {
    const own = { ...stripe, icon: 'bolt', color: '#E8742C' }
    expect(tabLogo(groups, groups[1], own)).toEqual({ tile: own, corner: groups[1], color: '#E8742C' })
  })

  it('falls back to the group logo alone when the project has none', () => {
    expect(tabLogo(groups, groups[1], shop)).toEqual({ tile: groups[1], corner: null, color: undefined })
  })

  it('leaves the corner empty when no group has a logo or a color', () => {
    const own = { ...gateway, image: 'data:image/png;base64,y' }
    expect(tabLogo(groups, groups[3], own).corner).toBeNull()
  })
})

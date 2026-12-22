import { groupOf } from './groups'
import type { Group, Project } from './projects.svelte'

export const GROUP_ICONS: Record<string, string> = {
  rocket: '<path d="M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 2h3l2.7 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  home: '<path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  flask: '<path d="M9 3h6M10 3v6L4 19a2 2 0 0 0 1.7 3h12.6a2 2 0 0 0 1.7-3L14 9V3"/><path d="M7 15h10"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
}

export type TabItem = { kind: 'project'; project: Project } | { kind: 'group'; group: Group; projects: Project[] }

export function chain(groups: Group[], id: string): Group[] {
  const out: Group[] = []
  let at = groups.find((g) => g.id === id)
  while (at && out.length <= groups.length) {
    out.unshift(at)
    at = groups.find((g) => g.id === at!.parent)
  }
  return out
}

export const owner = (groups: Group[], project: Project) => chain(groups, groupOf(groups, project)).find((g) => g.tab)

export const tabGroup = (groups: Group[], project: Project) => (project.own_tab ? undefined : owner(groups, project))

export const flaggedAbove = (groups: Group[], id: string) => chain(groups, id).slice(0, -1).find((g) => g.tab)

export function tabItems(groups: Group[], tabs: Project[]): TabItem[] {
  const members = new Map<string, Project[]>()
  for (const project of tabs) {
    const group = tabGroup(groups, project)
    if (group) members.set(group.id, [...(members.get(group.id) ?? []), project])
  }
  const out: TabItem[] = []
  for (const project of tabs) {
    const group = tabGroup(groups, project)
    const list = group ? members.get(group.id)! : []
    if (list.length < 2) out.push({ kind: 'project', project })
    else if (list[0] === project) out.push({ kind: 'group', group: group!, projects: list })
  }
  return out
}

const hasLogo = (g: Group) => !!(g.image || g.icon)

export function logoFor(groups: Group[], group: Group, project?: Project): Group {
  const path = project ? chain(groups, groupOf(groups, project)).filter((g) => chain(groups, g.id).includes(group)).reverse() : [group]
  return path.find(hasLogo) ?? path.find((g) => g.color) ?? group
}

export function tabLogo(groups: Group[], group: Group, project: Project) {
  const logo = logoFor(groups, group, project)
  if (!project.image && !project.icon) return { tile: logo, corner: null, color: logo.color }
  return { tile: project, corner: hasLogo(logo) || logo.color ? logo : null, color: project.color || logo.color }
}

export function nameFor(groups: Group[], group: Group, project?: Project) {
  if (group.label === 'top') return chain(groups, group.id)[0]?.name ?? group.name
  if (group.label === 'low') return (project && chain(groups, groupOf(groups, project)).at(-1)?.name) || group.name
  return ''
}

export function initials(name: string) {
  const words = name.split(/[\s_-]+/).filter(Boolean)
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase()
}

export function dominant(data: Uint8ClampedArray) {
  const buckets: Record<number, number[]> = {}
  const all = [0, 0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    const hi = Math.max(r, g, b)
    const lo = Math.min(r, g, b)
    all[0] += r
    all[1] += g
    all[2] += b
    all[3]++
    const sat = hi ? (hi - lo) / hi : 0
    if (sat < 0.25 || hi < 50) continue
    const hue = hi === r ? ((g - b) / (hi - lo) + 6) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4
    const weight = sat * (hi / 255)
    const bucket = (buckets[Math.round(hue * 2) % 12] ??= [0, 0, 0, 0])
    bucket[0] += r * weight
    bucket[1] += g * weight
    bucket[2] += b * weight
    bucket[3] += weight
  }
  const best = Object.values(buckets).sort((a, b) => b[3] - a[3])[0] ?? all
  if (!best[3]) return '#A8A29E'
  return '#' + best.slice(0, 3).map((v) => Math.round(v / best[3]).toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function readImage(file: File | string): Promise<{ image: string; color: string }> {
  return new Promise((done, fail) => {
    const url = typeof file === 'string' ? file : URL.createObjectURL(file)
    const free = () => typeof file !== 'string' && URL.revokeObjectURL(url)
    const img = new Image()
    img.onerror = () => (free(), fail(new Error('unreadable image')))
    img.onload = () => {
      free()
      const size = 64
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      const scale = Math.min(size / img.width, size / img.height)
      const w = img.width * scale
      const h = img.height * scale
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
      done({ image: canvas.toDataURL('image/png'), color: dominant(ctx.getImageData(0, 0, size, size).data) })
    }
    img.src = url
  })
}

export function filled(data: Uint8ClampedArray, size: number) {
  const mid = Math.floor(size / 2)
  const inset = Math.round(size / 16)
  return [
    [mid, inset],
    [mid, size - 1 - inset],
    [inset, mid],
    [size - 1 - inset, mid],
  ].every(([x, y]) => data[(y * size + x) * 4 + 3] >= 250)
}

export function hasBackground(src: string): Promise<boolean> {
  return new Promise((done) => {
    const img = new Image()
    img.onerror = () => done(false)
    img.onload = () => {
      const size = 64
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, size, size)
      done(filled(ctx.getImageData(0, 0, size, size).data, size))
    }
    img.src = src
  })
}

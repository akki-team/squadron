export type Word = { text: string; heard: string }

export type DictationConfig = {
  engine: 'local' | 'server'
  server_url: string
  server_model: string
  input: string
  words: Word[]
  project_words: Record<string, Word[]>
}

export type Status = { bytes: number; ready: boolean; available: boolean; date: string | null }

export type Newer = { from: string; date: string; bytes: number }

export type Where = 'project' | 'all'

export const BUDGET = 224

export const LEVELS = 24

export const tokens = (text: string) => Math.ceil(text.length / 3)

export function promptFor(hints: string[], words: string[], budget = BUDGET) {
  const all = [...new Set([...hints, ...words].map((w) => w.trim()).filter(Boolean))]
  while (all.length && tokens(all.join(', ') + '.') > budget) all.shift()
  return all.length ? all.join(', ') + '.' : ''
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function corrected(text: string, words: Word[]) {
  return words
    .filter((w) => w.heard && w.heard !== w.text)
    .reduce((out, w) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}_-])${escape(w.heard)}(?![\\p{L}\\p{N}_-])`, 'giu'), w.text), text)
}

export function typed(shown: string, goal: string, ms: number, carry = 0): [string, number] {
  let same = 0
  while (same < shown.length && same < goal.length && shown[same] === goal[same]) same++
  if (same < shown.length) return [shown.slice(0, Math.max(same, shown.length - Math.max(1, Math.round(ms * 0.12)))), 0]
  if (shown === goal) return [goal, 0]
  const budget = carry + ms * Math.max(0.03, (goal.length - shown.length) / 600)
  const n = Math.floor(budget)
  return [goal.slice(0, shown.length + n), budget - n]
}

export function learned(list: Word[], heard: string, fixed: string): Word[] {
  const from = heard !== fixed ? heard : ''
  const same = list.find((w) => (from ? w.heard === from : w.text === fixed)) ?? list.find((w) => w.text === fixed && !w.heard)
  if (!same) return [...list, { text: fixed, heard: from }]
  return list.map((w) => (w === same ? { text: fixed, heard: from || w.heard } : w))
}

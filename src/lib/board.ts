import { changedFiles } from './diff'
import type { Key } from './i18n/index.svelte'
import { calls, tucked, type Agent, type Options } from './stream'

export type Column = 'todo' | 'progress' | 'review' | 'done'

export type Card = { id: string; key: string; title: string; prompt: string; goal?: string; files?: string[]; column: Column; agent: string | null; auto?: Column | null; parent?: string | null }

export type Mirror = Pick<Agent, 'id' | 'project' | 'name' | 'status' | 'attention' | 'goal' | 'held'> & { detail: string; done: number; total: number; add: number; del: number }

export type Actions = {
  cards(path: string, cards: Card[]): void
  start(path: string, card: string, name: string, options: Options, text: string, goal: string, worktree: string | null, files: string[]): void
  show(agent: string): void
  diff(agent: string): void
  archive(agents: string[]): void
}

export const COLUMNS: [Column, Key][] = [
  ['todo', 'board.columnTodo'],
  ['progress', 'board.columnProgress'],
  ['review', 'board.columnReview'],
  ['done', 'board.columnDone'],
]

export const boardStatus = (a: Agent): Mirror['status'] => (tucked(a) ? 'done' : a.status)

export function lineCounts(a: Agent) {
  const files = changedFiles(calls(a))
  return { add: files.reduce((n, f) => n + f.add, 0), del: files.reduce((n, f) => n + f.del, 0) }
}

export function mirror(a: Agent, detail: string, shelved = false): Mirror {
  return {
    id: a.id,
    project: a.project,
    name: a.name,
    status: boardStatus(a),
    attention: a.attention,
    goal: a.goal,
    held: a.held && !tucked(a),
    detail,
    done: a.tasks.filter((t) => t.status === 'completed').length,
    total: a.tasks.length,
    ...(shelved ? (a.lines ?? { add: 0, del: 0 }) : lineCounts(a)),
  }
}

export const stage = (agent: Pick<Mirror, 'status'>): Column => (agent.status === 'done' ? 'review' : 'progress')

export function follow(card: Card, agent?: Pick<Mirror, 'status'>): Card {
  if (card.column === 'done' || !agent) return card
  const now = stage(agent)
  return card.auto === now ? card : { ...card, column: now, auto: now }
}

export function moveCard(cards: Card[], id: string, column: Column, before: string | null = null) {
  const card = cards.find((c) => c.id === id)
  if (!card) return cards
  if (before === id) return cards.map((c) => (c.id === id ? { ...c, column } : c))
  const rest = cards.filter((c) => c.id !== id)
  const at = rest.findIndex((c) => c.id === before)
  rest.splice(at < 0 ? rest.length : at, 0, { ...card, column })
  return rest
}

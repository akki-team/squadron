import type { Pull } from './pulls.svelte'

export type Known = { pull: Pull | null; mark: string; at: number }

export const markOf = (pull: Pull | null | undefined) =>
  pull ? [pull.state, pull.head, pull.updated, pull.approvals, pull.comments, pull.changes_requested, pull.draft, pull.title].join('|') : ''

export function stale(before: Known | undefined, listed: Pull | null | undefined, now: number) {
  if (!before) return true
  if (listed === undefined) return now - before.at >= 60_000
  if (before.mark !== markOf(listed)) return true
  return listed ? before.pull?.checks === 'pending' : before.pull?.state === 'open'
}

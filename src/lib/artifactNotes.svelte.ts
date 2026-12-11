import type { Batch, Note } from './BrowserNotes.svelte'

type Saved = { drafts: Note[]; sent: Batch[] }

const KEY = 'squadron.artifact-notes'
const KEEP = 50

let stored: Record<string, Saved> = {}
try {
  stored = JSON.parse(localStorage.getItem(KEY) ?? '{}')
} catch {}

const all = $state<Record<string, Saved>>(stored)

export function notesOf(agent: string, artifact: string) {
  const key = `${agent}/${artifact}`
  all[key] ??= { drafts: [], sent: [] }
  return all[key]
}

export function saveNotes() {
  const kept = Object.entries($state.snapshot(all))
    .filter(([, s]) => s.drafts.length || s.sent.length)
    .map(([key, s]) => [key, { drafts: s.drafts, sent: s.sent.slice(0, KEEP) }])
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {}
}

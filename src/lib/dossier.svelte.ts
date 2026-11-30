import { invoke } from '@tauri-apps/api/core'
import { arm, find, persist, send } from './agents.svelte'
import type { Card } from './board'
import { workdir, type Agent, type Comment } from './stream'

export type Dossier = {
  summary: string
  state: { text: string; status: string }[]
  decisions: { text: string; by: string }[]
  files: { path: string; role: string }[]
  next: string[]
  written: number
}

export const dossiers = $state<Record<string, Dossier | null>>({})
export const writing = $state<Record<string, boolean>>({})
export const failed = $state<Record<string, string>>({})

export async function loadDossier(card: string) {
  if (!(card in dossiers)) dossiers[card] = await invoke<Dossier | null>('read_dossier', { card }).catch(() => null)
  return dossiers[card]
}

export const taskText = (card: Card) => [card.title, card.goal && `Done when: ${card.goal}`, card.prompt].filter(Boolean).join('\n\n')

export async function writeDossier(path: string, card: Card) {
  const agent = card.agent ? find(card.agent) : undefined
  if (!agent?.sessionId || writing[card.id]) return loadDossier(card.id)
  writing[card.id] = true
  delete failed[card.id]
  try {
    dossiers[card.id] = await invoke<Dossier | null>('write_dossier', { card: card.id, task: taskText(card), project: path, cwd: workdir(agent), session: agent.sessionId })
  } catch (e) {
    failed[card.id] = String(e)
  } finally {
    delete writing[card.id]
  }
  return dossiers[card.id] ?? null
}

export function briefing(card: Card, dossier: Dossier) {
  const list = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.join('\n')}` : '')
  return [
    `You continue the Kanban task "${card.title}" in a fresh session: the earlier conversation is not sent to you again. Its dossier below was written from it. Trust it, read the files it names when you need them, and do not redo what is done.`,
    `# Task\n${taskText(card)}`,
    `# Dossier\nWhere it stands: ${dossier.summary}`,
    list('State:', dossier.state.map((i) => `- [${i.status}] ${i.text}`)),
    list('Decisions:', dossier.decisions.map((d) => `- (${d.by}) ${d.text}`)),
    list('Files:', dossier.files.map((f) => `- ${f.path}: ${f.role}`)),
    list('Next:', dossier.next.map((n, i) => `${i + 1}. ${n}`)),
    '# The user now says',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function resumeFromTask(agent: Agent, card: Card, path: string, text: string, comments: Comment[], files: string[]) {
  const dossier = await writeDossier(path, card)
  if (!dossier) return false
  await invoke('rewind_agent', { id: agent.id, at: null })
  agent.sessionId = null
  agent.forkOf = null
  agent.forkAt = null
  agent.entries.push({ kind: 'fresh', at: Date.now(), tokens: agent.tokens, card: card.id })
  agent.tokens = 0
  if (agent.goal && agent.goal.state !== 'met' && agent.goal.state !== 'cleared') agent.goal.state = 'planned'
  persist(agent)
  await send(agent.id, text, comments, files, '', '', briefing(card, dossier))
  await arm(agent)
  return true
}

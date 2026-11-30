import { invoke } from '@tauri-apps/api/core'
import { find } from './agents.svelte'
import type { Card } from './board'
import { workdir } from './stream'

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

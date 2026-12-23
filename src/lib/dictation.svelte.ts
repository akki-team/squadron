import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { corrected, learned, LEVELS, type DictationConfig, type Newer, type Status, type Where, type Word } from './dictation'
import { errorText, t } from './i18n/index.svelte'
import { saveSettings, settings } from './settings.svelte'

type Phase = 'idle' | 'need' | 'download' | 'rec' | 'busy'

type Note = { fixed: string; where: Where; undo: () => void }

type Sink = { show: (done: string, partial: string) => void; drop: () => void }

export const wordsFor = (project: string) => [...settings.dictation.words, ...(settings.dictation.project_words[project] ?? [])]

export const dictation = $state({
  phase: 'idle' as Phase,
  levels: [] as number[],
  heard: false,
  since: 0,
  now: 0,
  download: null as null | { done: number; total: number },
  model: null as Status | null,
  error: '',
  note: null as Note | null,
  newer: null as Newer | null,
  updating: null as null | 'busy' | 'done' | 'error',
  updateError: '',
})

let ticking: ReturnType<typeof setInterval> | undefined
let starting: Promise<void> | null = null
let noting: ReturnType<typeof setTimeout> | undefined
let sink: Sink | null = null

listen<number>('dictation-level', ({ payload }) => {
  if (dictation.phase !== 'rec') return
  if (!dictation.heard) {
    if (payload <= 0) return
    dictation.heard = true
    dictation.since = dictation.now = Date.now()
  }
  dictation.levels = [...dictation.levels, payload].slice(-LEVELS)
})

listen<{ done: string; partial: string }>('dictation-live', ({ payload }) => {
  if (dictation.phase === 'rec') sink?.show(payload.done, payload.partial)
})

listen<{ done: number; total: number }>('dictation-download', ({ payload }) => {
  if (dictation.download) dictation.download = payload
})

export async function loadModel() {
  dictation.model = await invoke<Status>('dictation_model')
}

async function save(patch: Partial<DictationConfig>) {
  await saveSettings({ ...$state.snapshot(settings), dictation: { ...$state.snapshot(settings.dictation), ...patch } })
}

export const setDictation = (patch: Partial<DictationConfig>) => save(patch).catch((e) => (dictation.error = errorText(e)))

export function start(to?: Sink) {
  if (dictation.phase !== 'idle' && dictation.phase !== 'need') return
  sink = to ?? null
  dictation.error = ''
  clearNote()
  starting = invoke('dictation_start')
    .then(() => {
      dictation.phase = 'rec'
      dictation.heard = false
      dictation.since = dictation.now = Date.now()
      dictation.levels = []
      clearInterval(ticking)
      ticking = setInterval(() => (dictation.now = Date.now()), 250)
    })
    .catch(async (e) => {
      if (e === 'missing-model') {
        dictation.phase = 'need'
        await loadModel().catch(() => {})
      } else dictation.error = errorText(e)
    })
    .finally(() => (starting = null))
}

export async function stop(prompt: string, words: Word[], insert: (text: string) => void) {
  if (starting) await starting
  if (dictation.phase !== 'rec') return
  clearInterval(ticking)
  dictation.phase = 'busy'
  try {
    const text = await invoke<string>('dictation_stop', { prompt })
    if (dictation.phase !== 'busy') return
    if (text) insert(corrected(text, words))
    else sink?.drop()
  } catch (e) {
    if (dictation.phase === 'busy') {
      sink?.drop()
      dictation.error = errorText(e)
    }
  } finally {
    if (dictation.phase === 'busy') dictation.phase = 'idle'
  }
}

export function cancel() {
  const phase = dictation.phase
  if (phase === 'rec') invoke('dictation_cancel')
  if (phase === 'rec' || phase === 'busy' || phase === 'need') {
    sink?.drop()
    clearInterval(ticking)
    dictation.phase = 'idle'
    return true
  }
  return false
}

export async function download(begin = true) {
  dictation.error = ''
  dictation.phase = 'download'
  dictation.download = { done: 0, total: dictation.model?.bytes ?? 0 }
  try {
    await invoke('dictation_download')
    if (settings.dictation.engine !== 'local') await save({ engine: 'local' })
    await loadModel()
    dictation.phase = 'idle'
    dictation.download = null
    if (begin) start()
  } catch (e) {
    if (dictation.phase === 'download') dictation.error = e === 'cancelled' ? '' : e === 'model-did-not-load' ? t('dictation.didNotLoad') : errorText(e)
    dictation.phase = 'idle'
    dictation.download = null
  }
}

export function cancelDownload() {
  invoke('dictation_cancel_download')
  if (dictation.updating === 'busy') dictation.updating = null
  else dictation.phase = 'idle'
  dictation.download = null
}

export async function checkModel() {
  if (dictation.updating === 'busy') return true
  try {
    dictation.newer = await invoke<Newer | null>('dictation_check_update')
    if (dictation.newer) dictation.updating = null
    return true
  } catch {
    return false
  }
}

export async function updateModel() {
  if (dictation.updating === 'busy' || dictation.phase === 'download') return
  dictation.updating = 'busy'
  dictation.updateError = ''
  dictation.download = { done: 0, total: dictation.newer?.bytes ?? 0 }
  try {
    await invoke('dictation_download')
    dictation.updating = 'done'
    dictation.newer = null
    await loadModel()
  } catch (e) {
    if (dictation.updating !== 'busy') return
    dictation.updating = e === 'cancelled' ? null : 'error'
    dictation.updateError = e === 'model-did-not-load' ? '' : errorText(e)
  } finally {
    dictation.download = null
  }
}

function clearNote() {
  clearTimeout(noting)
  dictation.note = null
}

export async function learn(heard: string, fixed: string, where: Where, project: string, revert: () => void) {
  const before = $state.snapshot(settings.dictation)
  const words = where === 'all' ? learned(before.words, heard, fixed) : before.words
  const project_words = where === 'project' ? { ...before.project_words, [project]: learned(before.project_words[project] ?? [], heard, fixed) } : before.project_words
  try {
    await save({ words, project_words })
  } catch (e) {
    dictation.error = errorText(e)
    return
  }
  clearNote()
  dictation.note = {
    fixed,
    where,
    undo: () => {
      clearNote()
      revert()
      save({ words: before.words, project_words: before.project_words }).catch((e) => (dictation.error = errorText(e)))
    },
  }
  noting = setTimeout(clearNote, 6000)
}

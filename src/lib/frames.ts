import { invoke } from '@tauri-apps/api/core'

const NOWHERE = 'http://127.0.0.1:0'

export const frames = { artifacts: NOWHERE, extensions: NOWHERE }

export async function loadFrames() {
  ;[frames.artifacts, frames.extensions] = await invoke<[string, string]>('page_bases').catch(() => [NOWHERE, NOWHERE])
}

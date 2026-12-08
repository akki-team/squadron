import { invoke } from '@tauri-apps/api/core'

export const frames = { artifacts: '', extensions: '' }

export async function loadFrames() {
  ;[frames.artifacts, frames.extensions] = await invoke<[string, string]>('page_bases').catch(() => ['', ''])
}

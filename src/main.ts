import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from 'svelte'
import './app.css'
import { locale } from './lib/i18n/index.svelte'
import { lateMenus, links, rightClicks } from './lib/clicks'
import { followZoom } from './lib/zoom.svelte'
import { loadFrames } from './lib/frames'
import { tooltips } from './lib/tooltip'
import { watchSlowness } from './lib/slowness'

document.documentElement.lang = locale()

document.addEventListener('animationstart', (event) => {
  if (!event.animationName.startsWith('lap-') && !['pulse', 'ring', 'shine', 'wave'].includes(event.animationName)) return
  for (const a of (event.target as Element).getAnimations({ subtree: true })) if (a instanceof CSSAnimation && a.animationName === event.animationName) a.startTime = 0
})

if (import.meta.env.DEV && !('__TAURI_INTERNALS__' in window)) await import('./dev/mock')
addEventListener('click', links)
addEventListener('auxclick', links)
// WebKitGTK on Wayland sends the right button press but never contextmenu
addEventListener('pointerdown', rightClicks, true)
addEventListener('contextmenu', lateMenus, true)
tooltips()
if ('__TAURI_INTERNALS__' in window) {
  followZoom()
  const { invoke } = await import('@tauri-apps/api/core')
  const report = (error: unknown) => void invoke('log_webview_error', { text: error instanceof Error ? `${error}\n${error.stack ?? ''}`.trim() : String(error) }).catch(() => {})
  addEventListener('error', (e) => report(e.error ?? e.message))
  addEventListener('unhandledrejection', (e) => report(e.reason))
  watchSlowness(invoke, getCurrentWindow().label)
}
await loadFrames()

const label = getCurrentWindow().label
const { default: App } = await (label === 'board' ? import('./BoardWindow.svelte') : label.startsWith('file-') ? import('./FileWindow.svelte') : label.startsWith('artifacts-') ? import('./ArtifactsWindow.svelte') : label.startsWith('extension-') ? import('./ExtensionWindow.svelte') : import('./App.svelte'))

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app

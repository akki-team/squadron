import { mount } from 'svelte'
import { emit, listen } from '@tauri-apps/api/event'
import './app.css'
import { boot } from './lib/boot.svelte'
import { setLanguage, type Language } from './lib/i18n/index.svelte'
import { followZoom } from './lib/zoom.svelte'
import Splash from './lib/Splash.svelte'

type Sent = { boot: typeof boot; theme: Record<string, string>; language: Language }

if (!navigator.userAgent.includes('Mac')) document.documentElement.style.background = document.body.style.background = 'transparent'

let themed: string[] = []
await listen<Sent>('boot', ({ payload }) => {
  Object.assign(boot, payload.boot)
  setLanguage(payload.language)
  const style = document.documentElement.style
  for (const name of themed) style.removeProperty(`--${name}`)
  themed = Object.keys(payload.theme)
  for (const [name, value] of Object.entries(payload.theme)) style.setProperty(`--${name}`, value)
})
followZoom()
mount(Splash, { target: document.getElementById('app')! })
emit('splash-ready')

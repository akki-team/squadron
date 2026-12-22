import { invoke } from '@tauri-apps/api/core'
import type { Terminal } from '@xterm/xterm'

export const copyText = (text: string): Promise<void> => invoke<void>('copy_text', { text }).catch(() => navigator.clipboard.writeText(text))

export const copyImage = (path: string, data: string): Promise<void> =>
  invoke<void>('copy_image', { path }).catch(() => {
    const [head, body] = data.split(',')
    const type = head.slice(5, head.indexOf(';'))
    const blob = new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type })
    return navigator.clipboard.write([new ClipboardItem({ [type]: blob })])
  })

export const copyKeys = (term: Pick<Terminal, 'attachCustomKeyEventHandler' | 'getSelection'>) =>
  term.attachCustomKeyEventHandler((event) => {
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'c') return true
    event.preventDefault()
    const text = term.getSelection()
    if (event.type === 'keydown' && text) copyText(text)
    return false
  })

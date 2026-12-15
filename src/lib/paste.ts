import { invoke } from '@tauri-apps/api/core'
import { errorText } from './i18n/index.svelte'
import { codeLanguage, fenceAt } from './codepaste'

export function base64(file: Blob) {
  return new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(file)
  })
}

export function copiedFiles(uris: string) {
  const lines = uris.split(/\r?\n/).filter((line) => line && !line.startsWith('#'))
  return lines.length && lines.every((line) => line.startsWith('file://')) ? lines.map((line) => decodeURIComponent(new URL(line).pathname)) : []
}

export function copiedLinks(uris: string) {
  return uris.split(/\r?\n/).some((line) => /^[a-z][\w+.-]*:/i.test(line) && !line.startsWith('file:'))
}

export function framePaste(frame: HTMLIFrameElement | undefined, id: unknown) {
  const reply = (image: unknown) => frame?.contentWindow?.postMessage({ squadron: 'clipboard', id, image }, '*')
  if (!frame || !document.hasFocus() || document.activeElement !== frame) return reply(null)
  invoke('paste_image').then(reply, () => reply(null))
}

type Field = { content: () => string; selection: () => { from: number; to: number }; insert: (text: string) => void }

export function imagePaste(attach: (paths: string[]) => void, fail: (error: string) => void) {
  let pasting = 0
  let raw = false

  async function system() {
    const paths = await invoke<string[]>('paste_clipboard').catch((e) => (fail(errorText(e)), []))
    if (paths.length) attach(paths)
  }

  function key(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'v') return
    raw = event.shiftKey
    const mine = ++pasting
    setTimeout(() => mine === pasting && system(), 120)
  }

  async function paste(event: ClipboardEvent, field?: Field) {
    pasting++
    const plain = raw
    raw = false
    const data = event.clipboardData
    const uris = data?.getData('text/uri-list') ?? ''
    const files = copiedFiles(uris)
    if (files.length || (data?.types.includes('text/uri-list') && !copiedLinks(uris))) {
      event.preventDefault()
      if (!files.length) return system()
      fail('')
      return attach(files)
    }
    const copied = [...(data?.items ?? [])].filter((item) => item.kind === 'file')
    if (copied.some((item) => !item.type.startsWith('image/'))) {
      event.preventDefault()
      fail('')
      return system()
    }
    const images = copied
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((file): file is File => !!file)
    if (!images.length) {
      const text = data?.getData('text/plain')
      if (!text) system()
      else if (!plain && field) asCode(event, field, text, data?.getData('vscode-editor-data') ?? '')
      return
    }
    if (!data?.getData('text/plain')) event.preventDefault()
    fail('')
    for (const image of images) {
      const name = image.name && image.name !== 'image.png' ? image.name : `screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${image.type.split('/')[1] || 'png'}`
      try {
        attach([await invoke<string>('save_attachment', { name, data: await base64(image) })])
      } catch (e) {
        fail(errorText(e))
      }
    }
  }

  function asCode(event: ClipboardEvent, field: Field, text: string, editor: string) {
    const lang = codeLanguage(text, editor)
    const { from, to } = field.selection()
    const block = lang && fenceAt(field.content(), from, to, text, lang)
    if (!block) return
    event.preventDefault()
    field.insert(block)
  }

  return { key, paste }
}

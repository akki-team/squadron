;(() => {
  const listeners = []
  const watchers = []
  const speakers = []
  const asks = new Map()
  let asked = 0
  let values = null
  let lang = null
  const post = (data) => parent.postMessage(data, '*')
  window.squadron = {
    send: (message) => post({ squadron: 'extension', message }),
    on: (listener) => listeners.push(listener),
    options: (watcher) => {
      watchers.push(watcher)
      if (values) watcher(values)
    },
    setOption: (id, value) => post({ squadron: 'option', id, value }),
    clipboard: () =>
      new Promise((done) => {
        asks.set(++asked, done)
        post({ squadron: 'clipboard', id: asked })
      }),
    get lang() {
      return lang
    },
    language: (speaker) => {
      speakers.push(speaker)
      if (lang) speaker(lang)
    },
  }
  addEventListener('message', (e) => {
    if (e.source !== parent) return
    const data = e.data ?? {}
    if (data.squadron === 'theme') {
      for (const [name, value] of Object.entries(data.vars)) document.documentElement.style.setProperty(`--${name}`, value)
      if (data.lang && data.lang !== lang) {
        lang = data.lang
        for (const speaker of speakers) speaker(lang)
      }
    }
    if (data.squadron === 'clipboard') {
      asks.get(data.id)?.(data.image ?? null)
      asks.delete(data.id)
    }
    if (data.squadron === 'extension') for (const listener of listeners) listener(data.message)
    if (data.squadron === 'options') {
      values = data.values
      for (const watcher of watchers) watcher(values)
    }
  })
  addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null
    if (!(a instanceof HTMLAnchorElement) || a.protocol !== 'https:') return
    e.preventDefault()
    post({ squadron: 'open', url: a.href })
  })
  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.altKey || e.metaKey || /^F\d{1,2}$/.test(e.key))) return
    const { key, ctrlKey, altKey, shiftKey, metaKey } = e
    setTimeout(() => e.defaultPrevented || post({ squadron: 'key', key, ctrlKey, altKey, shiftKey, metaKey }))
  })
  new ResizeObserver(() => post({ squadron: 'height', height: document.documentElement.scrollHeight })).observe(document.documentElement)
})()

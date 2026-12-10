const KEY = /^(.*\S) \(((?:Ctrl|Alt|Shift|Maj|Meta|Esc|Échap|Enter|Entrée|Tab|[⌃⌥⇧⌘]|F\d{1,2})(?: [^ ()]+)*)\)$/

export const split = (text: string) => {
  const m = text.match(KEY)
  return m ? { text: m[1], key: m[2] } : { text, key: '' }
}

export function tooltips() {
  const tip = document.createElement('div')
  tip.className = 'hover-tip'
  tip.setAttribute('role', 'tooltip')
  document.body.append(tip)
  let current: Element | null = null
  let saved = ''
  let timer = 0
  let hiddenAt = 0

  const watch = new MutationObserver(() => {
    if (!current) return
    const title = current.getAttribute('title')
    if (title === null) return
    if (!title) return hide()
    saved = title
    current.removeAttribute('title')
    if (tip.classList.contains('on')) show()
  })

  function show() {
    if (!current?.isConnected) return hide()
    const { text, key } = split(saved)
    tip.replaceChildren(text)
    if (key) tip.append(Object.assign(document.createElement('kbd'), { textContent: key }))
    tip.classList.toggle('keyed', !!key)
    const r = current.getBoundingClientRect()
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    const below = r.bottom + 6 + h <= innerHeight - 6
    tip.style.left = `${Math.max(6, Math.min(Math.round(r.left + r.width / 2 - w / 2), innerWidth - w - 6))}px`
    tip.style.top = `${Math.round(below ? r.bottom + 6 : Math.max(6, r.top - 6 - h))}px`
    tip.classList.add('on')
  }

  function hide() {
    clearTimeout(timer)
    watch.disconnect()
    if (tip.classList.contains('on')) hiddenAt = Date.now()
    tip.classList.remove('on')
    if (current && saved && !current.hasAttribute('title')) current.setAttribute('title', saved)
    current = null
    saved = ''
  }

  addEventListener('pointerover', (event) => {
    const el = event.target instanceof Element ? event.target.closest('[title]:not([title=""])') : null
    if (el === current || (current?.contains(event.target as Node) && !(el && current.contains(el)))) return
    hide()
    if (!el || event.pointerType === 'touch') return
    current = el
    saved = el.getAttribute('title')!
    el.removeAttribute('title')
    watch.observe(el, { attributes: true, attributeFilter: ['title'] })
    timer = window.setTimeout(show, Date.now() - hiddenAt < 300 ? 0 : 400)
  })
  document.documentElement.addEventListener('pointerleave', hide)
  addEventListener('pointerdown', hide, true)
  addEventListener('keydown', hide, true)
  addEventListener('scroll', hide, true)
  addEventListener('blur', hide)
}

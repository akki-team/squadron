const KEY = /^(.*\S) \(((?:Ctrl|Alt|Shift|Maj|Meta|Esc|Échap|Enter|Entrée|Tab|[⌃⌥⇧⌘]|F\d{1,2})(?: [^ ()]+)*)\)$/

const TITLED = '[title]:not([title=""])'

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
  const saved = new Map<Element, string>()
  let timer = 0
  let hiddenAt = 0

  const watch = new MutationObserver(() => {
    if (!current) return
    if (current.getAttribute('title') === '') return hide()
    if (![...saved.keys()].filter(take).includes(current)) return
    if (tip.classList.contains('on')) show()
  })

  function take(el: Element) {
    const title = el.getAttribute('title')
    if (title === null) return false
    saved.set(el, title)
    el.removeAttribute('title')
    return true
  }

  function show() {
    if (!current?.isConnected) return hide()
    const { text, key } = split(saved.get(current)!)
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
    for (const [el, title] of saved) if (!el.hasAttribute('title')) el.setAttribute('title', title)
    saved.clear()
    current = null
  }

  addEventListener('pointerover', (event) => {
    const target = event.target instanceof Element ? event.target : null
    const inner = target?.closest(TITLED)
    if (current?.contains(target) && !(inner && inner !== current && current.contains(inner))) return
    hide()
    const el = target?.closest(TITLED)
    if (!el || event.pointerType === 'touch') return
    current = el
    // WebKit falls back to the title of any element around this one.
    for (let up: Element | null = el; up; up = up.parentElement) {
      if (take(up)) watch.observe(up, { attributes: true, attributeFilter: ['title'] })
    }
    timer = window.setTimeout(show, Date.now() - hiddenAt < 300 ? 0 : 400)
  })
  document.documentElement.addEventListener('pointerleave', hide)
  addEventListener('pointerdown', hide, true)
  addEventListener('keydown', hide, true)
  addEventListener('scroll', hide, true)
  addEventListener('blur', hide)
}

;(() => {
  const quote = (s) => (/^[A-Za-z_][\w-]*$/.test(s) ? s : CSS.escape(s))

  function selector(el) {
    const parts = []
    for (let node = el; node && node.nodeType === 1 && node !== document.documentElement; node = node.parentElement) {
      if (node.id) {
        parts.unshift(`#${quote(node.id)}`)
        break
      }
      let part = node.localName
      const classes = [...node.classList].slice(0, 2)
      if (classes.length) part += classes.map((c) => `.${quote(c)}`).join('')
      const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.localName === node.localName) : []
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`
      parts.unshift(part)
      if (node === document.body || parts.length >= 5) break
    }
    return parts.join(' > ')
  }

  function describe(e) {
    const b = e.getBoundingClientRect()
    const html = e.outerHTML
    const name = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('alt') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
    return {
      ref: '',
      selector: selector(e),
      role: e.getAttribute('role')?.trim().split(/\s+/)[0] || e.localName,
      name: name.length > 80 ? `${name.slice(0, 80)}…` : name,
      html: html.length > 3000 ? `${html.slice(0, 3000)}…` : html,
      rect: [b.x, b.y, b.width, b.height],
    }
  }

  function point(x, y) {
    const e = document.elementFromPoint(x, y)
    if (!e || e === document.documentElement || e === document.body) return null
    const b = e.getBoundingClientRect()
    return b.width * b.height < 0.9 * innerWidth * innerHeight ? describe(e) : null
  }

  function area(o) {
    const pad = Math.max(o.w, o.h) * 0.1
    const inside = (n) => {
      const b = n.getBoundingClientRect()
      const w = Math.max(0, Math.min(b.right, o.x + o.w + pad) - Math.max(b.left, o.x - pad))
      const h = Math.max(0, Math.min(b.bottom, o.y + o.h + pad) - Math.max(b.top, o.y - pad))
      return b.width * b.height ? (w * h) / (b.width * b.height) : 0
    }
    const hits = new Set()
    for (let i = 1; i < 6; i++)
      for (let j = 1; j < 6; j++) {
        const hit = document.elementFromPoint(o.x + (o.w * i) / 6, o.y + (o.h * j) / 6)
        if (hit && inside(hit) > 0.5) hits.add(hit)
      }
    let e = [...hits].reduce(
      (a, b) => {
        let c = a
        while (c && !c.contains(b)) c = c.parentElement
        return c ?? a
      },
      [...hits][0] ?? document.elementFromPoint(o.x + o.w / 2, o.y + o.h / 2),
    )
    if (!e || e === document.documentElement || e === document.body) return null
    while (e.parentElement && e.parentElement !== document.body && inside(e.parentElement) > 0.8) e = e.parentElement
    return describe(e)
  }

  addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.squadron !== 'pick') return
    const { id, x, y, w, h } = e.data
    const picked = w < 6 && h < 6 ? point(x + w / 2, y + h / 2) : area({ x, y, w, h })
    parent.postMessage({ squadron: 'picked', id, picked, page: decodeURIComponent(location.pathname.split('/').slice(4).join('/')) }, '*')
  })

  addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null
    if (!(a instanceof HTMLAnchorElement) || !/^https?:$/.test(a.protocol) || a.origin === location.origin) return
    e.preventDefault()
    parent.postMessage({ squadron: 'open', url: a.href }, '*')
  })

  const CAN_HIGHLIGHT = typeof Highlight !== 'undefined' && 'highlights' in CSS
  const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA'])
  let matches = []
  let index = -1
  let styled = false

  function rectOf(m) {
    const range = document.createRange()
    range.setStart(m.startContainer, m.startOffset)
    range.setEnd(m.endContainer, m.endOffset)
    return range.getBoundingClientRect()
  }

  function collect(query) {
    const found = []
    const q = query.trim().toLowerCase()
    if (!q || !document.body) return found
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (SKIPPED.has(node.parentElement?.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.data.toLowerCase()
      for (let at = text.indexOf(q); at !== -1; at = text.indexOf(q, at + q.length))
        found.push(new StaticRange({ startContainer: node, startOffset: at, endContainer: node, endOffset: at + q.length }))
    }
    return found
  }

  function firstBelow(top) {
    let lo = 0
    let hi = matches.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (rectOf(matches[mid]).bottom <= top) lo = mid + 1
      else hi = mid
    }
    return lo < matches.length ? lo : 0
  }

  function paint() {
    if (!CAN_HIGHLIGHT) return
    if (!styled) {
      const style = document.createElement('style')
      style.textContent = '::highlight(squadron-find){background:rgba(224,138,91,.35)}::highlight(squadron-find-current){background:#e08a5b;color:#24120a}'
      document.head.append(style)
      styled = true
    }
    CSS.highlights.set('squadron-find', new Highlight(...(matches.length <= 1000 ? matches : [])))
    CSS.highlights.set('squadron-find-current', new Highlight(...(index >= 0 ? [matches[index]] : [])))
  }

  function scrollerOf(el) {
    for (let node = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node)
      if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node
    }
    return document.scrollingElement || document.documentElement
  }

  function reveal(top) {
    paint()
    const m = matches[index]
    if (!m) return
    for (let d = m.startContainer.parentElement?.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
    const at = rectOf(m)
    if (!at.height) return
    const scroller = scrollerOf(m.startContainer.parentElement)
    const root = scroller === document.scrollingElement || scroller === document.documentElement
    const box = root ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect()
    const from = Math.max(box.top, top)
    if (at.top < from || at.bottom > box.bottom) scroller.scrollTop += at.top - (from + box.bottom) / 2
  }

  const found = () => parent.postMessage({ squadron: 'found', total: matches.length, index }, '*')

  addEventListener('message', (e) => {
    if (e.source !== parent) return
    const { squadron, query, top, delta } = e.data ?? {}
    if (squadron === 'find') {
      matches = collect(String(query ?? ''))
      index = matches.length ? firstBelow(top) : -1
      reveal(top)
      found()
    } else if (squadron === 'find-go' && matches.length) {
      index = (index + delta + matches.length) % matches.length
      reveal(top)
      found()
    } else if (squadron === 'find-close') {
      matches = []
      index = -1
      if (CAN_HIGHLIGHT) (CSS.highlights.delete('squadron-find'), CSS.highlights.delete('squadron-find-current'))
    }
  })

  addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey || e.altKey)) return
    const { key, ctrlKey, altKey, shiftKey, metaKey } = e
    parent.postMessage({ squadron: 'keydown', key, ctrlKey, altKey, shiftKey, metaKey }, '*')
  })
})()

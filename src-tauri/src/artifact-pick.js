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
})()

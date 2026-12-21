const CAN_HIGHLIGHT = typeof Highlight !== 'undefined' && 'highlights' in CSS
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA'])

export function collect(root: Node, query: string) {
  const matches: StaticRange[] = []
  const q = query.trim().toLowerCase()
  if (!q) return matches
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (SKIPPED.has(node.parentElement?.tagName ?? '') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node as Text).data.toLowerCase()
    for (let at = text.indexOf(q); at !== -1; at = text.indexOf(q, at + q.length)) {
      // a live Range is updated on every DOM change: with 100k matches, each streamed token freezes the view
      matches.push(new StaticRange({ startContainer: node, startOffset: at, endContainer: node, endOffset: at + q.length }))
    }
  }
  return matches
}

export function rectOf(match: StaticRange) {
  const range = document.createRange()
  range.setStart(match.startContainer, match.startOffset)
  range.setEnd(match.endContainer, match.endOffset)
  return range.getBoundingClientRect()
}

export function firstBelow(matches: StaticRange[], top: number) {
  let lo = 0
  let hi = matches.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rectOf(matches[mid]).bottom <= top) lo = mid + 1
    else hi = mid
  }
  return lo < matches.length ? lo : 0
}

export function paint(name: string, matches: StaticRange[], index: number) {
  if (!CAN_HIGHLIGHT) return
  // WebKitGTK repaints every range on each scrolled frame: past a thousand, the view freezes
  CSS.highlights.set(name, new Highlight(...(matches.length <= 1000 ? matches : [])))
  CSS.highlights.set(`${name}-current`, new Highlight(...(index >= 0 ? [matches[index]] : [])))
}

export function unpaint(name: string) {
  if (CAN_HIGHLIGHT) (CSS.highlights.delete(name), CSS.highlights.delete(`${name}-current`))
}

export function reveal(match: StaticRange | undefined, scroller: HTMLElement, top: number) {
  if (!match) return
  for (let d = match.startContainer.parentElement?.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
  const at = rectOf(match)
  const view = scroller.getBoundingClientRect()
  if (at.height && (at.top < top || at.bottom > view.bottom)) scroller.scrollTop += at.top - (top + view.bottom) / 2
}

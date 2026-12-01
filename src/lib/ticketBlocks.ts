const BLOCK = /\n*<ticket source="([^"]*)" key="([^"]+)"([^>]*)>\n?([\s\S]*?)<\/ticket>/g

export function ticketBlocks(text: string) {
  const blocks = [...text.matchAll(BLOCK)].map((m) => ({ source: m[1] || 'jira', key: m[2], url: m[3].match(/ url="([^"]+)"/)?.[1] ?? '', title: m[4].match(/^# \S+ (.+)/)?.[1] ?? '' }))
  return { text: blocks.length ? text.replace(BLOCK, '').trimEnd() : text, blocks }
}

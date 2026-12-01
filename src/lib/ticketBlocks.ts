const BLOCK = /\n*<ticket source="([^"]*)" key="([^"]+)"([^>]*)>\n?([\s\S]*?)<\/ticket>/g

export type Ticket = ReturnType<typeof ticketBlocks>['blocks'][number]

export function ticketBlocks(text: string) {
  const blocks = [...text.matchAll(BLOCK)].map((m) => ({ source: m[1] || 'jira', key: m[2], url: m[3].match(/ url="([^"]+)"/)?.[1] ?? '', title: m[4].match(/^# \S+ (.+)/)?.[1] ?? '', raw: m[0].replace(/^\n+/, '') }))
  return { text: blocks.length ? text.replace(BLOCK, '').trimEnd() : text, blocks }
}

export const withTickets = (text: string, tickets: Ticket[]) => [text, ...tickets.map((t) => t.raw)].filter((s) => s.trim()).join('\n\n')

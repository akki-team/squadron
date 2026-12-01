import { describe, expect, it } from 'vitest'
import { ticketBlocks, withTickets } from './ticketBlocks'

const gmail = '<ticket source="gmail" key="Launch date" url="https://mail.google.com/mail/u/0/#all/1">\n# Thread Ada · 3 mails\n<mail/>\n</ticket>'
const jira = '<ticket source="" key="RING-1">\n# RING-1 Fix login\n</ticket>'

describe('ticketBlocks', () => {
  it('keeps the source of each block, jira when it is empty', () => {
    expect(ticketBlocks(`Look\n${gmail}\n${jira}`)).toEqual({
      text: 'Look',
      blocks: [
        { source: 'gmail', key: 'Launch date', url: 'https://mail.google.com/mail/u/0/#all/1', title: 'Ada · 3 mails', raw: gmail },
        { source: 'jira', key: 'RING-1', url: '', title: 'Fix login', raw: jira },
      ],
    })
  })

  it('puts the blocks back after the text, in their order', () => {
    const { text, blocks } = ticketBlocks(`${gmail}\n\nLook at both\n${jira}`)
    expect(withTickets(text.trim(), blocks)).toBe(`Look at both\n\n${gmail}\n\n${jira}`)
    expect(ticketBlocks(withTickets(text.trim(), blocks))).toEqual({ text: 'Look at both', blocks })
    expect(withTickets('', blocks)).toBe(`${gmail}\n\n${jira}`)
    expect(withTickets('Only text', [])).toBe('Only text')
  })
})

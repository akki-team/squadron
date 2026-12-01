import { describe, expect, it } from 'vitest'
import { ticketBlocks } from './ticketBlocks'

describe('ticketBlocks', () => {
  it('keeps the source of each block, jira when it is empty', () => {
    const text = 'Look\n<ticket source="gmail" key="Launch date" url="https://mail.google.com/mail/u/0/#all/1">\n# Thread Ada · 3 mails\n<mail/>\n</ticket>\n<ticket source="" key="RING-1">\n# RING-1 Fix login\n</ticket>'
    expect(ticketBlocks(text)).toEqual({
      text: 'Look',
      blocks: [
        { source: 'gmail', key: 'Launch date', url: 'https://mail.google.com/mail/u/0/#all/1', title: 'Ada · 3 mails' },
        { source: 'jira', key: 'RING-1', url: '', title: 'Fix login' },
      ],
    })
  })
})

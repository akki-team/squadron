import { describe, expect, it } from 'vitest'
import { errorsOf, issueBody, issueUrl, marked, masker, maskedCount, plain, today } from './troubleshoot'

const mask = masker('/home/jo', [
  { name: 'ring', path: '/home/jo/work/ring' },
  { name: 'ring-api', path: '/home/jo/work/ring-api' },
])

describe('troubleshoot', () => {
  it('masks project paths, names, home, tokens and emails', () => {
    const out = mask('cd /home/jo/work/ring-api && ls /home/jo/.ssh; ring failed for jo@akki.fr with Bearer abcdef123456 and ghp_aaaaaaaaaaaaaaaaaaaaaaaa; ringing stays')
    expect(plain(out)).toBe('cd ~/…/project-2 && ls ~/.ssh; project-1 failed for •••@••• with Bearer •••• and ••••; ringing stays')
    expect(maskedCount(out)).toBe(6)
    expect(marked(mask('<ring>'))).toBe('&lt;<mark>project-1</mark>&gt;')
  })

  it('reads errors with their stack from the log', () => {
    const log = ['[2026-12-09][10:00:00][squadron_lib][INFO] up', '[2026-12-09][10:01:00][webview][ERROR] boom', '    at f (a.js:1)', '[2026-12-08][09:00:00][squadron_lib][ERROR] old']
    const errors = errorsOf(log)
    expect(errors).toEqual(['[2026-12-09][10:01:00][webview][ERROR] boom\n    at f (a.js:1)', '[2026-12-08][09:00:00][squadron_lib][ERROR] old'])
    expect(today(errors, '2026-12-09')).toBe(1)
  })

  it('keeps the issue link under the URL limit by dropping old log lines', () => {
    const log = Array.from({ length: 200 }, (_, i) => `[2026-12-09][10:00:00][x][INFO] line ${i} ${'x'.repeat(60)}`)
    const url = issueUrl('Crash', { what: 'It broke', system: ['Squadron 1.0.0'], log })
    expect(url.length).toBeLessThanOrEqual(8000)
    expect(decodeURIComponent(url)).toContain('line 199')
    expect(issueBody({ what: '' })).toBe('### What happened\n…\n')
  })
})

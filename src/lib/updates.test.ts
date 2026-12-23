import { describe, expect, it } from 'vitest'
import { phaseOf, type State, type Step } from './updates'

const steps = (of: Record<string, State>, percent?: number): Step[] => Object.entries(of).map(([id, state]) => ({ id, state, percent: state === 'busy' ? percent : null }))

describe('phaseOf', () => {
  it('waits for every answer before counting', () => {
    expect(phaseOf(steps({ squadron: 'found', claude: 'checking' }), true)).toEqual({ kind: 'checking' })
  })

  it('restarts only when Squadron is among the updates', () => {
    expect(phaseOf(steps({ jira: 'found' }), false)).toEqual({ kind: 'found', found: 1, restarts: false })
    expect(phaseOf(steps({ squadron: 'found', jira: 'found' }), false)).toEqual({ kind: 'found', found: 2, restarts: true })
  })

  it('names the one that updates alone, counts when all update', () => {
    expect(phaseOf(steps({ squadron: 'found', jira: 'busy' }), false)).toEqual({ kind: 'one', id: 'jira' })
    expect(phaseOf(steps({ jira: 'busy' }), false)).toEqual({ kind: 'one', id: 'jira' })
    expect(phaseOf(steps({ squadron: 'wait', jira: 'error', gmail: 'busy' }), false)).toEqual({ kind: 'many', at: 2, count: 3, restarts: true })
    expect(phaseOf(steps({ jira: 'done', gmail: 'busy' }), false)).toEqual({ kind: 'many', at: 2, count: 2, restarts: false })
  })

  it('follows the download of Squadron up to the restart', () => {
    expect(phaseOf(steps({ squadron: 'busy', jira: 'done' }, 0.64), false)).toEqual({ kind: 'downloading', percent: 0.64 })
    expect(phaseOf(steps({ squadron: 'busy' }, 1), false)).toEqual({ kind: 'restarting' })
  })

  it('puts a failure first, with what is left to update', () => {
    expect(phaseOf(steps({ jira: 'error', gmail: 'done', github: 'found' }), false)).toEqual({ kind: 'failed', failed: 1, done: 1, found: 1, restarts: false })
  })

  it('says up to date only when everything answered', () => {
    expect(phaseOf(steps({ squadron: 'current', claude: 'missed' }), false)).toEqual({ kind: 'missed' })
    expect(phaseOf(steps({ squadron: 'found', claude: 'missed' }), false)).toEqual({ kind: 'found', found: 1, restarts: true })
    expect(phaseOf(steps({ squadron: 'current', claude: 'done' }), false)).toEqual({ kind: 'current', done: 1 })
  })
})

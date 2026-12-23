export type State = 'checking' | 'current' | 'found' | 'wait' | 'busy' | 'done' | 'error' | 'missed'

export type Step = { id: string; state: State; percent?: number | null }

export type Phase =
  | { kind: 'checking' | 'restarting' | 'missed' }
  | { kind: 'downloading'; percent: number }
  | { kind: 'one'; id: string }
  | { kind: 'many'; at: number; count: number; restarts: boolean }
  | { kind: 'failed'; failed: number; done: number; found: number; restarts: boolean }
  | { kind: 'found'; found: number; restarts: boolean }
  | { kind: 'current'; done: number }

export function phaseOf(steps: Step[], checking: boolean): Phase {
  const count = (state: State) => steps.filter((s) => s.state === state).length
  const squadron = steps.find((s) => s.id === 'squadron')?.state
  const [found, wait, done, failed] = [count('found'), count('wait'), count('done'), count('error')]
  const restarts = squadron === 'found' || squadron === 'wait'
  if (checking) return { kind: 'checking' }
  const busy = steps.find((s) => s.state === 'busy')
  if (busy?.id === 'squadron' && busy.percent != null) return busy.percent >= 1 ? { kind: 'restarting' } : { kind: 'downloading', percent: busy.percent }
  if (busy) {
    const total = wait + done + failed + 1
    return !wait && (found || total === 1) ? { kind: 'one', id: busy.id } : { kind: 'many', at: done + failed + 1, count: total, restarts }
  }
  if (failed) return { kind: 'failed', failed, done, found, restarts }
  if (found) return { kind: 'found', found, restarts }
  return count('missed') ? { kind: 'missed' } : { kind: 'current', done }
}

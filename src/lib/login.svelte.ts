import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { agents, retry } from './agents.svelte'
import { account } from './catalogs.svelte'
import { errorText } from './i18n/index.svelte'
import type { Agent } from './stream'

export type Method = 'claudeai' | 'console' | 'sso'

export const login = $state({
  step: '' as '' | 'waiting' | 'done' | 'failed',
  method: 'claudeai' as Method,
  url: '',
  email: '',
  error: '',
  retried: [] as string[],
})

let cancelled = false
let settled: ReturnType<typeof setTimeout> | undefined

export const signedOut = (agent: Agent) => {
  if (agent.status !== 'error') return false
  const last = agent.entries.findLast((e) => e.kind === 'error')
  return last?.kind === 'error' && last.login && !last.account
}

export const stoppedAgents = () => agents.list.filter(signedOut)

export async function signIn() {
  clearTimeout(settled)
  cancelled = false
  Object.assign(login, { step: 'waiting', url: '', error: '', retried: [] })
  const unlisten = await listen<string>('claude-login', (e) => (login.url = e.payload))
  try {
    login.email = await invoke<string>('claude_login', { method: login.method })
    if (login.email) account.value = { ...account.value, email: login.email }
    login.retried = stoppedAgents().map((a) => a.id)
    login.step = 'done'
    for (const id of login.retried) retry(id)
    settled = setTimeout(() => (login.step = ''), 12_000)
  } catch (e) {
    login.step = cancelled ? '' : 'failed'
    login.error = cancelled ? '' : errorText(e)
  } finally {
    unlisten()
  }
}

export const sendCode = (code: string) => invoke('claude_login_code', { code })

export function cancelSignIn() {
  cancelled = true
  invoke('cancel_claude_login').catch(() => {})
}

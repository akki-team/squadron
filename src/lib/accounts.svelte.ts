import { invoke } from '@tauri-apps/api/core'
import { account } from './catalogs.svelte'

export const OWN = 'claude'
const LASTS = 365 * 86_400_000

type Added = { id: string; email: string; signed_in: number }

export type ClaudeAccount = { id: string; email: string; organization: string; plan: string; expires?: number }

export const accounts = $state({ supported: false, added: [] as Added[] })

function keep(added: Added[] | null) {
  accounts.supported = !!added
  accounts.added = added ?? []
}

export const loadAccounts = () =>
  invoke<Added[] | null>('claude_accounts')
    .then(keep)
    .catch(() => {})

export const addAccount = (email: string) => invoke<Added[]>('add_claude_account', { email }).then(keep)

export const cancelAccount = () => invoke('cancel_claude_account').catch(() => {})

export const dropAccount = (id: string) => invoke<Added[]>('remove_claude_account', { id }).then(keep)

export const everyAccount = (): ClaudeAccount[] => [
  { id: OWN, email: account.value?.email ?? 'Claude Code', organization: account.value?.organization ?? '', plan: account.value?.subscriptionType ?? '' },
  ...accounts.added.map((a) => ({ id: a.id, email: a.email, organization: '', plan: '', expires: a.signed_in + LASTS })),
]

export const severalAccounts = () => accounts.added.length > 0

export const accountOf = (id?: string) => {
  const all = everyAccount()
  return all.find((a) => a.id === id) ?? all[0]
}

export const knownAccount = (id?: string) => (id && everyAccount().some((a) => a.id === id) ? id : undefined)

<script lang="ts">
  import { accountOf, everyAccount, OWN } from './accounts.svelte'
  import Avatar from './Avatar.svelte'
  import { t } from './i18n/index.svelte'
  import OptionRow from './OptionRow.svelte'
  import { projects } from './projects.svelte'
  import type { Options } from './stream'

  let { options = $bindable(), project = '' }: { options: Options; project?: string } = $props()

  const chosen = $derived(accountOf(options.account))
  const own = $derived(projects.list.find((p) => p.path === project)?.defaults?.account)
</script>

<OptionRow
  label={t('settings.account')}
  value={chosen.email}
  note={own && own === chosen.id ? t('settings.accountFromProject') : ''}
  choices={everyAccount().map((a) => ({ value: a.id, label: a.email, detail: [a.organization, a.plan].filter(Boolean).join(' · ') }))}
  selected={chosen.id}
  onpick={(id) => (options.account = id === OWN ? undefined : id)}
>
  {#snippet icon()}<Avatar name={chosen.email} size={16} />{/snippet}
</OptionRow>

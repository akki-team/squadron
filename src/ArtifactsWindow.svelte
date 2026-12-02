<script lang="ts">
  import { emitTo } from '@tauri-apps/api/event'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import ArtifactsPanel from './lib/ArtifactsPanel.svelte'
  import Confirm from './lib/Confirm.svelte'
  import { refresh } from './lib/artifacts.svelte'
  import { loadExtensions } from './lib/extensions.svelte'
  import { loadLayout } from './lib/layout-slots.svelte'
  import type { Agent, Comment } from './lib/stream'

  const query = new URLSearchParams(location.search)
  const agent = $state({ id: query.get('agent') ?? '', name: query.get('name') ?? '', entries: [], subagents: [] } as unknown as Agent)
  const relay = (kind: 'share') => (text: string, hint?: string) => emitTo('main', 'artifact-do', { agent: agent.id, kind, text, hint })

  refresh(agent.id)
  loadExtensions()
  loadLayout()
  getCurrentWindow().onFocusChanged(({ payload }) => payload && loadLayout())
</script>

<ArtifactsPanel
  {agent}
  windowed
  onnote={(comments: Comment[], files: string[]) => emitTo('main', 'artifact-do', { agent: agent.id, kind: 'note', text: '', comments, files })}
  onshare={relay('share')}
  onanswer={() => void emitTo('main', 'artifact-do', { agent: agent.id, kind: 'show', text: '' })}
  onclose={() => getCurrentWindow().close()}
/>

<Confirm />

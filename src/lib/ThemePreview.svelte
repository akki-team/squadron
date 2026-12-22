<script lang="ts" module>
  import { DEMO } from './demoId'
  import type { Hunk } from './diff'
  import { t } from './i18n/index.svelte'
  import { newAgent, type Agent, type Ask, type Subagent, type ToolCall } from './stream'

  const MINUTE = 60_000
  const OPTIONS = { model: 'opus', effort: 'high', mode: 'auto' } as const
  const HUNKS: Hunk[] = [{ oldStart: 12, newStart: 12, lines: [' "require": {', '-  "sylius/sylius": "1.12"', '+  "sylius/sylius": "1.13"', ' }'] }]
  const LOOKS: Subagent['status'][] = ['running', 'running', 'running', 'done', 'done', 'done', 'done', 'error', 'stopped', 'done', 'done', 'running']

  const bash = (id: string, command: string): ToolCall => ({ id, name: 'Bash', input: { command }, result: { text: '', error: false, data: { stdout: '', stderr: '' } } })
  const READ: ToolCall = { id: 'read', name: 'Read', input: { file_path: 'composer.json' }, result: { text: '', error: false } }
  const VALIDATE = bash('validate', 'composer validate')
  const TESTS = bash('tests', 'npm test')

  const asked = (id: string, tool_name: string, input: Ask['input'], tool_use_id: string | null = null): Ask => ({ id: DEMO + id, agent: `${DEMO}theme`, tool_name, input, tool_use_id })

  function sample(): Agent {
    const now = Date.now()
    const agent = newAgent(`${DEMO}theme`, '/orbit', t('theme.sampleWaiting'), OPTIONS)
    agent.status = 'error'
    agent.entries = [
      { kind: 'agent', blocks: [{ type: 'tools', calls: [TESTS] }] },
      { kind: 'error', at: now, message: t('theme.sampleFailure'), login: false, missing: false },
    ]
    agent.background = [{ id: 'tests', toolUseId: 'tests', name: 'npm test', started: now - 2 * MINUTE }]
    agent.asks = [asked('sub', 'Bash', {}, 'sub-2')]
    agent.subagents = LOOKS.map((status, i) => ({
      id: `sub${i}`,
      task: '',
      num: i + 1,
      name: ['audit', 'tests', 'docs'][i % 3],
      type: 'Explore',
      prompt: '',
      status,
      last: 'composer.json',
      tokens: 4200,
      tools: 3,
      ms: MINUTE,
      started: now - 2 * MINUTE,
      ended: status === 'running' ? undefined : now - MINUTE,
      background: false,
      log: [{ type: 'tools', calls: [bash(`sub-${i}`, 'ls')] }],
    }))
    return agent
  }
</script>

<script lang="ts">
  import AdvisorCard from './AdvisorCard.svelte'
  import BackgroundCard from './BackgroundCard.svelte'
  import DiffView from './DiffView.svelte'
  import ErrorCard from './ErrorCard.svelte'
  import Icon from './Icon.svelte'
  import Markdown from './Markdown.svelte'
  import OptionsButton from './OptionsButton.svelte'
  import PermissionCard from './PermissionCard.svelte'
  import PersonaChip from './PersonaChip.svelte'
  import QuestionCard from './QuestionCard.svelte'
  import StatusIcon from './StatusIcon.svelte'
  import SubagentsCard from './SubagentsCard.svelte'
  import ToolRow from './ToolRow.svelte'
  import { duration, modeLabel } from './format'
  import { provideShown } from './shownView'
  import type { Status } from './stream'

  let { part }: { part: string } = $props()

  provideShown(() => false)

  const agent = $derived(sample())
  const failure = $derived(agent.entries.find((e) => e.kind === 'error')!)
  const none = () => {}
  const question = $derived(
    asked('question', 'AskUserQuestion', {
      questions: [{ question: t('theme.sampleFormat'), options: [{ label: 'CSV', description: t('theme.sampleCsv') }, { label: 'JSON', description: t('theme.sampleJson') }] }],
    }),
  )
  const several = $derived(
    asked('several', 'AskUserQuestion', {
      questions: [{ question: t('theme.sampleChannels'), multiSelect: true, options: [{ label: t('theme.sampleWeb') }, { label: t('theme.sampleMobile') }, { label: t('theme.sampleStore') }] }],
    }),
  )
  const MODES = [
    ['default', 'default'],
    ['acceptEdits', 'accept'],
    ['plan', 'plan'],
    ['auto', 'auto'],
  ] as const
</script>

{#snippet card(status: Status, name: string, state: string, current = false)}
  <div class="agent {status}" class:current>
    <span class="tile"><StatusIcon {status} /></span>
    <span class="body"><span class="name">{name}</span><span class="state">{state}</span></span>
  </div>
{/snippet}

{#snippet pull(number: number, tone: string, label: string)}
  <span class="wrap"><span class="pull {tone}"><Icon name="pull" size={11} />{number}</span>{label}</span>
{/snippet}

{#if part === 'header'}
  <div class="header">
    <div class="tabs">
      <span class="tab here" style:--project="#A78BFA"><i></i>orbit<span class="count">1</span></span>
      <span class="tab" style:--project="#2DD4BF"><i></i>storefront</span>
    </div>
  </div>
{:else if part === 'list'}
  <div class="aside"><b>{t('theme.groupAgents')}</b><span class="new">{t('shell.addAgent')}</span></div>
{:else if part === 'area'}
  <div class="area">
    <div class="rail"><i></i><i class="here"></i><i></i><i></i></div>
    <p>{t('theme.sampleArea')}</p>
  </div>
{:else if part === 'waiting'}
  {@render card('waiting', t('theme.sampleWaiting'), t('theme.sampleApproval'))}
{:else if part === 'working'}
  {@render card('working', t('theme.sampleWorking'), t('conversation.writing'))}
{:else if part === 'selected'}
  {@render card('done', t('theme.sampleSelected'), t('theme.sampleAgo'), true)}
{:else if part === 'finished'}
  {@render card('done', t('theme.sampleDone'), t('theme.sampleAgo'))}
{:else if part === 'error'}
  {@render card('error', t('theme.sampleError'), t('theme.sampleStopped'))}
{:else if part === 'subagents'}
  <SubagentsCard {agent} ids={agent.subagents.map((s) => s.id)} />
{:else if part === 'background'}
  <BackgroundCard {agent} onterminal={none} />
{:else if part === 'message'}
  <div class="user">{t('theme.sampleMessage')}</div>
{:else if part === 'reply'}
  <div class="reply"><Markdown text={t('theme.sampleReply')} /></div>
{:else if part === 'actions'}
  <ToolRow {agent} call={READ} ondiff={none} />
  <ToolRow {agent} call={VALIDATE} ondiff={none} />
  <span class="turn"><Icon name="check" size={12} />{t('conversation.turnDone', { index: 1, input: '42k', output: '3k', duration: duration(74_000) })}</span>
{:else if part === 'composer'}
  <div class="bar">
    <span class="placeholder">{t('agent.writeTo', { agent: agent.name })}</span>
    <span class="btn btn-primary">{t('common.send')}</span>
  </div>
  <div class="wrap"><OptionsButton options={OPTIONS} onclick={none} /></div>
{:else if part === 'modes'}
  <div class="wrap">
    {#each MODES as [mode, tone] (mode)}<span class="mode" style:--tone="var(--mode-{tone})">{modeLabel(mode)}</span>{/each}
  </div>
{:else if part === 'dictation'}
  <div class="bar recording">
    <span class="placeholder">{t('agent.writeTo', { agent: agent.name })}</span>
    <span class="btn-icon mic"><Icon name="mic" size={16} /></span>
  </div>
  <div class="heard"><i></i><b>0:04</b>{t('dictation.listening')}</div>
{:else if part === 'advisor'}
  <AdvisorCard advice={{ type: 'advisor', id: 'advice', ms: 8000, result: { kind: 'text', text: t('theme.sampleAdvice') } }} model="opus" />
  <div class="segments"><span>Sonnet</span><span class="on">Opus</span></div>
{:else if part === 'persona'}
  <div class="wrap"><PersonaChip name="code-reviewer" /></div>
{:else if part === 'permission'}
  <PermissionCard agent={{ ...agent, subagents: [] }} ask={asked('permission', 'Bash', { command: 'composer update sylius/sylius' })} />
{:else if part === 'question'}
  <QuestionCard {agent} ask={question} />
  <QuestionCard {agent} ask={several} chosen={{ [t('theme.sampleChannels')]: [t('theme.sampleWeb')] }} />
{:else if part === 'buttons'}
  <div class="wrap">
    <span class="btn btn-primary">{t('common.save')}</span>
    <span class="btn btn-secondary">{t('common.cancel')}</span>
    <span class="btn btn-ghost">{t('common.open')}</span>
  </div>
{:else if part === 'icons'}
  <div class="wrap">
    <span class="btn-icon"><Icon name="rename" size={16} /></span>
    <span class="btn-icon open"><Icon name="rename" size={16} /></span>
  </div>
{:else if part === 'field'}
  <div class="field empty">{t('common.name')}</div>
  <div class="field focused">{t('theme.sampleField')}</div>
  <div class="field wrong">feature/</div>
{:else if part === 'menu'}
  <div class="menu">
    <span>{t('common.rename')}</span>
    <span class="hovered">{t('theme.samplePin')}</span>
    <span class="picked">{t('theme.sampleOrder')}</span>
  </div>
{:else if part === 'dialog'}
  <div class="scrim">
    <div class="dialog">
      <b>{t('theme.sampleDialog')}</b>
      <p>{t('theme.sampleDialogText')}</p>
      <div class="wrap end"><span class="btn btn-secondary">{t('common.cancel')}</span><span class="btn btn-primary">{t('common.archive')}</span></div>
    </div>
  </div>
{:else if part === 'diff'}
  <div class="code"><DiffView hunks={HUNKS} /></div>
{:else if part === 'failure'}
  {#if failure.kind === 'error'}<ErrorCard {agent} entry={failure} />{/if}
{:else if part === 'pulls'}
  <div class="wrap wide">
    {@render pull(418, 'good', t('theme.pullOpen'))}
    {@render pull(412, 'review', t('theme.pullReview'))}
    {@render pull(409, 'merged', t('theme.pullMerged'))}
    {@render pull(403, 'bad', t('theme.pullFailed'))}
  </div>
{:else if part === 'ticket'}
  <span class="ticket"><i>J</i><b>SHOP-214</b><span>{t('theme.sampleWorking')}</span></span>
{:else if part === 'card'}
  <div class="task"><b>{t('theme.sampleWorking')}</b><span>{t('theme.sampleCard')}</span></div>
  <div class="add">{t('board.addTaskButton')}</div>
{/if}

<style>
  .wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .wide {
    gap: 16px;
  }

  .end {
    justify-content: flex-end;
  }

  .agent {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 6px;
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .tile {
    flex: none;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--surface-3);
  }

  .body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .name {
    font-weight: 600;
  }

  .state {
    font-size: 12px;
    color: var(--text-dim);
  }

  .working .tile {
    background: color-mix(in srgb, var(--ok) 14%, transparent);
  }

  .done .name {
    color: var(--text-3);
  }

  .current {
    background: var(--surface-4);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .current .name {
    color: var(--text-strong);
  }

  .waiting {
    background: var(--wait-bg);
    box-shadow: inset 0 0 0 1px var(--wait-border);
  }

  .waiting .tile {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .waiting .tile :global(.dot) {
    box-shadow: none;
  }

  .waiting .name {
    color: var(--wait-text);
  }

  .waiting .state {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--accent-soft);
  }

  .error {
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
  }

  .error .tile {
    background: color-mix(in srgb, var(--err) 16%, transparent);
  }

  .error .state {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--err-text);
  }

  .header {
    flex: 1;
    display: flex;
    align-items: center;
    padding: 12px 16px;
    background: var(--bg-app);
    border-bottom: 1px solid var(--border);
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 6px;
    background: var(--bg-tabs);
  }

  .tab {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 30px;
    padding: 0 14px 0 12px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--project) 55%, transparent);
    color: var(--text-muted);
  }

  .tab i {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    background: var(--project);
  }

  .tab.here {
    background: color-mix(in srgb, var(--project) 16%, transparent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--project) 75%, transparent),
      0 0 18px color-mix(in srgb, var(--project) 28%, transparent);
    color: var(--text-strong);
    font-weight: 600;
  }

  .count {
    display: grid;
    place-items: center;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 4px;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 11.5px;
    font-weight: 700;
  }

  .aside {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 16px;
    background: var(--bg-sidebar);
  }

  .aside b {
    flex: 1;
    font-weight: 600;
  }

  .new {
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 12px;
    border: 1px dashed var(--border-dashed);
    border-radius: 4px;
    color: var(--text-2);
    font-weight: 500;
  }

  .area {
    flex: 1;
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr);
    background: var(--bg-main);
  }

  .area p {
    margin: 0;
    padding: 16px;
    line-height: 1.6;
  }

  .rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border-right: 1px solid var(--border);
    background: var(--bg-rail);
  }

  .rail i {
    width: 10px;
    height: 2px;
    border-radius: 1px;
    background: var(--text-faint);
  }

  .rail i.here {
    width: 18px;
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
  }

  .user {
    align-self: flex-end;
    max-width: 540px;
    padding: 12px 16px;
    border-radius: 6px 6px 2px 6px;
    background: var(--accent);
    color: var(--accent-ink);
    line-height: 1.5;
  }

  .reply {
    padding: 12px 16px;
    border-radius: 6px;
    background: var(--surface-1);
    line-height: 1.65;
  }

  .turn {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 11.5px var(--mono);
    color: var(--text-dim);
  }

  .turn :global(svg.icon) {
    color: var(--done);
    stroke-width: 2.5;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    border-radius: 6px;
    background: var(--surface-2);
  }

  .bar.recording {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--recording) 55%, transparent);
  }

  .placeholder {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-faint);
  }

  .mic {
    background: color-mix(in srgb, var(--recording) 16%, var(--surface-4));
    color: var(--recording);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--recording) 60%, transparent);
  }

  .heard {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--text-dim);
  }

  .heard i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--recording);
  }

  .heard b {
    font: 11.5px var(--mono);
    color: var(--text-2);
  }

  .mode {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--tone) 13%, transparent);
    color: var(--tone);
    font-size: 12px;
    font-weight: 600;
  }

  .segments {
    align-self: flex-start;
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .segments span {
    display: flex;
    align-items: center;
    height: 26px;
    padding: 0 10px;
    border-radius: 3px;
    font-size: 12px;
    color: var(--text-2);
  }

  .segments .on {
    background: var(--advisor-bg);
    box-shadow: inset 0 0 0 1px var(--advisor-line);
    color: var(--advisor-text);
  }

  .btn-icon.open {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .field {
    display: flex;
    align-items: center;
  }

  .field.empty {
    color: var(--text-faint);
  }

  .field.focused {
    box-shadow: inset 0 0 0 2px var(--border-focus);
  }

  .field.wrong {
    box-shadow: inset 0 0 0 2px var(--err);
  }

  .code {
    flex: 1;
    background: var(--bg-app);
  }

  .menu {
    align-self: flex-start;
    min-width: 220px;
    display: flex;
    flex-direction: column;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    color: var(--text-strong);
  }

  .menu span {
    min-height: 34px;
    padding: 7px 10px;
    border-radius: 4px;
  }

  .menu .hovered {
    background: var(--menu-hover);
  }

  .menu .picked {
    color: var(--accent-soft);
    font-weight: 600;
  }

  .scrim {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 20px;
    background: var(--overlay);
  }

  .dialog {
    width: 100%;
    max-width: 440px;
    padding: 20px 22px 18px;
    border-radius: 8px;
    background: var(--bg-main);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 30px 80px rgba(0, 0, 0, 0.6);
    color: var(--text-2);
  }

  .dialog b {
    font-size: 16px;
    color: var(--text-strong);
  }

  .dialog p {
    margin: 10px 0 18px;
    line-height: 1.55;
  }

  .pull {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px 1px 4px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--tone) 18%, transparent);
    color: var(--tone);
    font: 600 11px var(--mono);
  }

  .good {
    --tone: var(--ok);
  }

  .bad {
    --tone: var(--err);
  }

  .merged {
    --tone: var(--merged);
  }

  .review {
    --tone: var(--remote-dot);
    color: var(--remote-text);
  }

  .ticket {
    align-self: flex-start;
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px 0 6px;
    border-radius: 4px;
    background: var(--surface-3);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .ticket i {
    flex: none;
    width: 14px;
    height: 14px;
    display: grid;
    place-items: center;
    border-radius: 3px;
    background: var(--jira);
    color: white;
    font: 700 9px var(--sans);
  }

  .ticket b {
    font: 600 12px var(--mono);
    color: var(--text-strong);
  }

  .ticket span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .task {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    border-radius: 6px;
    background: var(--surface-1);
  }

  .task b {
    font-weight: 600;
  }

  .task span {
    font-size: 12.5px;
    color: var(--text-dim);
  }

  .add {
    display: grid;
    place-items: center;
    height: 34px;
    border-radius: 6px;
    box-shadow: inset 0 0 0 1px var(--border-dashed);
    color: var(--text-dim);
    font-size: 12.5px;
  }
</style>

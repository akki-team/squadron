<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import { getVersion } from '@tauri-apps/api/app'
  import { invoke } from '@tauri-apps/api/core'
  import { homeDir } from '@tauri-apps/api/path'
  import { ui } from './actions.svelte'
  import { copyText } from './clipboard'
  import HostLogo from './HostLogo.svelte'
  import Icon from './Icon.svelte'
  import InstallDialog from './InstallDialog.svelte'
  import { catalog, checks, extensions, loadCatalog, restartExtension } from './extensions.svelte'
  import { brand, named } from './extension-pages.svelte'
  import ExtensionLogo from './ExtensionLogo.svelte'
  import { projects } from './projects.svelte'
  import { settings } from './settings.svelte'
  import { t } from './i18n/index.svelte'
  import Markdown from './Markdown.svelte'
  import { errorsOf, issueBody, issueUrl, marked, masker, maskedCount, plain, REPO, today } from './troubleshoot'

  type Issue = { number: number; title: string; state: string; html_url: string; comments: number }

  let version = $state('')
  let claude = $state('')
  let system = $state('')
  let log = $state<string[]>([])
  let home = $state('')

  onMount(() => {
    getVersion().then((v) => (version = v)).catch(() => {})
    invoke<string>('claude_version', { path: settings.claude }).then((v) => (claude = v.split(' ')[0])).catch(() => {})
    invoke<{ system: string; log: string[] }>('diagnostics').then((d) => ((system = d.system), (log = d.log))).catch(() => {})
    homeDir().then((h) => (home = h)).catch(() => {})
    invoke<boolean>('can_report').then((v) => (ready = v)).catch(() => {})
    if (!catalog.entries) void loadCatalog()
    readMemory()
    const timer = setInterval(readMemory, 5000)
    return () => clearInterval(timer)
  })

  const MAX = 64 * 1024 * 1024
  let memory = $state<{ app: number | null; pages: number | null; extensions: [string, number][] } | null>(null)
  let restarting = $state('')
  const readMemory = () =>
    invoke<typeof memory>('memory_usage')
      .then((m) => (memory = m))
      .catch(() => {})
  const size = (bytes: number | null | undefined) =>
    bytes == null ? '—' : bytes >= 1024 ** 3 ? t('shell.gigabytesOne', { value: (bytes / 1024 ** 3).toFixed(1) }) : t('shell.megabytes', { value: Math.round(bytes / 1024 ** 2) })
  const heaviest = $derived([...(memory?.extensions ?? [])].sort((a, b) => b[1] - a[1]))
  async function restart(id: string) {
    restarting = id
    await restartExtension(id).catch(() => {})
    restarting = ''
    readMemory()
  }

  const errors = $derived(errorsOf(log))
  const recent = $derived(errors.slice(-3))
  const environment = $derived([`Squadron ${version || '?'}`, system || navigator.platform, `Claude Code ${claude || '?'}`])

  let copied = $state(false)
  async function copy() {
    await copyText([...environment, `${t('trouble.errorsToday')}: ${today(errors)}`].join('\n')).catch(() => {})
    copied = true
    setTimeout(() => (copied = false), 1600)
  }

  const extension = $derived(extensions.list.find((e) => e.id === 'github'))
  const accounts = $derived(extensions.accounts.github ?? [])
  const login = $derived.by(() => {
    for (const a of accounts) {
      const check = checks.github?.[a.id]
      const title = check && !check.running ? check.title : null
      if (title) return typeof title === 'string' ? title : named(title)
    }
    return ''
  })
  const locked = $derived(!accounts.length)
  let signedUp = $state(false)
  let installing = $state(false)
  const entry = $derived(catalog.entries?.find((e) => e.id === 'github'))

  const open = (url: string) => invoke('open_link', { url }).catch(() => {})

  let title = $state('')
  let what = $state('')
  let withSystem = $state(true)
  let withErrors = $state(true)
  let withLog = $state(false)
  let previewing = $state(false)
  let view = $state<'rendered' | 'raw'>('rendered')
  let sent = $state(false)
  let ready = $state(false)
  let posting = $state(false)
  let failed = $state('')
  let posted = $state<{ number: number; url: string } | null>(null)

  let similar = $state<Issue[]>([])
  $effect(() => {
    const words = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).slice(0, 6).join(' ')
    if (!words || locked) return void (similar = [])
    const timer = setTimeout(() => {
      invoke<Issue[]>('similar_issues', { words })
        .then((found) => (similar = found))
        .catch(() => (similar = []))
    }, 600)
    return () => clearTimeout(timer)
  })

  const mask = $derived(masker(home, projects.list.map((p) => ({ name: p.name, path: p.path }))))
  const report = $derived({
    what: mask(what),
    system: withSystem ? environment : undefined,
    errors: withErrors ? recent.map(mask) : undefined,
    log: withLog ? log.map(mask) : undefined,
  })
  const body = $derived(issueBody(report))
  const hidden = $derived(maskedCount(body))

  function browse() {
    void open(issueUrl(title, report))
    sent = true
    setTimeout(() => (sent = false), 2200)
  }

  async function post() {
    posting = true
    try {
      posted = await invoke<{ number: number; url: string }>('report_issue', { title, body: plain(body) })
    } catch (e) {
      failed = String(e)
    } finally {
      posting = false
    }
  }

  function another() {
    posted = null
    failed = ''
    title = ''
    what = ''
  }
</script>

<h3>{t('trouble.install')}</h3>
<div class="options">
  <div class="sys">
    <div><small>Squadron</small><span>{version || '…'}</span></div>
    <div><small>{t('trouble.system')}</small><span>{system || '…'}</span></div>
    <div><small>Claude Code</small><span>{claude || '—'}</span></div>
    <div><small>{t('trouble.errorsToday')}</small><span>{today(errors)}</span></div>
  </div>
  <div class="sysbar">
    {t('trouble.copyHint')}
    <button class="btn btn-ghost" onclick={copy}><Icon name="copy" />{copied ? t('trouble.copied') : t('trouble.copy')}</button>
  </div>
</div>

<h3>{t('trouble.memory')}</h3>
<div class="options">
  <div class="sys three">
    <div><small>Squadron</small><span>{size(memory?.app)}</span></div>
    <div><small>{t('trouble.memoryPages')}</small><span>{size(memory?.pages)}</span></div>
    <div><small>{t('trouble.memoryExtensions')}</small><span>{memory ? size(heaviest.reduce((sum, [, bytes]) => sum + bytes, 0)) : '—'}</span></div>
  </div>
  {#if heaviest.length}
    <div class="mem">
      {#each heaviest as [id, bytes] (id)}
        {@const who = brand(id)}
        <div class="mrow">
          <ExtensionLogo {id} name={who.name} logo={who.logo} size={20} />
          <span class="mname">{who.name}</span>
          <span class="meter" class:full={bytes >= MAX * 0.875}><i style:width="{Math.min(100, (bytes / MAX) * 100)}%"></i></span>
          <span class="msize"><b>{size(bytes)}</b> / {size(MAX)}</span>
          <button class="btn btn-ghost" title={t('trouble.restartTitle')} disabled={restarting === id} onclick={() => restart(id)}><Icon name="retry" />{t('trouble.restart')}</button>
        </div>
      {/each}
    </div>
  {/if}
  <div class="sysbar">{heaviest.length ? t('trouble.memoryNote') : t('trouble.memoryNone')}</div>
</div>

<h3>{t('trouble.report')}</h3>
<div class="options" class:locked>
  {#if posted}
    <div class="card">
      <div class="ghead">
        <span class="mark"><HostLogo host="github" size={18} /></span>
        <span class="label">
          <strong class="ptitle">{title}</strong>
          <small class="pmeta"><Icon name="check" size={12} /><span><span class="num">#{posted.number}</span> {login ? t('trouble.postedBy', { repo: REPO, login }) : t('trouble.posted', { repo: REPO })}</span></small>
        </span>
      </div>
      <div class="cacts">
        <button class="btn btn-primary" onclick={() => posted && open(posted.url)}><Icon name="external" />{t('trouble.openIssue')}</button>
        <button class="btn btn-ghost" onclick={another}>{t('trouble.another')}</button>
      </div>
    </div>
  {:else}
    {#if locked}
      <div class="gate">
        <div class="ghead">
          <span class="mark"><HostLogo host="github" size={18} /></span>
          <span class="label"><strong>{t('trouble.gateTitle')}</strong><small>{t('trouble.gateText')}</small></span>
        </div>
        {@render step(1, signedUp, t('trouble.stepAccount'), t('trouble.stepAccountHint'), t('trouble.opened'), account)}
        {@render step(2, !!extension, t('trouble.stepInstall'), t('trouble.stepInstallHint'), t('trouble.installed'), install)}
        {@render step(3, false, t('trouble.stepAdd'), t('trouble.stepAddHint'), '', add)}
      </div>
    {/if}
    <fieldset disabled={locked}>
      <div class="form">
        <label class="f">{t('trouble.title')}<input class="field" bind:value={title} placeholder={t('trouble.titlePlaceholder')} spellcheck="false" /></label>
        {#if similar.length}
          <div class="similar">
            <div class="shead"><Icon name="info" />{t('trouble.similar', { count: similar.length })}</div>
            {#each similar as issue (issue.number)}
              <div class="issue">
                <span class="state" class:closed={issue.state === 'closed'}></span>
                <span class="num">#{issue.number}</span>
                <span class="t">{issue.title}</span>
                <small>{issue.state === 'closed' ? `${t('trouble.closed')}, ` : ''}{t('trouble.comments', { count: issue.comments })}</small>
                <button class="btn btn-ghost" onclick={() => open(issue.html_url)}><Icon name="external" />{t('trouble.open')}</button>
              </div>
            {/each}
          </div>
        {/if}
        <label class="f">{t('trouble.what')}<textarea class="field" bind:value={what} placeholder={t('trouble.whatPlaceholder')}></textarea></label>
      </div>
      <div class="incl">
        <label class="option">
          <span class="label"><strong>{t('trouble.includeSystem')}</strong><small>{t('trouble.includeSystemHint')}</small></span>
          <input class="switch" type="checkbox" role="switch" bind:checked={withSystem} />
        </label>
        <label class="option">
          <span class="label"><strong>{t('trouble.includeErrors')}</strong><small>{recent.length ? t('trouble.includeErrorsHint', { count: recent.length }) : t('trouble.noErrors')}</small></span>
          <input class="switch" type="checkbox" role="switch" bind:checked={withErrors} disabled={!recent.length} />
        </label>
        <label class="option">
          <span class="label"><strong>{t('trouble.includeLog')}</strong><small>{log.length ? t('trouble.includeLogHint', { count: log.length }) : t('trouble.noLog')}</small></span>
          <input class="switch" type="checkbox" role="switch" bind:checked={withLog} disabled={!log.length} />
        </label>
      </div>
      <div class="preview">
        <div class="phead">
          <button class="ptoggle" aria-expanded={previewing} onclick={() => (previewing = !previewing)}>
            <span class="chevron" class:down={previewing}><Icon name="chevron" size={12} /></span>{t('trouble.preview')}
          </button>
          {#if previewing}
            <div class="seg" role="group" aria-label={t('trouble.preview')}>
              <button aria-pressed={view === 'rendered'} onclick={() => (view = 'rendered')}>{t('trouble.rendered')}</button>
              <button aria-pressed={view === 'raw'} onclick={() => (view = 'raw')}>{t('trouble.markdown')}</button>
            </div>
          {/if}
          <span class="count"><Icon name="eye" />{hidden ? t('trouble.masked', { count: hidden }) : t('trouble.nothingMasked')}</span>
        </div>
        {#if previewing && view === 'raw'}<pre>{@html marked(body)}</pre>{/if}
        {#if previewing && view === 'rendered'}
          <div class="rendered">
            <h4>What happened</h4>
            {#if report.what.trim()}<Markdown text={plain(report.what)} />{:else}<p>…</p>{/if}
            {#if report.system?.length}
              <h4>Environment</h4>
              <ul>{#each report.system as line, i (i)}<li>{line}</li>{/each}</ul>
            {/if}
            {#if report.errors?.length}
              <h4>Recent errors</h4>
              {#each report.errors as error, i (i)}<pre class="code">{@html marked(error)}</pre>{/each}
            {/if}
            {#if report.log?.length}
              <h4>App log (last {report.log.length} lines)</h4>
              <details>
                <summary><span class="chevron"><Icon name="chevron" size={12} /></span>{t('trouble.details')}</summary>
                <pre class="code">{@html marked(report.log.join('\n'))}</pre>
              </details>
            {/if}
          </div>
        {/if}
      </div>
      <div class="send">
        {#if failed}
          <span class="note err"><Icon name="alert" /><span>{t('trouble.postFailed', { error: failed })}</span></span>
        {:else}
          <span class="note">
            <Icon name="info" />
            <span>
              {ready ? t('trouble.postNote', { repo: REPO }) : t('trouble.publicNote', { repo: REPO })}
              {#if !locked && login}{t('trouble.as')} <span class="who"><HostLogo host="github" size={12} />{login}</span>{:else}{t('trouble.withAccount')}{/if}
            </span>
          </span>
        {/if}
        {#if sent}<span class="toast"><Icon name="check" />{t('trouble.opened')}</span>{/if}
        {#if ready && !failed}
          <button class="btn btn-primary" disabled={!title.trim() || posting} onclick={post}>
            {#if posting}<Icon name="spinner" />{t('trouble.posting')}{:else}<HostLogo host="github" size={14} />{t('trouble.postIssue')}{/if}
          </button>
        {:else}
          <button class="btn btn-primary" disabled={!title.trim()} onclick={browse}><Icon name="external" />{t('trouble.openIssue')}</button>
        {/if}
      </div>
    </fieldset>
  {/if}
</div>
{#if installing && entry}<InstallDialog {entry} onclose={() => (installing = false)} />{/if}

{#snippet account()}
  <button class="btn btn-ghost" onclick={() => (open('https://github.com/signup'), (signedUp = true))}><Icon name="external" />{t('trouble.stepAccountGo')}</button>
{/snippet}

{#snippet install()}
  <button class="btn btn-primary" disabled={!entry} onclick={() => (installing = true)}>{t('trouble.stepInstallGo')}</button>
{/snippet}

{#snippet add()}
  <button class={['btn', extension ? 'btn-primary' : 'btn-ghost']} disabled={!extension} onclick={() => (ui.settings = 'ext:github')}>{t('trouble.stepAddGo')}</button>
{/snippet}

{#snippet step(n: number, done: boolean, name: string, hint: string, ok: string, action: Snippet)}
  <div class="step" class:done>
    <span class="n">{#if done}<Icon name="check" />{:else}{n}{/if}</span>
    <span class="label"><strong>{name}</strong><small>{hint}</small></span>
    {#if done}<span class="ok">{ok}</span>{:else}{@render action()}{/if}
  </div>
{/snippet}

<style>
  h3 {
    margin: 6px 0 8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  h3 + .options {
    margin-bottom: 16px;
  }

  .options {
    max-width: 860px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  fieldset {
    margin: 0;
    padding: 0;
    border: none;
    min-width: 0;
  }

  .locked fieldset {
    opacity: 0.5;
  }

  .sys {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
  }

  .sys div {
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .sys div + div {
    border-left: 1px solid var(--border);
  }

  .sys small {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .sys span {
    font: 12.5px var(--mono);
    color: var(--text-3);
  }

  .sys.three {
    grid-template-columns: repeat(3, 1fr);
  }

  .mem {
    border-top: 1px solid var(--border);
  }

  .mrow {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 6px 14px;
  }

  .mrow + .mrow {
    border-top: 1px solid var(--border);
  }

  .mname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }

  .meter {
    flex: none;
    width: 140px;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .meter i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--ok);
    transition: width 0.4s;
  }

  .meter.full i {
    background: var(--err);
  }

  .msize {
    flex: none;
    min-width: 96px;
    text-align: right;
    font: 12px var(--mono);
    color: var(--text-3);
  }

  .msize b {
    font-weight: 600;
    color: var(--text-2);
  }

  .mrow .btn {
    height: 30px;
    padding: 0 12px;
  }

  .sysbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--text-dim);
  }

  .sysbar .btn {
    margin-left: auto;
  }

  .sysbar .btn,
  .issue .btn,
  .step .btn {
    height: 30px;
    padding: 0 12px;
    gap: 6px;
    font-size: 12.5px;
  }

  .gate {
    border-bottom: 1px solid var(--border);
  }

  .ghead {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px;
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: var(--surface-3);
  }

  .label {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .label strong {
    font-size: 13px;
    font-weight: 600;
  }

  .label small {
    font-size: 12px;
    color: var(--text-dim);
  }

  .step {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 48px;
    padding: 6px 14px;
    border-top: 1px solid var(--border);
  }

  .step .n {
    flex: none;
    width: 22px;
    height: 22px;
    margin: 0 6px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--surface-3);
    color: var(--text-2);
    font-size: 11.5px;
    font-weight: 700;
  }

  .step.done .n {
    background: none;
    color: var(--done);
  }

  .step.done strong {
    color: var(--text-muted);
  }

  .step .ok {
    font-size: 12.5px;
    color: var(--done-text);
  }

  .form {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .f {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12.5px;
    color: var(--text-muted);
  }

  .f input {
    height: 38px;
    padding: 0 12px;
    font-size: 13px;
  }

  .f textarea {
    height: 96px;
    padding: 10px 12px;
    resize: vertical;
    font: 13px/1.5 var(--sans);
  }

  .similar {
    border-radius: 6px;
    background: var(--bg-main);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .shead {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    font-size: 12px;
    color: var(--text-dim);
    border-bottom: 1px solid var(--border);
  }

  .issue {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 42px;
    padding: 6px 12px;
  }

  .issue + .issue {
    border-top: 1px solid var(--border);
  }

  .issue .state {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--ok);
  }

  .issue .state.closed {
    background: var(--merged);
  }

  .issue .num {
    font: 12px var(--mono);
    color: var(--text-dim);
  }

  .issue .t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
  }

  .issue small {
    font-size: 12px;
    color: var(--text-dim);
    white-space: nowrap;
  }

  .incl,
  .preview,
  .send {
    border-top: 1px solid var(--border);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 44px;
    padding: 8px 14px;
  }

  .option + .option {
    border-top: 1px solid var(--border);
  }

  .switch {
    appearance: none;
    flex: none;
    position: relative;
    width: 32px;
    height: 18px;
    margin: 0;
    border-radius: 999px;
    background: var(--surface-5);
    cursor: pointer;
    transition: background 0.15s;
  }

  .switch::before {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--text-dim);
    transition: transform 0.15s;
  }

  .switch:checked {
    background: var(--accent);
  }

  .switch:checked::before {
    transform: translateX(14px);
    background: var(--ink);
  }

  .switch:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .switch:focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: 2px;
  }

  .phead {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-right: 14px;
  }

  .phead:hover {
    background: var(--surface-2);
  }

  .seg {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 4px;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .seg button {
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    font-size: 12px;
    color: var(--text-muted);
  }

  .seg button[aria-pressed='true'] {
    background: var(--surface-4);
    color: var(--text);
    font-weight: 600;
  }

  .ptoggle {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 40px;
    padding: 0 14px;
    color: var(--text-muted);
    font-size: 12.5px;
    text-align: left;
  }

  .chevron {
    display: grid;
    color: var(--text-dim);
    transform: rotate(-90deg);
  }

  .chevron.down {
    transform: none;
  }

  .count {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-dim);
  }

  pre {
    margin: 0;
    padding: 12px 14px;
    max-height: 260px;
    overflow: auto;
    background: var(--bg-app);
    border-top: 1px solid var(--border);
    font: 12px/20px var(--mono);
    color: var(--text-3);
    white-space: pre-wrap;
    user-select: text;
  }

  .rendered {
    padding: 14px 18px;
    max-height: 420px;
    overflow: auto;
    background: var(--bg-app);
    border-top: 1px solid var(--border);
    font-size: 13.5px;
    line-height: 1.6;
    user-select: text;
  }

  .rendered > :first-child {
    margin-top: 0;
  }

  .rendered > :last-child {
    margin-bottom: 0;
  }

  .rendered h4 {
    margin: 14px 0 6px;
    font-size: 15.5px;
    font-weight: 700;
    line-height: 1.4;
  }

  .rendered p,
  .rendered ul,
  .rendered details,
  .rendered .code {
    margin: 0 0 10px;
  }

  .rendered ul {
    padding-left: 18px;
  }

  .rendered li + li {
    margin-top: 2px;
  }

  .rendered .code {
    max-height: none;
    padding: 12px 14px;
    border-top: none;
    border-radius: 4px;
    background: var(--bg-main);
    box-shadow: inset 0 0 0 1px var(--border);
    overflow-x: auto;
    font: 12.5px/1.55 var(--mono);
    color: var(--text-2);
    white-space: pre;
  }

  .rendered summary {
    display: flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    padding: 2px 0;
    cursor: pointer;
    list-style: none;
    color: var(--text-muted);
    font-size: 13px;
  }

  .rendered summary::-webkit-details-marker {
    display: none;
  }

  .rendered details[open] summary {
    margin-bottom: 8px;
  }

  .rendered details[open] .chevron {
    transform: none;
  }

  pre :global(mark) {
    padding: 0 3px;
    border-radius: 3px;
    background: var(--surface-3);
    color: var(--text-muted);
  }

  .send {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
  }

  .note {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--text-dim);
  }

  .note > :global(svg) {
    flex: none;
  }

  .note.err {
    color: var(--err-text);
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-bottom: 18px;
  }

  .label .ptitle {
    font-size: 15px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pmeta {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .pmeta > :global(svg) {
    color: var(--done);
  }

  .card .num {
    font: 12.5px var(--mono);
    color: var(--text-muted);
  }

  .cacts {
    display: flex;
    gap: 10px;
    padding: 0 14px;
  }

  .cacts .btn,
  .send .btn-primary {
    height: 36px;
    gap: 8px;
    padding: 0 16px;
  }

  .btn-primary :global(svg) {
    color: inherit;
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border-radius: 3px;
    background: var(--surface-3);
    color: var(--text-2);
    font-size: 12px;
    font-weight: 600;
    vertical-align: middle;
  }

  .who :global(svg) {
    color: inherit;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--done-text);
  }

</style>

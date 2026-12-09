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
  import { catalog, checks, extensions, loadCatalog } from './extensions.svelte'
  import { named } from './extension-pages.svelte'
  import { projects } from './projects.svelte'
  import { settings } from './settings.svelte'
  import { t } from './i18n/index.svelte'
  import { errorsOf, issueBody, issueUrl, marked, masker, maskedCount, REPO, today } from './troubleshoot'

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
    if (!catalog.entries) void loadCatalog()
  })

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
  let sent = $state(false)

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

  function send() {
    void open(issueUrl(title, report))
    sent = true
    setTimeout(() => (sent = false), 2200)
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

<h3>{t('trouble.report')}</h3>
<div class="options" class:locked>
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
      <button class="ptoggle" aria-expanded={previewing} onclick={() => (previewing = !previewing)}>
        <span class="chevron" class:down={previewing}><Icon name="chevron" size={12} /></span>{t('trouble.preview')}
        <span class="count"><Icon name="eye" />{hidden ? t('trouble.masked', { count: hidden }) : t('trouble.nothingMasked')}</span>
      </button>
      {#if previewing}<pre>{@html marked(body)}</pre>{/if}
    </div>
    <div class="send">
      <span class="note">
        <Icon name="info" />
        <span>
          {t('trouble.publicNote', { repo: REPO })}
          {#if !locked && login}{t('trouble.as')} <span class="who"><HostLogo host="github" size={12} />{login}</span>{:else}{t('trouble.withAccount')}{/if}
        </span>
      </span>
      {#if sent}<span class="toast"><Icon name="check" />{t('trouble.opened')}</span>{/if}
      <button class="btn btn-primary" disabled={!title.trim()} onclick={send}><Icon name="external" />{t('trouble.openIssue')}</button>
    </div>
  </fieldset>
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

  .ptoggle {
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

  .ptoggle:hover:not(:disabled) {
    background: var(--surface-2);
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
    margin-left: auto;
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

  .send .btn-primary {
    height: 36px;
    gap: 8px;
    padding: 0 16px;
  }
</style>

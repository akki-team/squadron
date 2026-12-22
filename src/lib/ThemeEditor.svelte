<script lang="ts">
  import { tick } from 'svelte'
  import { contrast, fade, hexOf, rgba } from './color'
  import ColorPicker from './ColorPicker.svelte'
  import Icon from './Icon.svelte'
  import Select from './Select.svelte'
  import ThemePreview from './ThemePreview.svelte'
  import { errorText, t, type Key } from './i18n/index.svelte'
  import { editor, saveDraft, type Draft } from './themeDraft.svelte'
  import { PARTS, type PartColor } from './themeParts'
  import { MAIN_COLORS, mainOf, sameColor, themeVars, type MainColor, type Vars } from './themes'

  let { draft = $bindable(), bases }: { draft: Draft; bases: { id: string; name: string; vars: Vars }[] } = $props()

  type Row = { id: string; label: string; value: string; base: string; main?: string; behind?: string; edited: boolean; note: string; set: (color: string) => void; reset: () => void; follow?: () => void }

  const MAIN: { key: MainColor; label: Key; use: Key; behind?: string }[] = [
    { key: 'bg', label: 'theme.keyBg', use: 'theme.keyBgUse' },
    { key: 'text', label: 'theme.keyText', use: 'theme.keyTextUse', behind: 'bg-main' },
    { key: 'accent', label: 'theme.keyAccent', use: 'theme.keyAccentUse', behind: 'bg-main' },
    { key: 'ok', label: 'theme.keyOk', use: 'theme.keyOkUse', behind: 'bg-main' },
    { key: 'done', label: 'theme.keyDone', use: 'theme.keyDoneUse', behind: 'bg-main' },
    { key: 'err', label: 'theme.keyErr', use: 'theme.keyErrUse', behind: 'bg-main' },
  ]
  const READABLE = 3
  const FIRST = '-'

  const base = $derived(bases.find((b) => b.id === draft.base) ?? bases[0])
  const vars = $derived(themeVars(draft, base.vars))
  const plain = $derived(themeVars({ keys: draft.keys, over: {} }, base.vars))
  const painted = $derived(Object.entries(vars).map(([name, value]) => `--${name}: ${value}`).join('; '))

  let root: HTMLElement
  let samples: Record<string, HTMLElement> = $state({})
  let group = $state<Key | null>(null)
  let open = $state('')
  let undo = $state.raw<Pick<Draft, 'keys' | 'over'> | null>(null)
  let error = $state('')
  let saving = $state(false)

  const clean = $derived(!Object.keys(draft.over).length && MAIN.every(({ key }) => sameColor(draft.keys[key], base.vars[MAIN_COLORS[key]])))
  const differs = (token: string) => !sameColor(vars[token], base.vars[token])

  function change(edit: () => void) {
    undo = null
    edit()
  }

  function toBase(tokens: string[]) {
    change(() => {
      for (const token of tokens) {
        delete draft.over[token]
        if (!sameColor(plain[token], base.vars[token])) draft.over[token] = base.vars[token]
      }
    })
  }

  function resetAll() {
    if (undo) {
      Object.assign(draft, undo)
      undo = null
      return
    }
    undo = $state.snapshot({ keys: draft.keys, over: draft.over })
    draft.keys = mainOf(base.vars)
    draft.over = {}
  }

  function startFrom(id: string) {
    const next = bases.find((b) => (b.id || FIRST) === id)!
    change(() => {
      draft.base = next.id
      draft.keys = mainOf(next.vars)
      draft.over = {}
    })
  }

  const flat = (rules: CSSRuleList): CSSStyleRule[] => [...rules].flatMap((rule) => (rule instanceof CSSStyleRule ? [rule] : 'cssRules' in rule ? flat(rule.cssRules as CSSRuleList) : []))

  function rulesWith(token: string) {
    return [...document.styleSheets].flatMap((sheet) => {
      try {
        return flat(sheet.cssRules).filter((rule) => rule.cssText.includes(`var(--${token})`) || rule.cssText.includes(`var(--${token},`))
      } catch {
        return []
      }
    })
  }

  function usedBy(token: string, except: string) {
    const selectors = rulesWith(token).map((rule) => rule.selectorText)
    return PARTS.flatMap((g) => g.parts)
      .filter((part) => part.id !== except && (part.colors.some(([, name]) => name === token) || selectors.some((selector) => samples[part.id]?.querySelector(selector))))
      .map((part) => t(part.name))
  }

  const main = $derived(
    MAIN.map(({ key, label, use, behind }): Row => {
      const token = MAIN_COLORS[key]
      const set = (color: string) =>
        change(() => {
          delete draft.over[token]
          draft.keys[key] = color
        })
      return { id: key, label: t(label), value: draft.keys[key], base: hexOf(base.vars[token]), behind, edited: false, note: t('theme.keyShades', { use: t(use) }), set, reset: () => set(hexOf(base.vars[token])) }
    }),
  )

  const rowOf = (part: string, [label, token, behind]: PartColor): Row => ({
    id: `${part}.${token}`,
    label: t(label),
    value: hexOf(vars[token]),
    base: hexOf(base.vars[token]),
    main: hexOf(plain[token]),
    behind,
    edited: token in draft.over,
    note: '',
    set: (color) =>
      change(() => {
        const alpha = rgba(vars[token])[3]
        draft.over[token] = alpha < 1 ? fade(color, alpha) : color
      }),
    reset: () => toBase([token]),
    follow: () => change(() => delete draft.over[token]),
  })

  function note(row: Row) {
    if (row.note) return row.note
    const [part, token] = row.id.split('.')
    const list = usedBy(token, part).join(', ')
    return list ? t('theme.alsoChanges', { list }) : t('theme.changesNothing')
  }

  async function toggle(row: Row, button: HTMLElement) {
    const top = button.getBoundingClientRect().top
    open = open === row.id ? '' : row.id
    await tick()
    let scroller = root.parentElement
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement
    scroller?.scrollBy(0, button.getBoundingClientRect().top - top)
  }

  function keys(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return
    e.preventDefault()
    e.stopPropagation()
    const id = open
    open = ''
    root.querySelector<HTMLElement>(`[data-color="${id}"]`)?.focus()
  }

  async function save(e: SubmitEvent) {
    e.preventDefault()
    if (!draft.name.trim() || saving) return
    saving = true
    error = ''
    try {
      await saveDraft(base.vars)
    } catch (failed) {
      error = errorText(failed)
    } finally {
      saving = false
    }
  }

  function show(name: Key | null) {
    open = ''
    group = name
  }
</script>

{#snippet picker(row: Row)}
  {@const ratio = row.behind ? contrast(row.value, vars[row.behind]) : READABLE}
  <div class="pop" role="group" aria-label={t('theme.picker')}>
    <ColorPicker
      value={row.value}
      onpick={row.set}
      choices={[
        { name: base.name, color: row.base, onpick: row.reset },
        ...(row.follow && row.main && row.main !== row.base ? [{ name: t('theme.mainColors'), color: row.main, onpick: row.follow }] : []),
      ]}
    />
    <p>{note(row)}</p>
    {#if ratio < READABLE}<p class="warn" role="status">{t('theme.hardToRead', { ratio: ratio.toFixed(1) })}</p>{/if}
  </div>
{/snippet}

{#snippet color(row: Row, changed: boolean)}
  <div class="row">
    <button type="button" class="color" class:edited={row.edited} data-color={row.id} aria-expanded={open === row.id} onclick={(e) => toggle(row, e.currentTarget)}>
      <span class="swatch" style:background={row.value}></span><span class="label">{row.label}</span><span class="hex">{row.value}</span>
    </button>
    <button type="button" class="back" class:off={!changed} disabled={!changed} title={t('theme.backTo', { color: row.label, theme: base.name })} aria-label={t('theme.backTo', { color: row.label, theme: base.name })} onclick={row.reset}><Icon name="retry" /></button>
  </div>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="editor" bind:this={root} onkeydown={keys}>
  <form class="top" onsubmit={save}>
    <label class="name">{t('common.name')}<input class="field" bind:value={draft.name} maxlength="60" spellcheck="false" /></label>
    <div class="from">{t('theme.startFrom')}<Select value={base.id || FIRST} options={bases.map((b) => ({ value: b.id || FIRST, label: b.name }))} label={t('theme.startFrom')} onpick={startFrom} /></div>
    <button type="button" class="btn btn-secondary" onclick={() => (editor.draft = null)}>{t('common.cancel')}</button>
    <button class="btn btn-primary" disabled={!draft.name.trim() || saving}>{t('theme.saveTheme')}</button>
  </form>
  {#if error}<p class="warn" role="alert">{error}</p>{/if}

  <div class="heading">
    <h3>{t('theme.mainColors')}</h3>
    <button type="button" class="small" class:off={clean && !undo} disabled={clean && !undo} onclick={resetAll}><Icon name="retry" size={12} />{undo ? t('theme.undo') : t('theme.resetAll', { theme: base.name })}</button>
  </div>
  <p class="help">{t('theme.mainColorsHint')}</p>
  <div class="main">
    {#each main as row (row.id)}{@render color(row, !sameColor(row.value, row.base))}{/each}
    {#each main as row (row.id)}{#if open === row.id}{@render picker(row)}{/if}{/each}
  </div>

  <h3>{t('theme.components')}</h3>
  <div class="nav">
    <div class="segments" role="group" aria-label={t('theme.groups')}>
      <button type="button" aria-pressed={!group} onclick={() => show(null)}>{t('theme.all')}</button>
      {#each PARTS as g (g.name)}<button type="button" aria-pressed={group === g.name} onclick={() => show(g.name)}>{t(g.short)}</button>{/each}
    </div>
  </div>

  {#each PARTS as g (g.name)}
    <section hidden={!!group && group !== g.name}>
      {#if !group}<h3>{t(g.name)}</h3>{/if}
      {#each g.parts as part (part.id)}
        {@const changed = part.colors.some(([, token]) => differs(token))}
        <div class="part">
          <div class="sample {part.zone ?? ''}" style={painted} inert bind:this={samples[part.id]}><div class="inner"><ThemePreview part={part.id} /></div></div>
          <div class="colors">
            <div class="title">
              <strong>{t(part.name)}</strong>
              <button type="button" class="small" class:off={!changed} disabled={!changed} title={t('theme.resetPart', { name: t(part.name) })} onclick={() => toBase(part.colors.map(([, token]) => token))}><Icon name="retry" size={12} />{t('theme.reset')}</button>
            </div>
            {#each part.colors as entry (entry[1])}
              {@const row = rowOf(part.id, entry)}
              {@render color(row, differs(entry[1]))}
              {#if open === row.id}{@render picker(row)}{/if}
            {/each}
          </div>
        </div>
      {/each}
    </section>
  {/each}
</div>

<style>
  .editor {
    flex: none;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 16px;
    container: theme-editor / inline-size;
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px;
  }

  .name,
  .from {
    display: flex;
    flex-direction: column;
    gap: 5px;
    color: var(--text-dim);
    font-size: 12px;
  }

  .name {
    flex: 1 1 170px;
    min-width: 0;
  }

  .from {
    flex: 0 1 190px;
  }

  .name .field {
    height: 36px;
    padding: 0 12px;
    color: var(--text);
    font-size: 13.5px;
  }

  .top .btn {
    height: 36px;
  }

  h3 {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .editor > h3 {
    margin-top: 8px;
  }

  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: -8px;
  }

  .heading h3 {
    flex: 1;
  }

  .help {
    margin: 0;
    color: var(--text-dim);
    font-size: 12.5px;
  }

  .small {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px;
    border-radius: 4px;
    background: var(--surface-4);
    color: var(--text-2);
    font-size: 12.5px;
  }

  .small:hover {
    background: var(--surface-5);
    color: var(--text-strong);
  }

  .off {
    visibility: hidden;
  }

  .main {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
  }

  .color {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 32px;
    padding: 4px 8px;
    border-radius: 4px;
    text-align: left;
  }

  .color:hover {
    background: var(--surface-3);
  }

  .color[aria-expanded='true'] {
    background: var(--surface-4);
  }

  .swatch {
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18);
  }

  .label {
    flex: 1;
    min-width: 0;
    color: var(--text-2);
    font-size: 12.5px;
  }

  .hex {
    flex: none;
    color: var(--text-dim);
    font: 12px var(--mono);
  }

  .edited .label,
  .color[aria-expanded='true'] .label {
    color: var(--text-strong);
  }

  .edited .label {
    font-weight: 600;
  }

  .edited .hex {
    color: var(--text);
  }

  .back {
    flex: none;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    color: var(--text-dim);
  }

  .back:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .main .row {
    position: relative;
  }

  .main .color {
    padding: 8px 36px 8px 10px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .main .color:hover {
    background: var(--surface-2);
  }

  .main .color[aria-expanded='true'] {
    background: var(--surface-4);
  }

  .main .back {
    position: absolute;
    right: 6px;
  }

  .pop {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 2px 0 6px;
    padding: 12px;
    border-radius: 4px;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .main .pop {
    width: 100%;
    max-width: 320px;
    margin: 0;
  }

  .pop p {
    margin: 0;
    color: var(--text-dim);
    font-size: 12px;
  }

  .warn,
  .pop .warn {
    margin: 0;
    color: var(--err-text);
  }

  .nav {
    position: sticky;
    top: -14px;
    z-index: 25;
    margin: -8px 0;
    padding: 8px 0;
    background: var(--bg-main);
  }

  .segments {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .segments button {
    flex: 1 1 auto;
    height: 28px;
    padding: 0 6px;
    border-radius: 3px;
    color: var(--text-2);
    font-size: 12px;
    white-space: nowrap;
  }

  .segments button:hover {
    color: var(--text-strong);
  }

  .segments button[aria-pressed='true'] {
    background: var(--text);
    color: var(--ink);
    font-weight: 700;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  section[hidden] {
    display: none;
  }

  section + section {
    margin-top: 8px;
  }

  .part {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 280px;
    border-radius: 6px;
    background: var(--surface-1);
    box-shadow: inset 0 0 0 1px var(--border);
  }

  .sample {
    min-width: 0;
    display: flex;
    flex-direction: column;
    margin: 1px;
    padding: 16px;
    overflow: clip;
    border-radius: 5px 0 0 5px;
    background: var(--bg-main);
    color: var(--text);
  }

  .sample.side {
    background: var(--bg-sidebar);
  }

  .sample.flush {
    padding: 0;
  }

  .inner {
    position: sticky;
    top: 60px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .flush .inner {
    position: static;
    flex: 1;
    gap: 0;
  }

  .colors {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 10px 8px;
  }

  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
    padding: 0 0 4px 8px;
  }

  .title strong {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    font-weight: 600;
  }

  @container theme-editor (max-width: 640px) {
    .main {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container theme-editor (max-width: 570px) {
    .name {
      flex-basis: 100%;
    }

    .from {
      flex: 1 1 170px;
    }

    .segments {
      display: grid;
      grid-template-columns: repeat(20, minmax(0, 1fr));
    }

    .segments button {
      grid-column: span 4;
      padding: 0 2px;
    }

    .segments button:nth-child(n + 6) {
      grid-column: span 5;
    }

    .part {
      grid-template-columns: minmax(0, 1fr);
    }

    .sample {
      border-radius: 5px 5px 0 0;
    }

    .inner {
      position: static;
    }
  }
</style>

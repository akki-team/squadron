<script lang="ts">
  import { viewShown } from './shownView'
  import { invoke } from '@tauri-apps/api/core'
  import { ask } from './asking.svelte'
  import { tick, untrack } from 'svelte'
  import { ofProject } from './agents.svelte'
  import CodeEditor, { forget, languageOf, type Goto } from './CodeEditor.svelte'
  import { changedFiles, type Changes } from './diff'
  import { openFile, remember, workspace, type OpenFile } from './editor.svelte'
  import FileTree, { type Change, type Dragging, type Editing, type Field } from './FileTree.svelte'
  import Icon from './Icon.svelte'
  import Markdown from './Markdown.svelte'
  import { layout, setEditorTreeWidth } from './layout.svelte'
  import { projects } from './projects.svelte'
  import { drag } from './resize'
  import { hint, shortcut } from './settings.svelte'
  import { label, native } from './shortcuts'
  import OpenWith from './OpenWith.svelte'
  import QuickOpen from './QuickOpen.svelte'
  import SidePanel from './SidePanel.svelte'
  import { calls, relative } from './stream'
  import { errorText, list, t } from './i18n/index.svelte'

  let { project: folder, changes, onclose }: { project: string; changes: Changes | null; onclose: () => void } = $props()

  const project = untrack(() => folder)
  const ws = workspace(project)
  const root = $derived(projects.list.find((p) => p.path === project))
  const keyOf = (path: string) => `${project}\n${path}`
  const pathOf = (key: string) => key.slice(project.length + 1)

  let editor = $state<ReturnType<typeof CodeEditor> | null>(null)
  let cursor = $state({ line: 1, col: 1 })
  let notice = $state('')
  let quick = $state(false)
  let tree = $state<HTMLElement>()
  let body = $state<HTMLElement>()
  let revision = $state(0)
  let editing = $state<Editing | null>(null)
  let menu = $state<{ path: string; dir: boolean; x: number; y: number } | null>(null)
  let dragging = $state<Dragging | null>(null)
  let ghost = $state({ x: 0, y: 0 })
  let pressed: { path: string; x: number; y: number } | null = null
  let dropped = false
  let busy = false

  const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
  const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
  const join = (folder: string, name: string) => (folder ? `${folder}/${name}` : name)
  const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)

  const touched = $derived.by(() => {
    const map = new Map<string, string[]>()
    for (const a of ofProject(project))
      for (const f of changedFiles(calls(a))) {
        const path = relative(a, f.path)
        map.set(path, [...new Set([...(map.get(path) ?? []), a.name])])
      }
    return map
  })
  const status = $derived.by(() => {
    const map = new Map<string, Change>()
    if (changes) for (const f of changes.files) map.set(f.path, f.status === 'A' ? 'added' : f.status === 'D' ? 'deleted' : 'modified')
    else
      for (const a of ofProject(project))
        for (const f of changedFiles(calls(a))) map.set(relative(a, f.path), f.baseline === null ? 'added' : 'modified')
    return map
  })
  const folders = $derived.by(() => {
    const map = new Map<string, Set<Change>>()
    for (const [path, change] of status) {
      const parts = path.split('/')
      for (let i = 1; i < parts.length; i++) {
        const dir = parts.slice(0, i).join('/')
        if (!map.has(dir)) map.set(dir, new Set())
        map.get(dir)!.add(change)
      }
    }
    return map
  })
  const active = $derived(ws.files.find((f) => f.path === ws.active))
  const kind = $derived(active ? (languageOf(active.path.split('/').pop()!)?.name ?? t('shell.plainText')) : '')
  const authors = $derived(active ? (touched.get(active.path) ?? []) : [])
  const format = $derived(active ? (/\.(md|markdown|mdx)$/i.test(active.path) ? 'markdown' : /\.html?$/i.test(active.path) ? 'html' : '') : '')
  const previewing = $derived(!!format && !!active && ws.preview.includes(active.path))

  function flip() {
    if (!active) return
    ws.preview = previewing ? ws.preview.filter((p) => p !== active.path) : [...ws.preview, active.path]
    remember(project)
  }

  const open = (path: string, activate = true) => openFile(project, path, activate)

  function pick(path: string, goto: Goto | null) {
    quick = false
    ws.goto = goto && { path, goto }
    open(path)
  }

  const inView = viewShown()

  function keys(event: KeyboardEvent) {
    if (!inView()) return
    if (event.key === 'Escape' && dragging) return (event.preventDefault(), (pressed = null), (dragging = null))
    if (shortcut(event) !== 'quickOpen' || document.querySelector('dialog[open]')) return
    event.preventDefault()
    quick = !quick
  }

  async function shut(file: OpenFile) {
    if (file.dirty && !(await ask(t('shell.discardAsk', { path: file.path }), { title: t('shell.unsavedChanges'), kind: 'warning', okLabel: t('shell.discard'), cancelLabel: t('shell.keepEditing') })))
      return
    const at = ws.files.indexOf(file)
    ws.files.splice(at, 1)
    forget(keyOf(file.path))
    if (ws.active === file.path) ws.active = ws.files[Math.min(at, ws.files.length - 1)]?.path ?? ''
    remember(project)
  }

  function toggle(path: string) {
    ws.expanded = ws.expanded.includes(path) ? ws.expanded.filter((p) => p !== path) : [...ws.expanded, path]
    remember(project)
  }

  function expand(folder: string) {
    const more: string[] = []
    for (let at = folder; at; at = parentOf(at)) if (!ws.expanded.includes(at)) more.push(at)
    if (!more.length) return
    ws.expanded = [...ws.expanded, ...more]
    remember(project)
  }

  function showMenu(event: MouseEvent, path: string, dir: boolean) {
    event.preventDefault()
    event.stopPropagation()
    if (busy || dragging) return
    const box = body!.getBoundingClientRect()
    menu = { path, dir, x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function fit(node: HTMLElement) {
    const box = body!.getBoundingClientRect()
    node.style.left = `${Math.max(4, Math.min(menu!.x, box.width - node.offsetWidth - 8))}px`
    node.style.top = `${Math.max(4, Math.min(menu!.y, box.height - node.offsetHeight - 8))}px`
    node.querySelector('button')?.focus()
  }

  function menuKeys(event: KeyboardEvent) {
    const items = [...(event.currentTarget as HTMLElement).querySelectorAll('button')]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step) (event.preventDefault(), items[(at + step + items.length) % items.length].focus())
    else if (event.key === 'Escape' || event.key === 'Tab') (event.preventDefault(), event.stopPropagation(), (menu = null))
  }

  function act(what: 'file' | 'folder' | 'rename' | 'delete', path: string, dir: boolean) {
    menu = null
    if (busy) return
    if (what === 'delete') return remove(path, dir)
    if (what === 'rename') return (editing = { mode: 'rename', folder: parentOf(path), path, error: '' })
    const folder = dir ? path : parentOf(path)
    expand(folder)
    editing = { mode: what, folder, path: '', error: '' }
  }

  function rowKeys(event: KeyboardEvent, path: string, dir: boolean) {
    if (event.key === 'F2') (event.preventDefault(), act('rename', path, dir))
    else if (event.key === 'Delete') (event.preventDefault(), act('delete', path, dir))
  }

  function check(name: string, rename: boolean) {
    const parts = name.split('/')
    if (!name) return t('shell.nameEmpty')
    if (rename && parts.length > 1) return t('shell.nameSlash')
    if (name.startsWith('/') || parts.some((p) => p === '..' || p === '.')) return t('shell.nameOutside')
    if (parts.some((p) => !p)) return t('shell.nameEmptyPart')
    return ''
  }

  async function field(how: Field, value = '') {
    if (!editing || busy) return
    if (how === 'escape') return (editing = null)
    if (how === 'input') return (editing.error = '')
    const { mode, folder, path } = editing
    const name = value.trim()
    const error = check(name, mode === 'rename')
    const target = join(folder, name)
    if ((how === 'blur' && error) || (mode === 'rename' && target === path)) return (editing = null)
    if (error) return (editing.error = error)
    busy = true
    try {
      if (mode === 'rename') await invoke('rename_entry', { project, from: path, to: target })
      else await invoke('create_entry', { project, path: target, dir: mode === 'folder' })
    } catch (e) {
      busy = false
      if (how === 'blur') (editing = null), (notice = errorText(e))
      else if (editing) editing.error = errorText(e)
      return
    }
    busy = false
    editing = null
    notice = ''
    if (mode === 'rename') follow(path, target)
    else if (mode === 'folder') expand(target)
    else {
      expand(parentOf(target))
      forget(keyOf(target))
      open(target)
    }
    revision++
  }

  function follow(from: string, to: string) {
    const moved = (path: string) => (within(path, from) ? to + path.slice(from.length) : path)
    const old: string[] = []
    for (const file of ws.files) {
      if (!within(file.path, from)) continue
      old.push(keyOf(file.path))
      file.path = moved(file.path)
      file.base = undefined
      forget(keyOf(file.path))
    }
    ws.active = moved(ws.active)
    ws.expanded = ws.expanded.map(moved)
    ws.preview = ws.preview.map(moved)
    remember(project)
    tick().then(() => old.forEach(forget))
  }

  async function remove(path: string, dir: boolean) {
    const lost = ws.files.filter((f) => f.dirty && within(f.path, path)).map((f) => nameOf(f.path))
    const text = t(dir ? 'shell.deleteFolderAsk' : 'shell.deleteFileAsk') + (lost.length ? ` ${t('shell.deleteLoses', { names: list(lost) })}` : '')
    if (!(await ask(text, { title: t(dir ? 'shell.deleteFolderTitle' : 'shell.deleteFileTitle'), kind: 'warning', danger: true, okLabel: t('common.delete'), lines: [path] }))) return
    try {
      await invoke('delete_entry', { project, path })
    } catch (e) {
      return (notice = errorText(e))
    }
    notice = ''
    const gone = ws.files.filter((f) => within(f.path, path))
    const rest = ws.files.filter((f) => !within(f.path, path))
    if (within(ws.active, path)) ws.active = rest[Math.min(ws.files.findIndex((f) => f.path === ws.active), rest.length - 1)]?.path ?? ''
    ws.files = rest
    ws.expanded = ws.expanded.filter((p) => !within(p, path))
    ws.preview = ws.preview.filter((p) => !within(p, path))
    remember(project)
    revision++
    tick().then(() => gone.forEach((f) => forget(keyOf(f.path))))
  }

  function press(event: PointerEvent, path: string) {
    if (event.button === 0 && !editing && !busy) pressed = { path, x: event.clientX, y: event.clientY }
  }

  function move(event: PointerEvent) {
    if (!pressed) return
    if (!dragging) {
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 4) return
      dragging = { path: pressed.path, over: null }
    }
    const box = body!.getBoundingClientRect()
    ghost = { x: event.clientX - box.left + 12, y: event.clientY - box.top + 8 }
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop]')
    const to = hit && tree!.contains(hit) ? hit.dataset.drop! : null
    dragging.over = to !== null && to !== parentOf(dragging.path) && !within(to, dragging.path) ? to : null
  }

  async function release() {
    const drop = dragging
    pressed = null
    dragging = null
    if (!drop) return
    dropped = true
    setTimeout(() => (dropped = false))
    if (drop.over === null) return
    const to = join(drop.over, nameOf(drop.path))
    busy = true
    try {
      await invoke('rename_entry', { project, from: drop.path, to })
    } catch (e) {
      return (notice = errorText(e))
    } finally {
      busy = false
    }
    notice = ''
    expand(drop.over)
    follow(drop.path, to)
    revision++
  }

  function change(key: string, doc: string) {
    const file = ws.files.find((f) => f.path === pathOf(key))
    if (!file) return
    file.doc = doc
    file.dirty = doc !== file.saved
  }

  async function save(key: string, doc: string) {
    const file = ws.files.find((f) => f.path === pathOf(key))
    if (!file) return
    try {
      await invoke('write_project_file', { project, path: file.path, text: doc })
      file.saved = doc
      file.dirty = false
      notice = ''
    } catch (e) {
      notice = t('shell.couldNotSave', { error: errorText(e) })
    }
  }

  for (const path of ws.restore.splice(0)) open(path, false)

  $effect(() => {
    const from = changes?.from
    const file = active
    if (!from || !file || file.base !== undefined) return
    invoke<string | null>('git_file', { project, rev: from, path: file.path })
      .then((text) => (file.base = text))
      .catch(() => {})
  })

  $effect(() => {
    void changes?.now
    untrack(reload)
  })

  function reload() {
    for (const file of ws.files) {
      if (!file.ready || file.dirty || file.error) continue
      invoke<string | null>('read_project_file', { project, path: file.path })
        .then((text) => {
          if (text === null || text === file.saved || file.dirty) return
          file.saved = text
          file.doc = text
          if (file === active && editor) editor.replace(text)
          else forget(keyOf(file.path))
        })
        .catch(() => {})
    }
  }
</script>

<svelte:window
  onkeydown={keys}
  onpointermove={move}
  onpointerup={release}
  onpointercancel={() => ((pressed = null), (dragging = null))}
  onpointerdown={(e) => menu && !(e.target as Element).closest('.menu') && (menu = null)}
/>

<SidePanel kind="editor" title={t('shell.editor')} {onclose}>
  {#snippet sub()}
    {changes ? t('shell.filesUncommitted') : t('shell.filesChangedByAgents')}
  {/snippet}
  {#snippet actions()}
    <button class="btn btn-secondary flip" title={hint('quickOpen')} onclick={() => (quick = true)}>⌕ {t('shell.quickOpen')}</button>
    {#if format}
      <button class="btn btn-secondary flip" aria-pressed={previewing} title={previewing ? undefined : t('shell.previewOf', { name: active!.path.split('/').pop()! })} onclick={flip}>
        {previewing ? t('shell.code') : t('shell.preview')}
      </button>
    {/if}
    <button class="btn btn-secondary folder" title={t('shell.openFolder')} aria-label={t('shell.openFolder')} onclick={() => invoke('open_project_folder', { project }).catch((e) => (notice = errorText(e)))}><Icon name="folder" size={16} /></button>
    <OpenWith {project} path={active?.path ?? ''} />
  {/snippet}
  <div class="body" class:dragging={!!dragging} class:nodrop={dragging?.over === null} style:--project={root?.color} bind:this={body}>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <nav
      aria-label={t('shell.projectFiles')}
      bind:this={tree}
      style:width="min({layout.editorTreeWidth}px, 60%)"
      data-drop=""
      oncontextmenu={(e) => !(e.target as Element).closest('input') && ((e.target as Element).closest('.row') ? e.preventDefault() : showMenu(e, '', true))}
      onclickcapture={(e) => dropped && (e.stopPropagation(), e.preventDefault(), (dropped = false))}
    >
      <ul>
        <li class="root" class:target={dragging?.over === ''}>▾ {root?.name}</li>
        <FileTree
          {project}
          version="{changes?.now ?? ''}:{revision}"
          expanded={ws.expanded}
          active={ws.active}
          {status}
          {folders}
          authors={touched}
          {editing}
          {dragging}
          onopen={open}
          ontoggle={toggle}
          onmenu={showMenu}
          onkey={rowKeys}
          onpress={press}
          onfield={field}
        />
      </ul>
    </nav>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="resizer"
      style:left="calc(min({layout.editorTreeWidth}px, 60%) - 4px)"
      role="separator"
      aria-orientation="vertical"
      aria-label={t('shell.resizeFiles')}
      aria-valuenow={layout.editorTreeWidth}
      aria-valuemin={180}
      aria-valuemax={560}
      tabindex="0"
      title={t('review.dragToResizeTree')}
      onpointerdown={(e) => drag(e, tree!.offsetWidth, setEditorTreeWidth, 1)}
      onkeydown={(e) => (e.key === 'ArrowRight' ? setEditorTreeWidth(layout.editorTreeWidth + 20) : e.key === 'ArrowLeft' && setEditorTreeWidth(layout.editorTreeWidth - 20))}
      ondblclick={() => setEditorTreeWidth(220)}
    ></div>

    <div class="main">
      {#if ws.files.length}
        <div class="tabs" role="tablist" aria-label={t('shell.openFiles')}>
          {#each ws.files as file (file.path)}
            <span class="tab" class:selected={file.path === ws.active}>
              <button role="tab" aria-selected={file.path === ws.active} title={file.path} onclick={() => (ws.active = file.path)}>
                {file.path.split('/').pop()}
                {#if file.dirty}<span class="unsaved" aria-label={t('shell.unsaved')}></span>{/if}
              </button>
              <button class="shut" aria-label={t('shell.closeNamed', { name: file.path })} onclick={() => shut(file)}>×</button>
            </span>
          {/each}
        </div>
      {/if}

      {#if active && authors.length}
        <div class="notice">
          <span class="dot" aria-hidden="true"></span>
          <span>{t('shell.changedBy', { names: list(authors) })}</span>
        </div>
      {/if}

      {#if !active}
        <p class="empty">{t('shell.pickFile')}</p>
      {:else if !active.ready}
        <p class="empty">{t('shell.readingFile')}</p>
      {:else if active.error}
        <p class="empty">{active.error}</p>
      {:else if previewing && format === 'markdown'}
        <div class="preview"><Markdown text={active.doc ?? active.saved} /></div>
      {:else if previewing}
        <iframe class="page" title={active.path} sandbox="" srcdoc={active.doc ?? active.saved}></iframe>
      {:else}
        <CodeEditor
          bind:this={editor}
          key={keyOf(active.path)}
          name={active.path.split('/').pop()!}
          text={active.doc ?? active.saved}
          base={active.base}
          onchange={change}
          onsave={save}
          oncursor={(line, col) => (cursor = { line, col })}
          goto={ws.goto?.path === active.path ? ws.goto.goto : null}
          ongoto={() => (ws.goto = null)}
        />
      {/if}

      {#if active?.ready && !active.error}
        <div class="status">
          <span>{kind}</span>
          <span>UTF-8</span>
          {#if !previewing}<span>{t('shell.cursor', { line: String(cursor.line), col: String(cursor.col) })}</span>{/if}
          <span class="grow">{notice}</span>
          {#if active.base !== undefined}
            <span class="legend" title={t('shell.linesAdded')}><span class="added"></span>{t('shell.added')}</span>
            <span class="legend" title={t('shell.linesRemoved')}><span class="removed"></span>{t('shell.removed')}</span>
          {/if}
          <span>{t('shell.saveHint', { keys: label(native('Ctrl+S')) })}</span>
        </div>
      {:else if notice}
        <div class="status"><span class="grow">{notice}</span></div>
      {/if}
    </div>

    {#if menu}
      {@const { path, dir } = menu}
      <div class="menu" role="menu" tabindex="-1" use:fit onkeydown={menuKeys}>
        <button role="menuitem" onclick={() => act('file', path, dir)}><Icon name="file-new" />{t('shell.newFile')}</button>
        <button role="menuitem" onclick={() => act('folder', path, dir)}><Icon name="folder" />{t('shell.newFolder')}</button>
        {#if path}
          <span class="rule" aria-hidden="true"></span>
          <button role="menuitem" onclick={() => act('rename', path, dir)}><Icon name="rename" />{t('common.rename')}<kbd>F2</kbd></button>
          <span class="rule" aria-hidden="true"></span>
          <button role="menuitem" class="danger" onclick={() => act('delete', path, dir)}><Icon name="trash" />{t('common.delete')}<kbd>{t('shell.deleteKey')}</kbd></button>
        {/if}
      </div>
    {/if}

    {#if dragging}
      <div class="ghost" style:left="{ghost.x}px" style:top="{ghost.y}px">{nameOf(dragging.path)}</div>
    {/if}

    {#if quick}
      <QuickOpen {project} recent={ws.files.map((f) => f.path)} {status} authors={touched} onpick={pick} onclose={() => (quick = false)} />
    {/if}
  </div>
</SidePanel>

<style>
  .body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    background: var(--bg-app);
  }

  nav {
    flex: none;
    overflow: auto;
    padding: 10px 6px;
    border-right: 1px solid var(--border);
    background: var(--bg-sidebar);
    font-size: 12.5px;
  }

  .resizer {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 2;
    width: 6px;
    cursor: col-resize;
  }

  .resizer:hover,
  .resizer:focus-visible,
  .resizer:active {
    background: var(--border-strong);
    outline: none;
  }

  nav > ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .root {
    height: 26px;
    display: flex;
    align-items: center;
    padding: 0 8px;
    border-radius: 3px;
    color: var(--text-muted);
    font-weight: 600;
  }

  .root.target {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--accent);
    color: var(--text-strong);
  }

  .dragging :global(*) {
    cursor: grabbing !important;
  }

  .nodrop :global(*) {
    cursor: no-drop !important;
  }

  .menu {
    position: absolute;
    z-index: 70;
    width: 232px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px;
    border-radius: 6px;
    background: var(--menu);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 14px 36px rgba(0, 0, 0, 0.5);
    font-size: 13px;
  }

  .menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 32px;
    padding: 0 10px;
    border-radius: 4px;
    color: var(--text-2);
    text-align: left;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--menu-hover);
    color: var(--text-strong);
    outline: none;
  }

  .menu :global(svg) {
    color: var(--text-dim);
  }

  .menu .danger,
  .menu .danger:hover,
  .menu .danger :global(svg) {
    color: var(--err-text);
  }

  .menu kbd {
    margin-left: auto;
    font: 11.5px var(--mono);
    color: var(--text-faint);
  }

  .rule {
    height: 1px;
    margin: 4px -6px;
    background: var(--border-strong);
  }

  .ghost {
    position: absolute;
    z-index: 60;
    display: flex;
    align-items: center;
    height: 26px;
    padding: 0 10px;
    border-radius: 4px;
    background: var(--surface-5);
    color: var(--text-strong);
    font-size: 12.5px;
    pointer-events: none;
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--accent) 60%, transparent),
      0 10px 24px rgba(0, 0, 0, 0.45);
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .tabs {
    height: 36px;
    flex: none;
    display: flex;
    overflow-x: auto;
    border-bottom: 1px solid var(--border);
    background: var(--bg-sidebar);
    font-size: 12.5px;
  }

  .tab {
    position: relative;
    display: flex;
    flex: none;
    border-right: 1px solid var(--border);
  }

  .tab [role='tab'] {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 30px 0 14px;
    color: var(--text-muted);
  }

  .tab.selected {
    background: var(--bg-app);
    box-shadow: inset 0 2px 0 var(--project, var(--accent));
  }

  .tab.selected [role='tab'] {
    color: var(--text-strong);
  }

  .unsaved {
    width: 7px;
    height: 7px;
    border-radius: 4px;
    background: var(--text);
  }

  .shut {
    position: absolute;
    top: 8px;
    right: 6px;
    width: 20px;
    height: 20px;
    border-radius: 3px;
    color: var(--text-dim);
    opacity: 0;
  }

  .tab:hover .shut,
  .tab.selected .shut,
  .shut:focus-visible {
    opacity: 1;
  }

  .shut:hover {
    background: var(--surface-4);
    color: var(--text-strong);
  }

  .notice {
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-bottom: 1px solid #5a3322;
    background: #2a1f14;
    font-size: 12.5px;
    color: var(--wait-text-2);
  }

  .notice .dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 4px;
    background: var(--accent);
  }

  .empty {
    flex: 1;
    margin: 0;
    padding: 24px 18px;
    color: var(--text-dim);
  }

  .flip {
    height: 32px;
    padding: 0 12px;
    font-size: 13px;
  }

  .folder {
    width: 32px;
    height: 32px;
    padding: 0;
  }

  .preview {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 18px 28px;
    font-size: 14px;
    color: var(--text);
  }

  .page {
    flex: 1;
    min-height: 0;
    border: none;
    background: #fff;
  }

  .status {
    height: 30px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 14px;
    border-top: 1px solid var(--border);
    background: var(--bg-sidebar);
    font-size: 12px;
    color: var(--text-dim);
    white-space: nowrap;
  }

  .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--err-text);
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .added {
    width: 8px;
    height: 8px;
    background: #9ad6cb;
  }

  .removed {
    width: 8px;
    height: 3px;
    background: #f59e8c;
  }
</style>

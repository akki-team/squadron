<script lang="ts" module>
  import { markdown } from '@codemirror/lang-markdown'
  import { syntaxHighlighting, syntaxTree } from '@codemirror/language'
  import { languages } from '@codemirror/language-data'
  import { Compartment, EditorState, Prec, StateEffect, StateField, Transaction, type Range } from '@codemirror/state'
  import { Decoration, EditorView, ViewPlugin, WidgetType, placeholder as hint, type DecorationSet, type ViewUpdate } from '@codemirror/view'
  import { holds } from './settings.svelte'
  import { classHighlighter } from '@lezer/highlight'
  import { minimalSetup } from 'codemirror'
  import { mount, unmount } from 'svelte'
  import FileChip from './FileChip.svelte'
  import LinkChip from './LinkChip.svelte'
  import { citedFiles, filesIn } from './mention.svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { urlsIn } from './urls'
  import { typed } from './dictation'

  function fenceLines(view: EditorView) {
    const doc = view.state.doc
    const marks: Range<Decoration>[] = []
    for (const { from, to } of view.visibleRanges)
      syntaxTree(view.state).iterate({
        from,
        to,
        enter: (node) => {
          if (node.name !== 'FencedCode') return
          const first = doc.lineAt(node.from).number
          const last = doc.lineAt(node.to).number
          for (let n = first; n <= last; n++) {
            const edge = n === first ? ' cm-fence-open' : n === last ? ' cm-fence-close' : ''
            marks.push(Decoration.line({ class: `cm-fence${edge}` }).range(doc.line(n).from))
          }
          return false
        },
      })
    return Decoration.set(marks, true)
  }

  const fences = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = fenceLines(view)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) this.decorations = fenceLines(update.view)
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

  const markDictated = StateEffect.define<{ from: number; to: number }>()
  const dictatedMark = Decoration.mark({ class: 'cm-dictated' })
  const dictated = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(marks, tr) {
      marks = marks.map(tr.changes)
      for (const change of tr.effects) if (change.is(markDictated)) marks = marks.update({ add: [dictatedMark.range(change.value.from, change.value.to)], sort: true })
      return marks
    },
    provide: (field) => EditorView.decorations.from(field),
  })

  type Live = { from: number; to: number; lead: number; frozen: number }
  const setLive = StateEffect.define<Live | null>()
  const liveMark = Decoration.mark({ class: 'cm-live' })
  const live = StateField.define<Live | null>({
    create: () => null,
    update(range, tr) {
      for (const change of tr.effects) if (change.is(setLive)) return change.value
      return range && { ...range, from: tr.changes.mapPos(range.from, -1), to: tr.changes.mapPos(range.to, 1) }
    },
    provide: (field) =>
      EditorView.decorations.from(field, (range) => {
        if (!range) return Decoration.none
        const split = range.from + range.lead + range.frozen
        return Decoration.set([
          ...(range.frozen ? [dictatedMark.range(range.from + range.lead, split)] : []),
          ...(range.to > split ? [liveMark.range(split, range.to)] : []),
        ])
      }),
  })

  const chips = new WeakMap<HTMLElement, ReturnType<typeof mount>>()

  class FileWidget extends WidgetType {
    path: string
    count: number

    constructor(path: string, count: number) {
      super()
      this.path = path
      this.count = count
    }

    eq(other: FileWidget) {
      return other.path === this.path && other.count === this.count
    }

    toDOM() {
      const host = document.createElement('span')
      chips.set(host, mount(FileChip, { target: host, props: { path: this.path, count: this.count } }))
      return host
    }

    destroy(dom: HTMLElement) {
      const chip = chips.get(dom)
      if (chip) unmount(chip)
    }
  }

  class LinkWidget extends WidgetType {
    url: string

    constructor(url: string) {
      super()
      this.url = url
    }

    eq(other: LinkWidget) {
      return other.url === this.url
    }

    toDOM() {
      const host = document.createElement('span')
      host.addEventListener('mousedown', (event) => {
        if (!holds(event, 'link') || event.button !== 0) return
        event.preventDefault()
        invoke('open_link', { url: this.url })
      })
      chips.set(host, mount(LinkChip, { target: host, props: { url: this.url } }))
      return host
    }

    destroy(dom: HTMLElement) {
      const chip = chips.get(dom)
      if (chip) unmount(chip)
    }
  }

  function linkMarks(view: EditorView, typing = false) {
    const doc = view.state.doc
    const tree = syntaxTree(view.state)
    const head = view.state.selection.main.head
    const marks: Range<Decoration>[] = []
    for (const { from, to } of view.visibleRanges)
      for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
        const line = doc.line(n)
        for (const found of urlsIn(line.text)) {
          const start = line.from + found.from
          const end = line.from + found.to
          if (head > start && (head < end || (typing && head === end))) continue
          if (/^(FencedCode|CodeText)$/.test(tree.resolveInner(start, 1).name)) continue
          marks.push(Decoration.replace({ widget: new LinkWidget(found.url) }).range(start, end))
        }
      }
    return Decoration.set(marks, true)
  }

  const linkChips = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = linkMarks(view)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || update.selectionSet || syntaxTree(update.startState) !== syntaxTree(update.state))
          this.decorations = linkMarks(update.view, update.transactions.some((tr) => tr.isUserEvent('input.type')))
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

  function fileChips(list: string[]) {
    const files = new Set(list)
    const counts = new Map<string, number>()
    const count = (dir: string) => counts.get(dir) ?? counts.set(dir, filesIn(list, dir)).get(dir)!
    const build = (view: EditorView, typing = false) => {
      if (!files.size) return Decoration.none
      const doc = view.state.doc
      const head = view.state.selection.main.head
      const marks: Range<Decoration>[] = []
      for (const { from, to } of view.visibleRanges)
        for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
          const line = doc.line(n)
          for (const cited of citedFiles(line.text, files)) {
            const start = line.from + cited.from
            const end = line.from + cited.to
            if (head > start && (head < end || (typing && head === end))) continue
            marks.push(Decoration.replace({ widget: new FileWidget(cited.path, cited.path.endsWith('/') ? count(cited.path) : 0) }).range(start, end))
          }
        }
      return Decoration.set(marks, true)
    }
    const plugin = ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        constructor(view: EditorView) {
          this.decorations = build(view)
        }
        update(update: ViewUpdate) {
          if (update.docChanged || update.viewportChanged || update.selectionSet) this.decorations = build(update.view, update.transactions.some((tr) => tr.isUserEvent('input.type')))
        }
      },
      { decorations: (plugin) => plugin.decorations },
    )
    return [plugin, EditorView.atomicRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none)]
  }

  const dark = EditorView.theme({}, { dark: true })
</script>

<script lang="ts">
  import { onMount } from 'svelte'

  let {
    value = $bindable(''),
    placeholder = '',
    id,
    label,
    autofocus = false,
    onkeydown,
    onpaste,
    oncaret,
    onfix,
    files = [],
  }: {
    value?: string
    placeholder?: string
    id?: string
    label: string
    autofocus?: boolean
    onkeydown?: (event: KeyboardEvent) => void
    onpaste?: (event: ClipboardEvent) => void
    oncaret?: (caret: number) => void
    onfix?: (word: { from: number; to: number; text: string; rect: { left: number; right: number; top: number } }) => void
    files?: string[]
  } = $props()

  let host: HTMLDivElement
  let view = $state<EditorView>()
  const hinting = new Compartment()
  const chipping = new Compartment()

  onMount(() => {
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        selection: { anchor: value.length },
        extensions: [
          Prec.highest(
            EditorView.domEventHandlers({
              keydown: (event) => (onkeydown?.(event), event.defaultPrevented),
              paste: (event) => (onpaste?.(event), event.defaultPrevented),
              dblclick: (event, view) => {
                const pos = view.posAtCoords({ x: event.clientX, y: event.clientY })
                if (pos === null || !onfix) return false
                let inside = false as boolean
                view.state.field(dictated).between(pos, pos, (from, to) => void (inside ||= from <= pos && pos <= to))
                const word = inside && view.state.wordAt(pos)
                if (!word) return false
                const start = view.coordsAtPos(word.from)
                const end = view.coordsAtPos(word.to, -1)
                if (!start || !end) return false
                requestAnimationFrame(() => onfix({ from: word.from, to: word.to, text: view.state.sliceDoc(word.from, word.to), rect: { left: start.left, right: end.right, top: Math.min(start.top, end.top) } }))
                return false
              },
            }),
          ),
          minimalSetup,
          markdown({ codeLanguages: languages, addKeymap: false }),
          syntaxHighlighting(classHighlighter),
          fences,
          dictated,
          live,
          linkChips,
          EditorView.atomicRanges.of((view) => view.plugin(linkChips)?.decorations ?? Decoration.none),
          chipping.of(fileChips(files)),
          EditorView.lineWrapping,
          dark,
          hinting.of(hint(placeholder)),
          EditorView.contentAttributes.of({ ...(id ? { id } : {}), ...(autofocus ? { autofocus: '' } : {}), 'aria-label': label, 'aria-multiline': 'true', spellcheck: 'true' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) value = update.state.doc.toString()
            if (update.docChanged || update.selectionSet) oncaret?.(update.state.selection.main.head)
          }),
        ],
      }),
    })
    if (autofocus) requestAnimationFrame(() => view?.focus())
    return () => view?.destroy()
  })

  $effect(() => {
    const next = value
    if (!view || next === view.state.doc.toString()) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, selection: { anchor: next.length }, annotations: Transaction.addToHistory.of(false) })
  })

  $effect(() => {
    if (!view) return
    view.dispatch({ effects: hinting.reconfigure(hint(placeholder)) })
    const scroller = view.scrollDOM
    // WebKitGTK keeps a stale field height after the placeholder changes until a size change forces a new layout
    requestAnimationFrame(() => ((scroller.style.minHeight = '0'), scroller.offsetHeight, (scroller.style.minHeight = '')))
  })

  $effect(() => {
    view?.dispatch({ effects: chipping.reconfigure(fileChips(files)) })
  })

  export const focus = () => view?.focus()

  export const content = () => view?.state.doc.toString() ?? value

  export const selection = () => view?.state.selection.main ?? { from: 0, to: 0 }

  export function setSelectionRange(from: number, to: number) {
    if (!view) return
    const end = view.state.doc.length
    view.dispatch({ selection: { anchor: Math.min(from, end), head: Math.min(to, end) }, scrollIntoView: true })
  }

  let typing: null | { goal: string; frozen: number; shown: string; lead: string; original: string; frame: number; last: number; carry: number } = null

  function type(now: number) {
    const range = view?.state.field(live)
    if (!view || !typing || !range) return
    const t = typing
    t.frame = 0
    const ms = t.last ? Math.min(64, now - t.last) : 16
    t.last = now
    ;[t.shown, t.carry] = typed(t.shown, t.goal, ms, t.carry)
    const text = t.shown && t.lead + t.shown
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: text },
      selection: { anchor: range.from + text.length },
      effects: setLive.of({ from: range.from, to: range.from + text.length, lead: t.shown ? t.lead.length : 0, frozen: Math.min(t.shown.length, t.frozen) }),
      annotations: Transaction.addToHistory.of(false),
      scrollIntoView: true,
    })
    if (t.shown !== t.goal) t.frame = requestAnimationFrame(type)
    else t.last = 0
  }

  export function hear(done: string, partial: string) {
    if (!view) return
    if (!typing) {
      const { from, to } = view.state.selection.main
      const before = view.state.sliceDoc(Math.max(0, from - 1), from)
      typing = { goal: '', frozen: 0, shown: '', lead: before && !/\s/.test(before) ? ' ' : '', original: view.state.sliceDoc(from, to), frame: 0, last: 0, carry: 0 }
      view.dispatch({ effects: setLive.of({ from, to, lead: 0, frozen: 0 }) })
    }
    typing.goal = [done, partial].filter(Boolean).join(' ')
    typing.frozen = done.length
    typing.frame ||= requestAnimationFrame(type)
  }

  export function unhear() {
    const range = view?.state.field(live)
    if (!view || !typing) return
    cancelAnimationFrame(typing.frame)
    const { original } = typing
    typing = null
    view.dispatch({
      ...(range && { changes: { from: range.from, to: range.to, insert: original }, selection: { anchor: range.from, head: range.from + original.length } }),
      effects: setLive.of(null),
      annotations: Transaction.addToHistory.of(false),
    })
  }

  export function dictate(text: string) {
    if (!view) return
    unhear()
    const { from, to } = view.state.selection.main
    const before = view.state.sliceDoc(Math.max(0, from - 1), from)
    const after = view.state.sliceDoc(to, to + 1)
    const lead = before && !/\s/.test(before) ? ' ' : ''
    const insert = lead + text + (after && !/[\s.,;:!?)]/.test(after) ? ' ' : '')
    const start = from + lead.length
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      effects: markDictated.of({ from: start, to: start + text.length }),
      scrollIntoView: true,
      userEvent: 'input.dictate',
    })
    view.focus()
  }

  export const slice = (from: number, to: number) => view?.state.sliceDoc(from, to) ?? ''

  export function fix(from: number, to: number, text: string) {
    view?.dispatch({ changes: { from, to, insert: text }, effects: markDictated.of({ from, to: from + text.length }), userEvent: 'input.fix' })
    view?.focus()
  }

  export function insert(text: string) {
    view?.dispatch(view.state.replaceSelection(text), { scrollIntoView: true, userEvent: 'input.paste' })
  }
</script>

<div class="composer-field" bind:this={host}></div>

<style>
  .composer-field {
    min-width: 0;
  }

  .composer-field :global(.cm-editor) {
    background: none;
    color: inherit;
    font: inherit;
  }

  .composer-field :global(.cm-editor.cm-focused) {
    outline: none;
  }

  .composer-field :global(.cm-scroller) {
    font: inherit;
    line-height: 1.5;
  }

  .composer-field :global(.cm-content) {
    min-width: 0;
    padding: 0;
    caret-color: var(--text);
  }

  .composer-field :global(.cm-line) {
    padding: 0;
  }

  .composer-field :global(.cm-cursor) {
    margin-left: 0;
    border-left-color: var(--text);
  }

  .composer-field :global(.cm-dictated) {
    text-decoration: underline dotted var(--text-faint);
    text-underline-offset: 4px;
  }

  .composer-field :global(.cm-live) {
    color: var(--text-dim);
  }

  .composer-field :global(.cm-placeholder) {
    color: var(--text-faint);
  }

  .composer-field :global(.cm-fence) {
    padding: 0 10px;
    background: var(--bg-main);
    font: 12.5px/1.6 var(--mono);
    color: #e8ddd4;
  }

  .composer-field :global(.cm-fence-open) {
    padding-top: 4px;
    border-radius: 5px 5px 0 0;
  }

  .composer-field :global(.cm-fence-close) {
    padding-bottom: 4px;
    border-radius: 0 0 5px 5px;
  }

  .composer-field :global(:is(.cm-fence-open, .cm-fence-close)),
  .composer-field :global(:is(.cm-fence-open, .cm-fence-close) *) {
    color: var(--text-faint);
  }

  .composer-field :global(.cm-fence :is(.tok-keyword, .tok-meta)) {
    color: #9ad6cb;
  }

  .composer-field :global(.cm-fence :is(.tok-string, .tok-string2, .tok-link)) {
    color: #f0a57a;
  }

  .composer-field :global(.cm-fence .tok-comment) {
    color: #a89c94;
    font-style: italic;
  }

  .composer-field :global(.cm-fence :is(.tok-number, .tok-bool, .tok-atom)) {
    color: #f7c7aa;
  }

  .composer-field :global(.cm-fence :is(.tok-typeName, .tok-className, .tok-namespace)) {
    color: #e7c3ae;
  }

  .composer-field :global(.cm-fence :is(.tok-heading, .tok-tagName)) {
    color: #9ad6cb;
  }
</style>

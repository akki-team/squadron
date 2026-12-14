<script lang="ts">
  import type { Snippet } from 'svelte'
  import { t } from './i18n/index.svelte'
  import { tour } from './tour.svelte'
  import { dragRegion } from './titlebar'

  let {
    title,
    sub = '',
    width = 0,
    full = false,
    tall = false,
    dismiss = false,
    onclose,
    badge,
    icon,
    actions,
    children,
  }: { title: string; sub?: string; width?: number; full?: boolean; tall?: boolean; dismiss?: boolean; onclose: () => void; badge?: Snippet; icon?: Snippet; actions?: Snippet; children: Snippet } =
    $props()

  let dialog: HTMLDialogElement
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    onclose()
  }

  const outside = (e: MouseEvent) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  $effect(() => {
    if (!dialog.open) tour.on ? dialog.show() : dialog.showModal()
  })
</script>

<dialog
  bind:this={dialog}
  class:full
  class:tall
  style:width={full ? null : `${width}px`}
  aria-labelledby="dialog-title"
  oncancel={(e) => {
    e.preventDefault()
    close()
  }}
  onclose={close}
  onclick={(e) => dismiss && e.target === dialog && outside(e) && close()}
>
  <div class="head" use:dragRegion>
    <div class="title">
      {@render icon?.()}
      {#if sub}<span class="titles"><h1 id="dialog-title" {title}>{title}</h1><span class="sub">{sub}</span></span>{:else}<h1 id="dialog-title" {title}>{title}</h1>{/if}
      {@render badge?.()}
    </div>
    {@render actions?.()}
    <button class="close" aria-label={t('settings.closeDialog')} onclick={close}>×</button>
  </div>
  {@render children()}
</dialog>

<style>
  dialog {
    max-width: calc(100vw - 48px);
    padding: 0;
    border: none;
    border-radius: 8px;
    background: var(--bg-main);
    color: var(--text);
    box-shadow:
      0 0 0 1px var(--border-strong),
      0 30px 80px rgba(0, 0, 0, 0.6);
  }

  dialog:not(:modal) {
    position: fixed;
    inset: 0;
    margin: auto;
    z-index: 800;
  }

  dialog.full[open] {
    width: calc(100vw - 48px);
  }

  dialog.full[open],
  dialog.tall[open] {
    height: calc(100vh - 48px);
    max-height: none;
    display: flex;
    flex-direction: column;
  }

  dialog::backdrop {
    background: var(--overlay);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 20px 22px 6px;
  }

  .title {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-dim);
    font-size: 12.5px;
  }

  h1 {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    margin: 0;
    font-size: 18px;
    font-weight: 700;
  }

  .close {
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text-2);
  }
</style>

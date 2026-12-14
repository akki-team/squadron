<script lang="ts">
  import type { SVGAttributes } from 'svelte/elements'

  let { name, size = 14, ...rest }: { name: string; size?: number } & SVGAttributes<SVGSVGElement> = $props()
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden={rest['aria-label'] ? undefined : 'true'} {...rest} class={['icon', name === 'spinner' && 'spin', rest.class]}>
  {#if name === 'restricted'}
    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12h6" />
  {:else if name === 'clock'}
    <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  {:else if name === 'editor'}
    <path d="M8 6l-6 6 6 6M16 6l6 6-6 6" />
  {:else if name === 'pull'}
    <circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="18" r="2" /><path d="M6 8v8M18 16V9a3 3 0 0 0-3-3h-4M13 3l-3 3 3 3" />
  {:else if name === 'pipeline'}
    <circle cx="5" cy="12" r="2.2" /><circle cx="19" cy="6" r="2.2" /><circle cx="19" cy="18" r="2.2" /><path d="M7.2 12H11a3 3 0 0 0 3-3V8a2 2 0 0 1 2-2h.8M11 12a3 3 0 0 1 3 3v1a2 2 0 0 0 2 2h.8" />
  {:else if name === 'terminal'}
    <path d="M4 17l6-6-6-6M12 19h8" />
  {:else if name === 'diff'}
    <circle cx="6" cy="6" r="2" /><circle cx="18" cy="18" r="2" /><path d="M6 8v8a2 2 0 0 0 2 2h8M18 16V8a2 2 0 0 0-2-2H8" />
  {:else if name === 'usage'}
    <path d="M4 20V11M10 20V4M16 20v-7M22 20H2" />
  {:else if name === 'kanban'}
    <rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="10" rx="1" /><rect x="17" y="4" width="4" height="13" rx="1" />
  {:else if name === 'remote'}
    <path d="M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4" /><circle cx="12" cy="12" r="2" />
  {:else if name === 'subagents'}
    <circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="12" r="2" /><path d="M6 7v10M6 12h10" />
  {:else if name === 'artifact'}
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" />
  {:else if name === 'branch'}
    <circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="8" r="2" /><path d="M6 7v10M18 10a6 6 0 0 1-6 6H8" />
  {:else if name === 'gear'}
    <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  {:else if name === 'check'}
    <path d="m5 12 5 5 9-10" />
  {:else if name === 'info'}
    <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
  {:else if name === 'ok'}
    <circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" />
  {:else if name === 'alert'}
    <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" />
  {:else if name === 'expand'}
    <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
  {:else if name === 'collapse'}
    <path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />
  {:else if name === 'retry'}
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
  {:else if name === 'sound'}
    <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7" />
  {:else if name === 'next'}
    <path d="M9 6l6 6-6 6" />
  {:else if name === 'chevron'}
    <path d="m6 9 6 6 6-6" />
  {:else if name === 'options'}
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
  {:else if name === 'context'}
    <path d="M4 18a8 8 0 1 1 16 0M12 18l4-5" />
  {:else if name === 'turns'}
    <path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4" />
  {:else if name === 'tasks'}
    <path d="M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
  {:else if name === 'persona'}
    <path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z" /><circle cx="12" cy="10.2" r="2.2" /><path d="M7.8 16.2c.9-1.8 2.4-2.7 4.2-2.7s3.3.9 4.2 2.7" />
  {:else if name === 'eye'}
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
  {:else if name === 'browser'}
    <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  {:else if name === 'eye-off'}
    <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.1 6.1A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4-.9" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'download'}
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  {:else if name === 'copy'}
    <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a1 1 0 0 1 1-1h9" />
  {:else if name === 'folder'}
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  {:else if name === 'file-new'}
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 12v6M9 15h6" />
  {:else if name === 'rename'}
    <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
  {:else if name === 'trash'}
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  {:else if name === 'archive'}
    <path d="M3 4h18v4H3zM5 8v12h14V8M10 12h4" />
  {:else if name === 'stop'}
    <rect x="7" y="7" width="10" height="10" rx="1" />
  {:else if name === 'pin'}
    <path d="M9 4h6l-1 6 4 4H6l4-4zM12 14v6" />
  {:else if name === 'minimize'}
    <path d="M5 12h14" />
  {:else if name === 'maximize'}
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
  {:else if name === 'restore'}
    <rect x="4" y="9" width="11" height="11" rx="1.5" /><path d="M9 9V5.5A1.5 1.5 0 0 1 10.5 4h8A1.5 1.5 0 0 1 20 5.5v8a1.5 1.5 0 0 1-1.5 1.5H15" />
  {:else if name === 'close'}
    <path d="M18 6 6 18M6 6l12 12" />
  {:else if name === 'grid'}
    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
  {:else if name === 'jump'}
    <path d="M5 12h14M13 6l6 6-6 6" />
  {:else if name === 'update'}
    <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
  {:else if name === 'arrow-up'}
    <path d="M12 19V5M6 11l6-6 6 6" />
  {:else if name === 'arrow-down'}
    <path d="M12 5v14M6 13l6 6 6-6" />
  {:else if name === 'plugins'}
    <path d="M12 3l8 9-8 9-8-9z" />
  {:else if name === 'link'}
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  {:else if name === 'external'}
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  {:else if name === 'mcp'}
    <path d="M9 2v4M15 2v4M7 6h10v4a5 5 0 0 1-5 5 5 5 0 0 1-5-5V6z" /><path d="M12 15v4M9 22h6" />
  {:else if name === 'chevron-up'}
    <path d="M6 15l6-6 6 6" />
  {:else if name === 'back'}
    <path d="M19 12H5M11 18l-6-6 6-6" />
  {:else if name === 'prev'}
    <path d="M15 6l-6 6 6 6" />
  {:else if name === 'search'}
    <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
  {:else if name === 'comment'}
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
  {:else if name === 'warning'}
    <path d="M12 3l9 16H3zM12 10v4M12 17h.01" />
  {:else if name === 'lock'}
    <rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
  {:else if name === 'mic'}
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  {:else if name === 'open'}
    <path d="M7 17L17 7M8 7h9v9" />
  {:else if name === 'upload'}
    <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
  {:else if name === 'sparkle'}
    <path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z" />
  {:else if name === 'updown'}
    <path d="M8 9l4-4 4 4M16 15l-4 4-4-4" />
  {:else if name === 'window'}
    <rect x="3" y="7" width="14" height="14" rx="2" /><path d="M10 3h11v11" />
  {:else if name === 'attach'}
    <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
  {:else if name === 'more'}
    <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
  {:else if name === 'spinner'}
    <circle cx="12" cy="12" r="9" stroke-dasharray="40 20" />
  {/if}
</svg>

<style>
  .icon {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .spin {
    animation: spin 1.4s linear infinite;
  }
</style>

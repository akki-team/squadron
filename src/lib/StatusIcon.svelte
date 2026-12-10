<script lang="ts">
  import { t } from './i18n/index.svelte'
  import type { Status } from './stream'

  let { status, size = 10 }: { status: Status | 'background'; size?: number } = $props()
</script>

{#if status === 'working'}
  <svg class="spin" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={t('conversation.statusWorking')}>
    <circle cx="12" cy="12" r="9" fill="none" stroke="color-mix(in srgb, var(--ok) 25%, transparent)" stroke-width="3" />
    <circle cx="12" cy="12" r="9" fill="none" stroke="var(--ok)" stroke-width="3" stroke-linecap="round" pathLength="100" stroke-dasharray="30 70" />
  </svg>
{:else if status === 'background'}
  <span class="hop" style:font-size="{size}px" role="img" aria-label={t('conversation.statusBackground')}><i></i><i></i><i></i></span>
{:else if status === 'waiting'}
  <span class="dot" role="img" aria-label={t('conversation.statusWaiting')}></span>
{:else if status === 'done'}
  <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={t('conversation.statusDone')}>
    <path d="M4 12l5 5L20 6" fill="none" stroke="var(--done)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{:else if status === 'interrupted'}
  <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={t('conversation.statusInterrupted')}>
    <rect x="5" y="5" width="14" height="14" rx="2" fill="var(--text-2)" />
  </svg>
{:else}
  <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={t('conversation.error')}>
    <path d="M5 5l14 14M19 5L5 19" fill="none" stroke="var(--err)" stroke-width="4" stroke-linecap="round" />
  </svg>
{/if}

<style>
  svg,
  .dot,
  .hop {
    flex: none;
  }

  .spin {
    animation: spin 1.4s linear infinite;
  }

  .hop {
    display: inline-flex;
    gap: 0.15em;
  }

  .hop i {
    width: 0.3em;
    height: 0.3em;
    border-radius: 50%;
    background: var(--hop, var(--text-dim));
    animation: hop 1.2s ease-in-out infinite;
  }

  .hop i:nth-child(2) {
    animation-delay: 0.15s;
  }

  .hop i:nth-child(3) {
    animation-delay: 0.3s;
  }

  @keyframes hop {
    0%,
    60%,
    100% {
      transform: translateY(0);
      opacity: 0.45;
    }
    30% {
      transform: translateY(-0.3em);
      opacity: 1;
    }
  }

  .dot {
    width: 8px;
    height: 8px;
    margin: 0 1px;
    border-radius: 4px;
    background: var(--accent);
    box-shadow: 0 0 0 4px rgba(224, 138, 91, 0.25);
  }
</style>

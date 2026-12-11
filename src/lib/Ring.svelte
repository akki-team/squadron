<svg class="ring" width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle class="track" cx="17" cy="17" r="14" /><circle class="arc" cx="17" cy="17" r="14" /></svg>

<style>
  .ring {
    flex: none;
    fill: none;
    stroke-width: 3;
    animation: spin 1.1s linear infinite;
  }

  .track {
    stroke: var(--surface-4);
  }

  .arc {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-dasharray: 22 66;
  }

  @media (prefers-reduced-motion: reduce) {
    .ring {
      animation-duration: 3s;
    }
  }
</style>

<script lang="ts">
  let { ratio }: { ratio: number } = $props()
</script>

<span class="meter" class:warm={ratio >= 0.75 && ratio < 0.9} class:high={ratio >= 0.9} aria-hidden="true"><span style:width="{Math.min(ratio, 1) * 100}%"></span></span>

<style>
  .meter {
    display: inline-block;
    width: 44px;
    height: 4px;
    border-radius: 2px;
    background: var(--surface-2);
    overflow: hidden;
  }

  .meter span {
    display: block;
    height: 100%;
    background: var(--ok-line);
  }

  .meter.warm span {
    background: var(--accent);
  }

  .meter.high span {
    background: var(--err);
  }
</style>

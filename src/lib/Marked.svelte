<script lang="ts">
  import { marks } from './invisible'

  let { text }: { text: string } = $props()
</script>

{#each marks(text) as part, i (i)}{#if 'mark' in part}<span class="mark" title={part.code}>{part.mark}</span>{:else}{part.text}{/if}{/each}

<style>
  .mark {
    display: inline-block;
    margin: 0 1px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--err-bg);
    box-shadow: inset 0 0 0 1px var(--err-border);
    color: var(--err-text);
    font: 600 10.5px/16px var(--mono);
    vertical-align: 1px;
    white-space: nowrap;
  }
</style>

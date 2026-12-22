<script lang="ts">
  import type { Snippet } from 'svelte'
  import GroupTile from './GroupTile.svelte'
  import type { Project } from './projects.svelte'

  let { project, size = 18, children }: { project: Pick<Project, 'name' | 'color' | 'icon' | 'image' | 'backdrop'>; size?: number; children?: Snippet } = $props()
</script>

{#if project.icon || project.image}<GroupTile group={project} {size} />{:else if children}{@render children()}{:else}<span class="mark" style:width="{size}px" style:height="{size}px" aria-hidden="true"><span class="square" style:background={project.color || 'var(--text-faint)'}></span></span>{/if}

<style>
  .mark {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .square {
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
</style>

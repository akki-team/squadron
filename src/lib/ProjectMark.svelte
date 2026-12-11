<script lang="ts">
  import type { Snippet } from 'svelte'
  import GroupTile from './GroupTile.svelte'
  import type { Project } from './projects.svelte'

  let { project, size = 18, children }: { project: Pick<Project, 'name' | 'color' | 'icon' | 'image' | 'backdrop'>; size?: number; children: Snippet } = $props()
</script>

{#if project.icon || project.image}<GroupTile group={project} {size} />{:else}{@render children()}{/if}

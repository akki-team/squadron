import type { Key } from './i18n/index.svelte'

export type Slot = 'agent.info' | 'agent.tools' | 'agent.menu' | 'menu.squadron' | 'artifact.actions' | 'header.pages'

export type Arrangement = { order?: string[]; hidden?: string[] }

export const SLOTS: Record<Slot, { title: Key; hint: Key; items: [string, Key, Key?][]; locked?: string[]; hidden?: string[]; last?: string[] }> = {
  'agent.info': {
    title: 'settings.slotInfo',
    hint: 'settings.slotInfoHint',
    items: [
      ['options', 'settings.itemOptions'],
      ['remote', 'settings.itemRemote', 'settings.itemRemoteInfoHint'],
      ['subagents', 'settings.itemSubagents', 'settings.itemSubagentsHint'],
      ['artifacts', 'settings.itemArtifacts', 'settings.itemArtifactsHint'],
      ['context', 'settings.itemContext'],
      ['branch', 'settings.itemBranch', 'settings.itemBranchHint'],
      ['pull', 'settings.itemPull', 'settings.itemPullHint'],
      ['mcp', 'settings.itemMcp', 'settings.itemMcpHint'],
      ['tasks', 'settings.itemTasks'],
    ],
  },
  'agent.tools': {
    title: 'settings.slotTools',
    hint: 'settings.slotToolsHint',
    items: [
      ['editor', 'settings.itemEditor'],
      ['terminal', 'settings.itemTerminal'],
      ['diff', 'settings.itemDiff'],
      ['browser', 'settings.itemBrowser'],
      ['kanban', 'settings.itemKanban'],
      ['pulls', 'settings.itemPulls', 'settings.itemPullsHint'],
      ['runs', 'settings.itemRuns', 'settings.itemRunsHint'],
    ],
  },
  'agent.menu': {
    title: 'settings.slotMenu',
    hint: 'settings.slotMenuHint',
    items: [
      ['options', 'settings.itemOptions', 'settings.itemOptionsMenuHint'],
      ['reload', 'common.reload', 'settings.itemReloadHint'],
      ['rename', 'common.rename', 'settings.itemRenameHint'],
      ['fork', 'settings.itemFork', 'settings.itemForkHint'],
      ['remote', 'settings.itemRemote', 'settings.itemRemoteMenuHint'],
      ['archive', 'common.archive', 'settings.itemArchiveHint'],
    ],
    last: ['archive'],
  },
  'menu.squadron': {
    title: 'settings.slotSquadron',
    hint: 'settings.slotSquadronHint',
    items: [
      ['settings', 'settings.title', 'settings.itemSettingsHint'],
      ['plugins', 'settings.tabPlugins', 'settings.itemPluginsHint'],
      ['extensions', 'settings.tabExtensions', 'settings.itemExtensionsHint'],
      ['updates', 'settings.itemUpdates', 'settings.itemUpdatesHint'],
      ['about', 'settings.itemAbout', 'settings.itemAboutHint'],
      ['troubleshooting', 'trouble.tab', 'settings.itemTroubleshootingHint'],
    ],
    locked: ['settings'],
  },
  'artifact.actions': {
    title: 'settings.slotArtifact',
    hint: 'settings.slotArtifactHint',
    items: [
      ['claude', 'agent.artifactShare', 'settings.itemClaudeHint'],
      ['slides', 'agent.artifactSlides', 'settings.itemSlidesHint'],
    ],
  },
  'header.pages': {
    title: 'settings.slotPages',
    hint: 'settings.slotPagesHint',
    items: [],
  },
}

export function arrange(known: string[], order: string[] = []) {
  const kept = order.filter((id, i) => known.includes(id) && order.indexOf(id) === i)
  return [...kept, ...known.filter((id) => !kept.includes(id))]
}

export function moved(list: string[], id: string, index: number) {
  const rest = list.filter((i) => i !== id)
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id)
  return rest
}

export function movedAmong(list: string[], among: string[], id: string, index: number) {
  const others = among.filter((i) => i !== id)
  const rest = list.filter((i) => i !== id)
  return moved(list, id, index < others.length ? rest.indexOf(others[index]) : rest.indexOf(others.at(-1)!) + 1)
}

type Box = { left: number; top: number; width: number; height: number }

export function slotAt(boxes: Box[], x: number, y: number) {
  const rows: { mid: number; items: [number, Box][] }[] = []
  boxes.forEach((box, k) => {
    const row = rows.find((r) => Math.abs(r.items[0][1].top - box.top) < 4)
    if (row) row.items.push([k, box])
    else rows.push({ mid: box.top + box.height / 2, items: [[k, box]] })
  })
  if (!rows.length) return 0
  const row = rows.reduce((a, b) => (Math.abs(y - b.mid) < Math.abs(y - a.mid) ? b : a))
  const before = row.items.find(([, box]) => x < box.left + box.width / 2)
  return before ? before[0] : row.items.at(-1)![0] + 1
}

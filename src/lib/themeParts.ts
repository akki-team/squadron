import type { Key } from './i18n/index.svelte'

export type PartColor = [label: Key, token: string, behind?: string]

export type Part = { id: string; name: Key; zone?: 'side' | 'flush'; colors: PartColor[] }

export type PartGroup = { name: Key; short: Key; parts: Part[] }

export const PARTS: PartGroup[] = [
  {
    name: 'theme.groupWindow',
    short: 'theme.groupWindow',
    parts: [
      {
        id: 'header',
        name: 'theme.partHeader',
        zone: 'flush',
        colors: [
          ['theme.background', 'bg-app'],
          ['theme.tabsBackground', 'bg-tabs'],
          ['theme.activeTab', 'text-strong', 'bg-tabs'],
          ['theme.otherTabs', 'text-muted', 'bg-tabs'],
          ['theme.separator', 'border'],
        ],
      },
      {
        id: 'list',
        name: 'theme.partList',
        zone: 'flush',
        colors: [
          ['theme.background', 'bg-sidebar'],
          ['theme.newAgentOutline', 'border-dashed'],
          ['theme.newAgentText', 'text-2', 'bg-sidebar'],
        ],
      },
      {
        id: 'area',
        name: 'theme.partArea',
        zone: 'flush',
        colors: [
          ['theme.background', 'bg-main'],
          ['theme.text', 'text', 'bg-main'],
          ['theme.markerColumn', 'bg-rail'],
          ['theme.markers', 'text-faint'],
          ['theme.currentMarker', 'accent'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupAgents',
    short: 'theme.groupAgents',
    parts: [
      {
        id: 'waiting',
        name: 'theme.partWaiting',
        zone: 'side',
        colors: [
          ['theme.background', 'wait-bg'],
          ['theme.outline', 'wait-border'],
          ['theme.name', 'wait-text', 'wait-bg'],
          ['theme.status', 'accent-soft', 'wait-bg'],
          ['theme.dot', 'accent', 'wait-bg'],
        ],
      },
      {
        id: 'working',
        name: 'theme.partWorking',
        zone: 'side',
        colors: [
          ['theme.activity', 'ok', 'bg-sidebar'],
          ['theme.name', 'text', 'bg-sidebar'],
          ['theme.status', 'text-dim', 'bg-sidebar'],
        ],
      },
      {
        id: 'selected',
        name: 'theme.partSelected',
        zone: 'side',
        colors: [
          ['theme.background', 'surface-4'],
          ['theme.outline', 'border-strong'],
          ['theme.name', 'text-strong', 'surface-4'],
        ],
      },
      {
        id: 'finished',
        name: 'theme.partFinished',
        zone: 'side',
        colors: [
          ['theme.check', 'done', 'bg-sidebar'],
          ['theme.name', 'text-3', 'bg-sidebar'],
          ['theme.outline', 'border'],
        ],
      },
      {
        id: 'error',
        name: 'theme.partError',
        zone: 'side',
        colors: [
          ['theme.background', 'err-bg'],
          ['theme.outline', 'err-border'],
          ['theme.cross', 'err', 'err-bg'],
          ['theme.status', 'err-text', 'err-bg'],
        ],
      },
      {
        id: 'subagents',
        name: 'theme.partSubagents',
        colors: [
          ['theme.running', 'sub-running'],
          ['theme.waiting', 'sub-waiting'],
          ['theme.error', 'sub-error'],
          ['theme.doneSquares', 'sub-done-cell'],
          ['theme.doneDots', 'sub-done'],
          ['theme.stopped', 'sub-stopped'],
        ],
      },
      {
        id: 'background',
        name: 'theme.partBackground',
        colors: [
          ['theme.icon', 'background', 'surface-1'],
          ['theme.iconBackground', 'background-bg'],
          ['theme.outline', 'background-line'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupConversation',
    short: 'theme.shortConversation',
    parts: [
      {
        id: 'message',
        name: 'theme.partMessage',
        colors: [
          ['theme.background', 'accent'],
          ['theme.text', 'accent-ink', 'accent'],
        ],
      },
      {
        id: 'reply',
        name: 'theme.partReply',
        colors: [
          ['theme.background', 'surface-1'],
          ['theme.text', 'text', 'surface-1'],
          ['theme.codeBackground', 'surface-3'],
          ['theme.link', 'accent-link', 'surface-1'],
        ],
      },
      {
        id: 'actions',
        name: 'theme.partActions',
        colors: [
          ['theme.actionName', 'text-dim', 'bg-main'],
          ['theme.target', 'text', 'bg-main'],
          ['theme.success', 'done-text', 'bg-main'],
          ['theme.check', 'done', 'bg-main'],
        ],
      },
      {
        id: 'composer',
        name: 'theme.partComposer',
        colors: [
          ['theme.background', 'surface-2'],
          ['theme.placeholder', 'text-faint'],
          ['theme.modelButton', 'menu'],
          ['theme.modelOutline', 'border-strong'],
        ],
      },
      {
        id: 'modes',
        name: 'theme.partModes',
        colors: [
          ['settings.modeDefault', 'mode-default'],
          ['settings.modeAcceptEdits', 'mode-accept'],
          ['settings.modePlan', 'mode-plan'],
          ['settings.modeAuto', 'mode-auto'],
        ],
      },
      { id: 'dictation', name: 'theme.partDictation', colors: [['theme.recording', 'recording', 'surface-2']] },
      {
        id: 'advisor',
        name: 'theme.partAdvisor',
        colors: [
          ['theme.labelBar', 'advisor'],
          ['theme.text', 'advisor-text', 'bg-main'],
          ['theme.background', 'advisor-bg'],
          ['theme.selectedOutline', 'advisor-line'],
        ],
      },
      {
        id: 'persona',
        name: 'theme.partPersona',
        colors: [
          ['theme.text', 'persona', 'bg-main'],
          ['theme.background', 'persona-bg'],
          ['theme.outline', 'persona-line'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupWaiting',
    short: 'theme.shortWaiting',
    parts: [
      {
        id: 'permission',
        name: 'theme.partPermission',
        colors: [
          ['theme.background', 'wait-bg'],
          ['theme.outline', 'wait-border'],
          ['theme.titleText', 'wait-text', 'wait-bg'],
          ['theme.detail', 'wait-text-2', 'wait-bg'],
          ['theme.iconAllow', 'accent'],
          ['theme.allowText', 'accent-ink', 'accent'],
          ['theme.alwaysButton', 'wait-btn'],
          ['theme.alwaysText', 'wait-btn-text', 'wait-btn'],
          ['theme.noteBackground', 'wait-note'],
        ],
      },
      {
        id: 'question',
        name: 'theme.partQuestion',
        colors: [
          ['theme.option', 'option'],
          ['theme.optionText', 'wait-muted', 'option'],
          ['theme.selectedOption', 'option-on'],
          ['theme.selectedOutline', 'accent-soft'],
          ['theme.unselectedOption', 'option-off'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupButtons',
    short: 'theme.shortButtons',
    parts: [
      {
        id: 'buttons',
        name: 'theme.partButtons',
        colors: [
          ['theme.mainBackground', 'text'],
          ['theme.mainText', 'ink', 'text'],
          ['theme.secondaryBackground', 'surface-2'],
          ['theme.outlinedOutline', 'border-strong'],
          ['theme.outlinedText', 'text-2', 'bg-main'],
        ],
      },
      {
        id: 'icons',
        name: 'theme.partIcons',
        colors: [
          ['theme.background', 'surface-4'],
          ['theme.openActive', 'surface-5'],
        ],
      },
      {
        id: 'field',
        name: 'theme.partField',
        colors: [
          ['theme.background', 'surface-2'],
          ['theme.outline', 'border-strong'],
          ['theme.activeOutline', 'border-focus'],
          ['theme.invalidOutline', 'err'],
          ['theme.placeholder', 'text-faint'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupMenus',
    short: 'theme.shortMenus',
    parts: [
      {
        id: 'menu',
        name: 'theme.partMenu',
        colors: [
          ['theme.background', 'menu'],
          ['theme.hoveredRow', 'menu-hover'],
          ['theme.text', 'text-strong', 'menu'],
          ['theme.selectedRow', 'accent-soft', 'menu'],
          ['theme.outline', 'border-strong'],
        ],
      },
      {
        id: 'dialog',
        name: 'theme.partDialog',
        zone: 'flush',
        colors: [
          ['theme.background', 'bg-main'],
          ['theme.titleText', 'text-strong', 'bg-main'],
          ['theme.text', 'text-2', 'bg-main'],
          ['theme.outline', 'border-strong'],
          ['theme.scrim', 'overlay'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupCode',
    short: 'theme.shortCode',
    parts: [
      {
        id: 'diff',
        name: 'theme.partDiff',
        zone: 'flush',
        colors: [
          ['theme.background', 'bg-app'],
          ['theme.sectionHeader', 'surface-1'],
          ['theme.addedLine', 'ok-bg'],
          ['theme.addedText', 'ok-text', 'bg-app'],
          ['theme.addedNumber', 'ok-line'],
          ['theme.deletedLine', 'del-bg'],
          ['theme.deletedText', 'err-text', 'bg-app'],
          ['theme.deletedNumber', 'del-line'],
        ],
      },
      {
        id: 'failure',
        name: 'theme.partFailure',
        colors: [
          ['theme.background', 'err-bg'],
          ['theme.outline', 'err-border'],
          ['theme.iconBackground', 'err'],
          ['theme.icon', 'err-ink', 'err'],
          ['theme.text', 'err-muted', 'err-bg'],
          ['theme.outputBackground', 'err-pre'],
          ['theme.outputText', 'err-text', 'err-pre'],
        ],
      },
    ],
  },
  {
    name: 'theme.groupTasks',
    short: 'theme.shortTasks',
    parts: [
      {
        id: 'pulls',
        name: 'theme.partPulls',
        colors: [
          ['theme.pullOpen', 'ok', 'bg-main'],
          ['theme.pullReview', 'remote-dot'],
          ['theme.pullReviewText', 'remote-text', 'bg-main'],
          ['theme.pullMerged', 'merged', 'bg-main'],
          ['theme.pullFailed', 'err', 'bg-main'],
        ],
      },
      {
        id: 'ticket',
        name: 'theme.partTicket',
        colors: [
          ['theme.jiraLogo', 'jira'],
          ['theme.background', 'surface-3'],
          ['theme.code', 'text-strong', 'surface-3'],
          ['theme.titleText', 'text-muted', 'surface-3'],
        ],
      },
      {
        id: 'card',
        name: 'theme.partCard',
        zone: 'side',
        colors: [
          ['theme.background', 'surface-1'],
          ['theme.titleText', 'text', 'surface-1'],
          ['theme.detail', 'text-dim', 'surface-1'],
          ['theme.newTaskOutline', 'border-dashed'],
        ],
      },
    ],
  },
]

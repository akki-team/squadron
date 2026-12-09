export const REPO = 'akki-team/squadron'
const MAX_URL = 8000
const OPEN = '\u0001'
const CLOSE = '\u0002'

const TOKENS = String.raw`\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)|(?<=\b(?:Bearer|token|password|secret)[=: ]+)[^\s"',;]{6,}`
const EMAILS = String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function masker(home: string, projects: { name: string; path: string }[]) {
  const numbered = projects.map((p, i) => ({ ...p, n: i + 1 }))
  const paths = numbered.filter((p) => p.path).sort((a, b) => b.path.length - a.path.length)
  const names = numbered.filter((p) => p.name.length >= 3)
  const kinds: [string, (n?: number) => string, number?][] = [
    ...paths.map((p): [string, (n?: number) => string, number] => [escape(p.path), (n) => `~/…/project-${n}`, p.n]),
    ...(home ? [[escape(home), () => '~'] as [string, () => string]] : []),
    ...names.map((p): [string, (n?: number) => string, number] => [String.raw`(?<![\w-])${escape(p.name)}(?![\w-])`, (n) => `project-${n}`, p.n]),
    [TOKENS, () => '••••'],
    [EMAILS, () => '•••@•••'],
  ]
  const all = new RegExp(kinds.map(([source]) => `(${source})`).join('|'), 'gi')
  return (text: string) =>
    text.replace(all, (...found) => {
      const [, put, n] = kinds[found.slice(1, kinds.length + 1).findIndex((g) => g !== undefined)]
      return OPEN + put(n) + CLOSE
    })
}

export const plain = (text: string) => text.replaceAll(OPEN, '').replaceAll(CLOSE, '')

export const maskedCount = (text: string) => text.split(OPEN).length - 1

export const marked = (text: string) =>
  text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replaceAll(OPEN, '<mark>').replaceAll(CLOSE, '</mark>')

export function entries(log: string[]) {
  const out: string[] = []
  for (const line of log) {
    if (/^\[\d{4}-\d\d-\d\d\]/.test(line) || !out.length) out.push(line)
    else out[out.length - 1] += `\n${line}`
  }
  return out
}

export const errorsOf = (log: string[]) => entries(log).filter((e) => /^(?:\[[^\]]*\]){3}\[ERROR\]/.test(e))

export const today = (errors: string[], day = new Date().toISOString().slice(0, 10)) => errors.filter((e) => e.startsWith(`[${day}]`)).length

export type Report = { what: string; system?: string[]; errors?: string[]; log?: string[] }

const fence = (text: string) => '```\n' + text + '\n```'

export function issueBody({ what, system, errors, log }: Report) {
  let md = `### What happened\n${what.trim() || '…'}\n`
  if (system?.length) md += `\n### Environment\n${system.map((l) => `- ${l}`).join('\n')}\n`
  if (errors?.length) md += `\n### Recent errors\n${errors.map(fence).join('\n')}\n`
  if (log?.length) md += `\n### App log (last ${log.length} lines)\n<details>\n\n${fence(log.join('\n'))}\n</details>\n`
  return md
}

export const issueLink = (title: string, body: string) => `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title.trim())}&body=${encodeURIComponent(plain(body))}`

export function issueUrl(title: string, report: Report) {
  let log = report.log ?? []
  let url = issueLink(title, issueBody({ ...report, log }))
  while (url.length > MAX_URL && log.length) {
    log = log.slice(Math.max(1, Math.ceil(log.length / 10)))
    url = issueLink(title, issueBody({ ...report, log }))
  }
  return url.length > MAX_URL ? issueLink(title, issueBody({ what: report.what.slice(0, 3000), system: report.system })) : url
}

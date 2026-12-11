import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { availableParallelism, freemem, tmpdir, totalmem } from 'node:os'
import { basename, join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
export const instanceOf = (path) =>
  (/[\\/]\.claude[\\/]worktrees[\\/]([^\\/]+)$/.exec(path)?.[1] ?? basename(path))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'squadron'
export const driveDir = (name) => join(process.env.XDG_RUNTIME_DIR ?? tmpdir(), `squadron-dev-${name}`)

const GB = 2 ** 30
const alive = (pid) => {
  try {
    return process.kill(pid, 0)
  } catch (e) {
    return e.code === 'EPERM'
  }
}
const holder = (file) => {
  try {
    return readFileSync(file, 'utf8').trim().split(' ')
  } catch {
    return []
  }
}
export const limits = (total, env) => ({
  slots: Number(env.SQUADRON_DEV_SLOTS) || Math.max(1, Math.floor(total / 8 / GB)),
  minFree: Number(env.SQUADRON_DEV_MIN_FREE_GB) * GB || Math.min(4 * GB, total / 4),
})
export const takeSlot = (dir, slots, owner) => {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (let n = 0; n < slots; n++) {
    const file = join(dir, String(n))
    try {
      writeFileSync(file, `${process.pid} ${owner}`, { flag: 'wx' })
      return file
    } catch {}
    const [pid] = holder(file)
    if (!pid || !alive(Number(pid))) rmSync(file, { force: true }), n--
  }
}
export const running = (dir) => {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return readdirSync(dir)
    .map((f) => holder(join(dir, f)))
    .filter(([pid]) => pid && alive(Number(pid)))
    .map(([, name]) => name)
}

const free = (port) =>
  new Promise((done) => {
    const server = createServer()
    server.once('error', () => done(false))
    server.once('listening', () => server.close(() => done(true)))
    server.listen(port, '127.0.0.1')
  })

if (process.argv[1] === import.meta.filename) {
  const name = instanceOf(root)
  const headless = process.argv.includes('--headless')
  const check = process.argv.includes('--check')
  if (headless || check) {
    const { slots, minFree } = limits(totalmem(), process.env)
    const dir = driveDir('slots.d')
    const state = () => {
      const held = running(dir)
      const mem = freemem()
      const ok = held.length < slots && mem >= minFree
      const text = `${held.length}/${slots} headless apps running${held.length ? ` (${held.join(', ')})` : ''}, ${(mem / GB).toFixed(1)} GB free of ${(minFree / GB).toFixed(1)} GB needed (SQUADRON_DEV_SLOTS, SQUADRON_DEV_MIN_FREE_GB)`
      return { ok, text, key: `${held} ${mem >= minFree}` }
    }
    if (check) {
      const { ok, text } = state()
      console.log(`Squadron dev "${name}": ${ok ? 'can launch now' : 'would wait'}, ${text}`)
      process.exit(ok ? 0 : 1)
    }
    process.env.CARGO_BUILD_JOBS ??= String(Math.max(1, Math.floor(availableParallelism() / slots)))
    for (let said = ''; ; await new Promise((done) => setTimeout(done, 5000))) {
      const slot = freemem() >= minFree && takeSlot(dir, slots, name)
      if (slot) {
        process.on('exit', () => rmSync(slot, { force: true }))
        break
      }
      const { text, key } = state()
      if (key !== said) (said = key), console.log(`Squadron dev "${name}": waiting, ${text}`)
    }
  }
  let port = 5173
  while (!(await free(port))) port++
  const identifier = `dev.squadron.desktop.dev.${name}`
  const drive = driveDir(name)
  mkdirSync(drive, { recursive: true, mode: 0o700 })
  const config = { identifier, build: { devUrl: `http://localhost:${port}`, beforeDevCommand: `pnpm exec vite --port ${port} --strictPort` } }
  const env = {
    ...process.env,
    SQUADRON_INSTANCE: name,
    SQUADRON_IDENTIFIER: identifier,
    VITE_SQUADRON_INSTANCE: name,
    SQUADRON_VITE_CACHE: process.env.SQUADRON_VITE_CACHE ?? `node_modules/.vite-${name}`,
    SQUADRON_DEBUG_DIR: drive,
  }
  const tauri = ['pnpm', 'exec', 'tauri', 'dev', '--config', 'src-tauri/tauri.dev.conf.json', '--config', JSON.stringify(config)]
  const [command, ...args] = headless ? ['nice', '-n', '19', 'ionice', '-c', '3', 'xvfb-run', '-a', '-s', '-screen 0 1920x1200x24', ...tauri] : tauri
  console.log(`Squadron dev "${name}": ${identifier} on http://localhost:${port}${headless ? ', headless' : ''}, driven by scripts/drive.mjs through ${drive}`)
  const log = createWriteStream(join(drive, 'log'))
  const child = spawn(command, args, { cwd: root, env, stdio: ['inherit', 'pipe', 'pipe'] })
  for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) from.on('data', (chunk) => (to.write(chunk), log.write(chunk)))
  child.on('error', (e) => (console.error(`${command}: ${e.message}`), process.exit(1)))
  child.on('exit', (code) => process.exit(code ?? 1))
}

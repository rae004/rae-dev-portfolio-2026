// One command for the accessibility scan: builds the app for the local
// environment, serves it with `vite preview` on a fixed port, runs the scan
// and always stops the server. Exit code 1 on any axe violation.
//
//   pnpm test:a11y
//
// Environment:
//   A11Y_PORT         preview port, default 4319 (never 5173: that is another app)
//   A11Y_SKIP_BUILD=1 reuse the existing dist-a11y build
//   A11Y_BASE_URL     scan an already running server instead of building and serving
//   CHROME_PATH       Chrome binary, default /usr/bin/google-chrome
//   A11Y_BROWSER_URL  use an already running Chrome (--remote-debugging-port) instead
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import { scan } from './scan.mjs'

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.A11Y_PORT ?? 4319)
const OUT_DIR = 'dist-a11y'
const VITE = join(FRONTEND, 'node_modules/vite/bin/vite.js')

const portOpen = port =>
  new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('connect', () => (socket.destroy(), resolve(true)))
    socket.once('error', () => resolve(false))
  })

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

const build = () => {
  // Local environment: WordPress at localhost:8080, which the scan intercepts
  // (its reCAPTCHA status is a fixture saying "disabled", so no Google script
  // is ever requested). Type-checking is the
  // lint job's business (pnpm build).
  const result = spawnSync(
    process.execPath,
    [VITE, 'build', '--mode', 'development', '--outDir', OUT_DIR, '--emptyOutDir'],
    { cwd: FRONTEND, stdio: 'inherit', env: { ...process.env, APP_ENV: 'local' } }
  )
  if (result.status !== 0) throw new Error('The build failed')
}

let server
const stopServer = async () => {
  if (!server || server.exitCode !== null) return
  server.kill('SIGTERM')
  for (let i = 0; i < 20 && server.exitCode === null; i += 1) await sleep(100)
  if (server.exitCode === null) server.kill('SIGKILL')
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stopServer().finally(() => process.exit(130)))
}

const main = async () => {
  let baseUrl = process.env.A11Y_BASE_URL
  if (!baseUrl) {
    if (await portOpen(PORT)) throw new Error(`Port ${PORT} is already in use`)
    if (process.env.A11Y_SKIP_BUILD !== '1') build()
    server = spawn(
      process.execPath,
      [
        VITE,
        'preview',
        '--outDir',
        OUT_DIR,
        '--host',
        '127.0.0.1',
        '--port',
        String(PORT),
        '--strictPort',
      ],
      { cwd: FRONTEND, stdio: ['ignore', 'inherit', 'inherit'] }
    )
    for (let i = 0; i < 100 && !(await portOpen(PORT)); i += 1) {
      if (server.exitCode !== null) throw new Error('The preview server exited early')
      await sleep(100)
    }
    if (!(await portOpen(PORT))) throw new Error('The preview server did not start')
    baseUrl = `http://127.0.0.1:${PORT}`
  }
  console.log(`Scanning ${baseUrl}`)
  return scan({ baseUrl })
}

let ok = false
try {
  ok = await main()
} catch (error) {
  console.error(error.message)
} finally {
  await stopServer()
  if (!process.env.A11Y_BASE_URL) {
    await sleep(200)
    if (await portOpen(PORT)) console.error(`Warning: port ${PORT} is still in use after stopping`)
    else console.log(`Preview server stopped; port ${PORT} is free.`)
  }
}
process.exit(ok ? 0 : 1)

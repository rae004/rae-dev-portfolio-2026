// The accessibility scan: drives headless Chrome through every page type in
// every theme and runs axe-core on each. See frontend/README.md, "Accessibility scan".
//
// The browser never reaches the internet. Every request is intercepted:
//   - the app itself (the preview server) passes through,
//   - WordPress REST calls are answered from ./fixtures,
//   - placeholder images are generated,
//   - everything else is aborted and reported.
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { answerRestRoute, loadFixture } from './mock-api.mjs'
import { PLACEHOLDER_PREFIX, placeholderSvg } from './placeholder.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const DESKTOP = { width: 1280, height: 900 }
const PHONE = { width: 375, height: 812 }
// The theme the app picks for a visitor whose browser prefers a light scheme.
const DEFAULT_THEME = 'corporate'
const CONCURRENCY = Number(process.env.A11Y_CONCURRENCY ?? 3)
const CHROME_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]

// Known problems the scan must not fail on yet. Keep this list empty if you
// can; every entry needs a reason and a way out. `selector` is compared with
// the axe target of the failing node. Both rule and route are required.
const EXCLUSIONS = [
  // { rule: 'color-contrast', route: '/photos', selector: '.example', reason: 'why' },
]

// ---------------------------------------------------------------- inputs

/** Theme ids, read from the theme switcher itself so the list cannot drift. */
export const readThemes = () => {
  const source = readFileSync(join(HERE, '../src/components/ThemeSwitcher.tsx'), 'utf8')
  const group = source.slice(source.indexOf('themeGroups'), source.indexOf('allThemeIds'))
  return [...group.matchAll(/\bid:\s*'([a-z-]+)'/g)].map(match => match[1])
}

/** The pages to scan, with text that proves the page's data really rendered. */
export const buildRoutes = () => {
  const resume = loadFixture('resume')
  const software = loadFixture('software-projects')
  const media = loadFixture('media-projects')
  const collections = loadFixture('photo-collections')
  const withDemo = software.find(project => project.project_demo_link)
  const withoutDemo = software.find(project => !project.project_demo_link)
  const music = media.find(item => item.id === 9001)
  const audio = media.find(item => item.id === 9002)
  const audioSparse = media.find(item => item.id === 9003)
  const devMusic = media.find(item => item.project_type === 'Music' && item.id < 9000)
  if (!withDemo || !withoutDemo || !music || !audio || !audioSparse || !devMusic) {
    throw new Error('The fixtures lack a state the scan needs; run pnpm test:a11y:record')
  }
  // Rendered HTML; the page compares it as text (see loadRoute).
  const title = item => item.title.rendered ?? item.title
  const route = (name, path, expected, extra = {}) => ({ name, path, expected, ...extra })
  return [
    route('home', '/', 'Hello there'),
    route('resume', '/resume', title(resume[0])),
    route('resume item', `/resume/${resume[0].slug}`, title(resume[0])),
    route('projects', '/projects', title(software[0])),
    route('project with demo link', `/projects/${withDemo.slug}`, title(withDemo)),
    route('project without demo link', `/projects/${withoutDemo.slug}`, title(withoutDemo)),
    route('media', '/media', title(music)),
    route('media music, streaming links', `/media/${music.slug}`, title(music)),
    route('media music from dev data', `/media/${devMusic.slug}`, title(devMusic)),
    route('media audio post', `/media/${audio.slug}`, title(audio)),
    route('media audio post, sparse', `/media/${audioSparse.slug}`, title(audioSparse)),
    route('photos', '/photos', title(collections[0])),
    route('photo collection', `/photos/${collections[0].slug}`, title(collections[0]), {
      waitForImages: true,
    }),
    route('contact', '/contact', 'Send'),
    route('contact, validation errors', '/contact', 'Send', { setup: submitEmptyContactForm }),
    route('accessibility', '/accessibility', 'ccessib'),
    route('unknown URL', '/this-page-does-not-exist', null),
  ]
}

// Clicking submit with nothing filled in only validates: no field is valid, so
// the form never sends anything (and the browser could not reach the contact
// endpoint anyway).
async function submitEmptyContactForm(page) {
  await page.click('button[type="submit"]')
  await page.waitForSelector('[aria-invalid="true"]', { timeout: 5000 })
}

// ---------------------------------------------------------------- browser

const findChrome = () => {
  const candidates = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : CHROME_CANDIDATES
  const found = candidates.find(path => existsSync(path))
  if (!found) {
    throw new Error(
      `No Chrome found (looked at ${candidates.join(', ')}). Set CHROME_PATH, or A11Y_BROWSER_URL to ` +
        'a Chrome started with --remote-debugging-port (see frontend/README.md, "Accessibility scan").'
    )
  }
  return found
}

const openBrowser = async () => {
  if (process.env.A11Y_BROWSER_URL) {
    return puppeteer.connect({ browserURL: process.env.A11Y_BROWSER_URL })
  }
  return puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    // No sandbox: CI runners and containers forbid the user namespaces it needs,
    // and the browser only ever loads this repo's own build.
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  })
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

/** Wires request interception into a page. Everything seen is recorded in `log`. */
async function guardNetwork(page, baseUrl, log) {
  const origin = new URL(baseUrl).origin
  await page.setRequestInterception(true)
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'about:') {
      return request.continue()
    }
    if (url.origin === origin) {
      if (url.pathname.startsWith(PLACEHOLDER_PREFIX)) {
        const [, width, height] = /(\d+)x(\d+)\.svg$/.exec(url.pathname) ?? []
        return request.respond({
          status: 200,
          contentType: 'image/svg+xml',
          body: placeholderSvg(width ?? 640, height ?? 360),
        })
      }
      return request.continue()
    }
    const restRoute = url.searchParams.get('rest_route')
    if (restRoute !== null) {
      if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers: CORS })
      const answer = answerRestRoute(restRoute, url.searchParams)
      if (answer) {
        log.mocked.push(request.url())
        return request.respond({
          status: answer.status,
          contentType: 'application/json',
          headers: CORS,
          body: JSON.stringify(answer.body),
        })
      }
      log.unmocked.push(request.url())
      return request.respond({
        status: 404,
        contentType: 'application/json',
        headers: CORS,
        body: JSON.stringify({ code: 'no_fixture', message: 'No fixture', data: { status: 404 } }),
      })
    }
    log.blocked.push(request.url())
    return request.abort('blockedbyclient')
  })
}

// ---------------------------------------------------------------- scanning

const settle = page =>
  page.evaluate(
    () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )

async function loadRoute(page, baseUrl, route) {
  await page.goto(new URL(route.path, baseUrl).href, { waitUntil: 'networkidle0', timeout: 60000 })
  // No transitions or animations: a theme switch must land on its final colours
  // before axe measures contrast, not a frame halfway.
  await page.addStyleTag({
    content: '*,*::before,*::after{transition:none!important;animation:none!important}',
  })
  await page.waitForFunction(
    expected =>
      !!document.querySelector('main h1, h1, h2') &&
      !document.querySelector('.loading, .skeleton, [aria-busy="true"]') &&
      (expected === null ||
        document.body.innerText.includes(
          new DOMParser().parseFromString(expected, 'text/html').body.textContent.trim()
        )),
    { timeout: 20000 },
    route.expected
  )
  if (route.waitForImages) {
    await page.waitForFunction(
      () => [...document.images].every(image => image.complete && image.naturalWidth > 0),
      { timeout: 20000 }
    )
  }
  const failed = await page.evaluate(() => !!document.querySelector('.alert-error'))
  if (failed) throw new Error('the page shows an error state (.alert-error)')
  if (route.setup) await route.setup(page)
  await settle(page)
}

const slim = (result, kind) =>
  result[kind].map(rule => ({
    id: rule.id,
    impact: rule.impact,
    help: rule.help,
    helpUrl: rule.helpUrl,
    nodes: rule.nodes.map(node => {
      const checks = [...node.any, ...node.all, ...node.none]
      return {
        target: node.target.join(' '),
        html: node.html.slice(0, 240),
        summary: (node.failureSummary ?? '').split('\n').slice(0, 3).join(' ').trim(),
        data: checks.map(check => check.data).find(data => data && typeof data === 'object'),
      }
    }),
  }))

const isExcluded = (rule, route, node) =>
  EXCLUSIONS.some(
    entry =>
      entry.rule === rule.id &&
      entry.route === route.path &&
      node.target.split(' ').some(part => part.includes(entry.selector))
  )

async function runAxe(page) {
  await page.evaluate(AXE_SOURCE)
  const result = await page.evaluate(
    tags =>
      axe.run(document, {
        runOnly: { type: 'tag', values: tags },
        resultTypes: ['violations', 'incomplete'],
      }),
    AXE_TAGS
  )
  return { violations: slim(result, 'violations'), incomplete: slim(result, 'incomplete') }
}

/** One page load, scanned in each of `variants` ({ label, theme?, viewport? }). */
async function scanRoute(browser, baseUrl, route, variants, log) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  try {
    await guardNetwork(page, baseUrl, log)
    await page.emulateMediaFeatures([
      { name: 'prefers-color-scheme', value: 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ])
    await page.setViewport(DESKTOP)
    await loadRoute(page, baseUrl, route)
    const runs = []
    for (const variant of variants) {
      if (variant.viewport) {
        await page.setViewport(variant.viewport)
        await settle(page)
      }
      await page.evaluate(theme => {
        document.documentElement.setAttribute('data-theme', theme)
      }, variant.theme)
      await settle(page)
      runs.push({ route, variant, ...(await runAxe(page)) })
    }
    return { runs, errors }
  } finally {
    await page.close()
  }
}

// ---------------------------------------------------------------- reporting

const describeData = data =>
  data && data.contrastRatio !== undefined
    ? `foreground ${data.fgColor} on background ${data.bgColor}, ratio ${data.contrastRatio} ` +
      `(needs ${data.expectedContrastRatio}), ${data.fontSize ?? '?'} / weight ${data.fontWeight ?? '?'}`
    : ''

/** Groups identical findings across themes: rule + route + state + selector. */
const group = (runs, kind) => {
  const groups = new Map()
  for (const run of runs) {
    for (const rule of run[kind]) {
      for (const node of rule.nodes) {
        if (kind === 'violations' && isExcluded(rule, run.route, node)) continue
        const key = [rule.id, run.route.name, node.target].join('|')
        const entry = groups.get(key) ?? { rule, route: run.route, node, variants: [], colours: {} }
        entry.variants.push(run.variant.label)
        const colours = describeData(node.data)
        if (colours) (entry.colours[colours] ??= []).push(run.variant.label)
        groups.set(key, entry)
      }
    }
  }
  return [...groups.values()]
}

const summaryLine = (themeCount, routeCount, runs) =>
  `${routeCount} pages, ${themeCount} themes at ${DESKTOP.width}x${DESKTOP.height} plus one ` +
  `${PHONE.width}x${PHONE.height} pass in ${DEFAULT_THEME}: ${runs} axe runs.`

export async function scan({ baseUrl, resultsDir = join(HERE, 'results') }) {
  const themes = readThemes()
  if (themes.length === 0) throw new Error('No themes found in ThemeSwitcher.tsx')
  if (!themes.includes(DEFAULT_THEME)) throw new Error(`Default theme ${DEFAULT_THEME} not listed`)
  const routes = buildRoutes()
  const variants = [
    ...themes.map(theme => ({ label: theme, theme })),
    { label: `phone ${PHONE.width}px`, theme: DEFAULT_THEME, viewport: PHONE },
  ]

  const log = { mocked: [], unmocked: [], blocked: [] }
  const browser = await openBrowser()
  const failures = []
  const runs = []
  const pageErrors = []
  try {
    const queue = [...routes]
    const worker = async () => {
      for (let route = queue.shift(); route; route = queue.shift()) {
        const started = Date.now()
        try {
          const result = await scanRoute(browser, baseUrl, route, variants, log)
          runs.push(...result.runs)
          pageErrors.push(...result.errors.map(error => `${route.path}: ${error}`))
          console.log(`  scanned ${route.name} (${route.path}) in ${Date.now() - started} ms`)
        } catch (error) {
          failures.push(`${route.name} (${route.path}): ${error.message}`)
          console.log(`  FAILED  ${route.name} (${route.path})`)
        }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  } finally {
    if (process.env.A11Y_BROWSER_URL) await browser.disconnect()
    else await browser.close()
  }

  const violations = group(runs, 'violations')
  const incomplete = group(runs, 'incomplete')
  await mkdir(resultsDir, { recursive: true })
  await writeFile(
    join(resultsDir, 'axe-results.json'),
    JSON.stringify({ themes, routes, violations, incomplete, network: log, failures }, null, 2)
  )

  // ---- report
  const lines = []
  lines.push(summaryLine(themes.length, routes.length, runs.length))
  lines.push(
    `Requests: ${log.mocked.length} answered from fixtures, ${log.blocked.length} external blocked, ` +
      `${log.unmocked.length} API calls without a fixture.`
  )
  if (log.blocked.length) {
    lines.push(`Blocked external requests (nothing left the machine):`)
    for (const url of [...new Set(log.blocked)]) lines.push(`  ${url}`)
  }
  let failed = false
  if (log.unmocked.length) {
    failed = true
    lines.push('', 'UNMOCKED API CALLS (add a fixture):')
    for (const url of [...new Set(log.unmocked)]) lines.push(`  ${url}`)
  }
  if (failures.length) {
    failed = true
    lines.push('', 'PAGES THAT DID NOT LOAD PROPERLY:')
    for (const failure of failures) lines.push(`  ${failure}`)
  }
  if (pageErrors.length) {
    lines.push('', `Uncaught page errors (not failing): ${pageErrors.length}`)
    for (const error of [...new Set(pageErrors)].slice(0, 5)) lines.push(`  ${error}`)
  }
  if (EXCLUSIONS.length) {
    lines.push('', `Exclusions in force: ${EXCLUSIONS.length}`)
    for (const entry of EXCLUSIONS) {
      lines.push(`  ${entry.rule} on ${entry.route} (${entry.selector}): ${entry.reason}`)
    }
  }
  if (incomplete.length) {
    const byRule = new Map()
    for (const entry of incomplete) {
      const item = byRule.get(entry.rule.id) ?? { nodes: 0, routes: new Set() }
      item.nodes += 1
      item.routes.add(entry.route.path)
      byRule.set(entry.rule.id, item)
    }
    lines.push('', 'Incomplete (axe could not decide; not failing):')
    for (const [id, item] of byRule) {
      lines.push(`  ${id}: ${item.nodes} elements on ${[...item.routes].join(', ')}`)
    }
  }
  if (violations.length) {
    failed = true
    lines.push('', `ACCESSIBILITY VIOLATIONS: ${violations.length}`)
    for (const entry of violations) {
      const themesHit =
        entry.variants.length === variants.length
          ? 'all themes and phone'
          : entry.variants.join(', ')
      lines.push(
        '',
        `  [${entry.rule.impact}] ${entry.rule.id}: ${entry.rule.help}`,
        `    route: ${entry.route.name} (${entry.route.path})`,
        `    themes: ${themesHit}`,
        `    selector: ${entry.node.target}`,
        `    html: ${entry.node.html}`
      )
      for (const [colours, where] of Object.entries(entry.colours)) {
        lines.push(
          `    colours (${where.slice(0, 3).join(', ')}${where.length > 3 ? ', ...' : ''}): ${colours}`
        )
      }
      lines.push(`    ${entry.rule.helpUrl}`)
    }
  } else {
    lines.push('', 'No axe violations.')
  }
  const text = lines.join('\n')
  console.log(`\n${text}`)
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import('node:fs/promises')
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `## Accessibility scan\n\n${failed ? 'Failed' : 'Passed'}\n\n\`\`\`\n${text}\n\`\`\`\n`
    )
  }
  return !failed
}

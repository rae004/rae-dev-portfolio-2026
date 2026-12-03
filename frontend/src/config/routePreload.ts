// Every page's code is split out of the main script, and this is the hint
// that keeps landing on a page fast.
//
// Each route loads its page component on demand (see src/routes/), so a
// visitor only downloads and runs the code for the page they are on. On its
// own that would make every landing slower: the browser would only learn
// about the page's file after running the main script. So index.html carries
// a tiny script that preloads the files for the current address, in parallel
// with the main script.
//
// Navigation inside the app does not use this: the router fetches the next
// page's file when its link is hovered, focused or touched (App.tsx).
//
// Kept free of browser and Vite imports so the build config and the tests can
// both use it.

interface SplitPage {
  /** Regular expression source, matched against the path with any trailing slash removed. */
  pattern: string
  /** The page's source module, as Rollup names it. */
  source: string
}

/** One entry per route in src/routes/. A test checks none is missing. */
export const SPLIT_PAGES: SplitPage[] = [
  { pattern: '^/$', source: 'src/pages/HomePage.tsx' },
  { pattern: '^/resume$', source: 'src/pages/ResumePage.tsx' },
  { pattern: '^/resume/[^/]+$', source: 'src/pages/ResumeDetailPage.tsx' },
  { pattern: '^/projects$', source: 'src/pages/ProjectsPage.tsx' },
  { pattern: '^/projects/[^/]+$', source: 'src/pages/SoftwareProjectDetailPage.tsx' },
  { pattern: '^/media$', source: 'src/pages/EnhancedMediaPage.tsx' },
  { pattern: '^/media/[^/]+$', source: 'src/pages/MediaDetailPage.tsx' },
  { pattern: '^/photos$', source: 'src/pages/PhotosPage.tsx' },
  { pattern: '^/photos/[^/]+$', source: 'src/pages/PhotoCollectionPage.tsx' },
  { pattern: '^/contact$', source: 'src/pages/ContactPage.tsx' },
  { pattern: '^/accessibility$', source: 'src/pages/AccessibilityPage.tsx' },
]

interface BuiltChunk {
  type: string
  fileName: string
  facadeModuleId?: string | null
  isEntry?: boolean
  imports?: string[]
}

/** A path pattern and the built files a page matching it needs. */
export type PagePreload = [pattern: string, files: string[]]

/**
 * For each page in SPLIT_PAGES found in this build: its own file, then every
 * file it imports (code shared between pages lands in files of its own).
 * The main script is left out: index.html already loads it.
 */
export const findSplitPageFiles = (
  bundle: Record<string, BuiltChunk> | undefined
): PagePreload[] => {
  const chunks = Object.values(bundle ?? {}).filter(chunk => chunk.type === 'chunk')
  const byFileName = new Map(chunks.map(chunk => [chunk.fileName, chunk]))

  const filesFor = (page: BuiltChunk): string[] => {
    const seen = new Set<string>()
    const visit = (chunk: BuiltChunk) => {
      if (chunk.isEntry || seen.has(chunk.fileName)) return
      seen.add(chunk.fileName)
      for (const imported of chunk.imports ?? []) {
        const next = byFileName.get(imported)
        if (next) visit(next)
      }
    }
    visit(page)
    return [...seen].map(fileName => `/${fileName}`)
  }

  const pages: PagePreload[] = []
  for (const { pattern, source } of SPLIT_PAGES) {
    const page = chunks.find(chunk =>
      chunk.facadeModuleId?.replace(/\\/g, '/').endsWith(`/${source}`)
    )
    if (page) pages.push([pattern, filesFor(page)])
  }
  return pages
}

/** The JavaScript run inline in index.html. Plain ES5-style: it is not transpiled. */
export const buildRoutePreloadScriptBody = (pages: PagePreload[]): string =>
  `;(function () {
        var pages = ${JSON.stringify(pages)}
        var path = location.pathname.replace(/\\/+$/, '') || '/'
        for (var i = 0; i < pages.length; i++) {
          if (!new RegExp(pages[i][0]).test(path)) continue
          for (var j = 0; j < pages[i][1].length; j++) {
            var link = document.createElement('link')
            link.rel = 'modulepreload'
            link.href = pages[i][1][j]
            document.head.appendChild(link)
          }
          return
        }
      })()`

/** Empty when the build split nothing out (the dev server, or no matches). */
export const buildRoutePreloadScriptTag = (pages: PagePreload[]): string =>
  pages.length === 0
    ? ''
    : `<script>\n      // Preloads this page's own script. See src/config/routePreload.ts.\n      ${buildRoutePreloadScriptBody(pages)}\n    </script>`

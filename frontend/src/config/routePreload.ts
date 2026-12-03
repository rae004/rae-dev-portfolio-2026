// Pages whose code is split out of the main script, and the hint that keeps
// landing on them fast.
//
// The Home page (turntable and its animation library) and the Contact page
// (form library) are about a third of the app's JavaScript, and no other page
// needs them. Their routes load them on demand (see src/routes/index.tsx and
// contact.tsx), so every other page downloads and runs less.
//
// On its own that would make Home and Contact slower to land on: the browser
// would only learn about the page's file after running the main script. So
// index.html carries a tiny script that preloads the file for the current
// address, in parallel with the main script.
//
// Kept free of browser and Vite imports so the build config and the tests can
// both use it.

/** Page path → the source module (as Rollup names it) of that page's chunk. */
export const SPLIT_PAGES: Record<string, string> = {
  '/': 'src/pages/HomePage.tsx',
  '/contact': 'src/pages/ContactPage.tsx',
}

interface BuiltChunk {
  type: string
  fileName: string
  facadeModuleId?: string | null
}

/** Page path → built file, for the pages in SPLIT_PAGES found in this build. */
export const findSplitPageFiles = (
  bundle: Record<string, BuiltChunk> | undefined
): Record<string, string> => {
  const files: Record<string, string> = {}
  for (const chunk of Object.values(bundle ?? {})) {
    if (chunk.type !== 'chunk' || !chunk.facadeModuleId) continue
    const moduleId = chunk.facadeModuleId.replace(/\\/g, '/')
    for (const [path, source] of Object.entries(SPLIT_PAGES)) {
      if (moduleId.endsWith(`/${source}`)) files[path] = `/${chunk.fileName}`
    }
  }
  return files
}

/** The JavaScript run inline in index.html. Plain ES5-style: it is not transpiled. */
export const buildRoutePreloadScriptBody = (files: Record<string, string>): string =>
  `;(function () {
        var files = ${JSON.stringify(files)}
        var file = files[location.pathname.replace(/\\/+$/, '') || '/']
        if (!file) return
        var link = document.createElement('link')
        link.rel = 'modulepreload'
        link.href = file
        document.head.appendChild(link)
      })()`

/** Empty when the build split nothing out (the dev server, or no matches). */
export const buildRoutePreloadScriptTag = (files: Record<string, string>): string =>
  Object.keys(files).length === 0
    ? ''
    : `<script>\n      // Preloads this page's own script. See src/config/routePreload.ts.\n      ${buildRoutePreloadScriptBody(files)}\n    </script>`

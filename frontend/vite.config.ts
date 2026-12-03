/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { buildRobotsTxt, buildSitemapXml } from './src/config/seoFiles'
import { buildApiPreconnectTag } from './src/config/apiOrigins'
import { buildEarlyApiScriptTag } from './src/config/earlyApi'
import { buildRoutePreloadScriptTag, findSplitPageFiles } from './src/config/routePreload'

// The release version lives in git tags only; package.json carries a 0.0.0
// placeholder. Deploys pass the tag in as APP_VERSION (see
// .github/workflows/deploy-frontend.yml). Local builds show the placeholder.
const appVersion = process.env.APP_VERSION || '0.0.0'

// Writes robots.txt (and, for production, sitemap.xml) into the build. Without
// real files the host answers those URLs with the app's index.html, which
// crawlers read as an invalid robots.txt.
const seoFiles = (appEnv: string): Plugin => ({
  name: 'seo-files',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobotsTxt(appEnv) })
    if (appEnv === 'production') {
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemapXml() })
    }
  },
})

// Adds a preconnect hint for this build's WordPress host to index.html, so the
// browser opens that connection while the app's JavaScript is still loading.
const apiPreconnect = (appEnv: string): Plugin => ({
  name: 'api-preconnect',
  transformIndexHtml: html =>
    html.replace('</title>', `</title>\n    ${buildApiPreconnectTag(appEnv)}`),
})

// Adds the inline script that starts a page's first API call from index.html,
// straight after the preconnect hint (see src/config/earlyApi.ts).
const earlyApi = (appEnv: string): Plugin => ({
  name: 'early-api',
  transformIndexHtml: {
    order: 'post',
    handler: html =>
      html.replace(/(<link rel="preconnect"[^>]*>)/, `$1\n    ${buildEarlyApiScriptTag(appEnv)}`),
  },
})

// Adds the inline script that preloads the current page's own chunk, for the
// pages split out of the main script (see src/config/routePreload.ts).
const routePreload = (): Plugin => ({
  name: 'route-preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, ctx) => {
      const tag = buildRoutePreloadScriptTag(findSplitPageFiles(ctx.bundle))
      return tag ? html.replace(/(<link rel="preconnect"[^>]*>)/, `$1\n    ${tag}`) : html
    },
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Determine app environment from various sources
  const getAppEnvironment = (): string => {
    // 1. Check explicit APP_ENV environment variable
    if (process.env.APP_ENV) {
      return process.env.APP_ENV
    }

    // 2. Check for specific build modes
    if (mode === 'development') {
      return 'local' // dev server = local Docker environment
    }

    // 3. Check VITE_ENV for production builds with specific targets
    if (process.env.VITE_ENV === 'development') {
      return 'development' // AWS dev environment
    }

    if (process.env.VITE_ENV === 'production') {
      return 'production' // AWS production environment
    }

    // 4. Default fallback based on NODE_ENV
    return process.env.NODE_ENV === 'development' ? 'local' : 'production'
  }

  const appEnv = getAppEnvironment()

  console.log(`[Vite] Building for environment: ${appEnv}`)
  console.log(`[Vite] Mode: ${mode}, NODE_ENV: ${process.env.NODE_ENV}`)

  return {
    plugins: [react(), seoFiles(appEnv), apiPreconnect(appEnv), earlyApi(appEnv), routePreload()],

    // Environment variables configuration
    envPrefix: ['VITE_'],

    // Define config - inject build-time constants
    define: {
      // App environment for runtime detection
      __APP_ENV__: JSON.stringify(appEnv),
      // Release version from the deploy (the git tag). Preview builds append
      // a suffix like "-rc.142.a1b2c3d" so the footer badge on dev says
      // exactly which PR/commit is live there.
      __APP_VERSION__: JSON.stringify(`${appVersion}${process.env.APP_VERSION_SUFFIX ?? ''}`),
      // Legacy support
      __DEV__: JSON.stringify(process.env.NODE_ENV === 'development'),
    },

    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: true,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov', 'html'],
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/main.tsx',
          'src/routeTree.gen.ts',
          'src/test/**',
          'src/**/*.d.ts',
          'src/vite-env.d.ts',
        ],
      },
    },
  }
})

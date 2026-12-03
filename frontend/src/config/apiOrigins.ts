// Where WordPress lives for each build target, and the preconnect hint written
// into index.html for it (see the plugin in vite.config.ts). Kept free of
// browser and Vite imports so the build config, the runtime config and the
// tests can all use it.

export const WP_API_BASES = {
  local: 'http://localhost:8080',
  development: 'https://api-dev.rae-dev.com',
  production: 'https://api.rae-dev.com',
} as const

export type AppEnvName = keyof typeof WP_API_BASES

// Where uploaded media is served from (the CDK stack's media distribution).
// Local Docker WordPress offloads its uploads to the dev bucket.
export const MEDIA_ORIGINS: Record<AppEnvName, string> = {
  local: 'https://media-dev.rae-dev.com',
  development: 'https://media-dev.rae-dev.com',
  production: 'https://media.rae-dev.com',
}

/**
 * A preconnect hint for the WordPress API of this build.
 *
 * Every page's content comes from that host, but the browser only learns the
 * host once the app's JavaScript has run. The hint lets it open the
 * connection (DNS, TCP, TLS) while the JavaScript is still downloading.
 *
 * `crossorigin` is required: API calls are CORS requests, which use a separate
 * connection from ordinary ones. Without it the early connection is not the
 * one the calls use.
 */
export const buildApiPreconnectTag = (appEnv: string): string => {
  const base = WP_API_BASES[appEnv as AppEnvName] ?? WP_API_BASES.production
  return `<link rel="preconnect" href="${new URL(base).origin}" crossorigin />`
}

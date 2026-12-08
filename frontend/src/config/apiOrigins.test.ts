import { describe, it, expect } from 'vitest'
import { buildApiPreconnectTag, WP_API_BASES } from './apiOrigins'

describe('buildApiPreconnectTag', () => {
  it.each([
    ['local', 'http://localhost:8080'],
    ['development', 'https://api-dev.rae-dev.com'],
    ['production', 'https://api.rae-dev.com'],
  ])('points the %s build at its own WordPress host', (appEnv, origin) => {
    expect(buildApiPreconnectTag(appEnv)).toBe(
      `<link rel="preconnect" href="${origin}" crossorigin />`
    )
  })

  it('falls back to production for an unknown environment, like the runtime config', () => {
    expect(buildApiPreconnectTag('staging')).toContain('https://api.rae-dev.com')
  })

  // API calls are CORS requests; a hint without crossorigin opens a
  // connection they cannot use.
  it('always marks the connection as crossorigin', () => {
    for (const appEnv of Object.keys(WP_API_BASES)) {
      expect(buildApiPreconnectTag(appEnv)).toMatch(/ crossorigin /)
    }
  })
})

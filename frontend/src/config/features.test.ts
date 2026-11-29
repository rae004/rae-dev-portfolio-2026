import { describe, it, expect, afterEach, vi } from 'vitest'

// FEATURES is computed once at import time from the __APP_ENV__ build
// constant, so each test sets the constant and imports a fresh copy.
const loadFeatures = async (appEnv: string | undefined) => {
  vi.resetModules()
  vi.stubGlobal('__APP_ENV__', appEnv)
  return (await import('./features')).FEATURES
}

describe('FEATURES', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('photos', () => {
    it('is hidden in production', async () => {
      expect((await loadFeatures('production')).photos).toBe(false)
    })

    it('is shown on the dev site, so it can be reviewed there', async () => {
      expect((await loadFeatures('development')).photos).toBe(true)
    })

    it('is shown when running locally', async () => {
      expect((await loadFeatures('local')).photos).toBe(true)
    })

    it('is shown for an unrecognised environment rather than treating it as production', async () => {
      expect((await loadFeatures('staging')).photos).toBe(true)
    })
  })

  describe('blog', () => {
    it.each(['production', 'development', 'local'])('stays off in %s', async appEnv => {
      expect((await loadFeatures(appEnv)).blog).toBe(false)
    })
  })
})

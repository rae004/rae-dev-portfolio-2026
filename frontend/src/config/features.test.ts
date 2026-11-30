import { describe, it, expect, afterEach, vi } from 'vitest'

// No flag depends on the build environment today. Each test still sets the
// __APP_ENV__ build constant and imports a fresh copy, to prove that.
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
    it.each(['production', 'development', 'local'])('is on in %s', async appEnv => {
      expect((await loadFeatures(appEnv)).photos).toBe(true)
    })
  })

  describe('blog', () => {
    it.each(['production', 'development', 'local'])('stays off in %s', async appEnv => {
      expect((await loadFeatures(appEnv)).blog).toBe(false)
    })
  })
})

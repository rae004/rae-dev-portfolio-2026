import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// The module builds its config once at import time from the __APP_ENV__
// build constant, so each test sets the constant and imports a fresh copy.
const loadEnvironment = async (appEnv: string) => {
  vi.resetModules()
  vi.stubGlobal('__APP_ENV__', appEnv)
  return import('./environment')
}

describe('environment config', () => {
  let logSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each([
    ['local', 'http://localhost:8080'],
    ['development', 'https://api-dev.rae-dev.com'],
    ['production', 'https://api.rae-dev.com'],
  ])('%s points WordPress at %s', async (appEnv, wpApiBase) => {
    const env = await loadEnvironment(appEnv)

    expect(env.config.name).toBe(appEnv)
    expect(env.config.wpApiBase).toBe(wpApiBase)
    expect(env.getWordPressApiBase()).toBe(wpApiBase)
  })

  it.each(['local', 'development'])('%s has analytics switched off', async appEnv => {
    const env = await loadEnvironment(appEnv)

    expect(env.config.analytics.measurementId).toBe('')
    expect(env.getAnalyticsMeasurementId()).toBe('')
  })

  it('production has a Google Analytics 4 measurement ID', async () => {
    const env = await loadEnvironment('production')

    expect(env.config.analytics.measurementId).toMatch(/^G-[A-Z0-9]+$/)
    expect(env.getAnalyticsMeasurementId()).toBe(env.config.analytics.measurementId)
  })

  it.each([
    ['local', { isLocal: true, isDevelopment: false, isProduction: false }],
    ['development', { isLocal: false, isDevelopment: true, isProduction: false }],
    ['production', { isLocal: false, isDevelopment: false, isProduction: true }],
  ])('%s sets exactly one environment flag', async (appEnv, flags) => {
    const env = await loadEnvironment(appEnv)

    expect(env.config).toMatchObject(flags)
    expect(env.isLocal()).toBe(flags.isLocal)
    expect(env.isDevelopment()).toBe(flags.isDevelopment)
    expect(env.isProduction()).toBe(flags.isProduction)
  })

  it.each(['local', 'development', 'production'])(
    '%s has an https contact endpoint and reCAPTCHA defaults',
    async appEnv => {
      const env = await loadEnvironment(appEnv)

      expect(env.config.contactApiUrl).toMatch(/^https:\/\/.+\/contact$/)
      expect(env.isReCaptchaEnabled()).toBe(true)
      expect(env.getReCaptchaBadgePosition()).toBe('bottomright')
      expect(env.getReCaptchaConfig()).toEqual(env.config.recaptcha)
      expect(env.config.recaptcha.threshold).toBeGreaterThan(0)
      expect(env.config.recaptcha.threshold).toBeLessThan(1)
    }
  )

  it('keeps production off the dev contact endpoint', async () => {
    const dev = await loadEnvironment('development')
    const prod = await loadEnvironment('production')

    expect(prod.config.contactApiUrl).not.toBe(dev.config.contactApiUrl)
  })

  it('falls back to a known environment when __APP_ENV__ is unrecognized', async () => {
    const env = await loadEnvironment('staging')

    expect(env.config.name).toBe(import.meta.env.DEV ? 'local' : 'production')
  })

  it('devLog prefixes output with the environment name outside production', async () => {
    const env = await loadEnvironment('development')

    env.devLog('hello', 42)

    expect(logSpy).toHaveBeenCalledWith('[DEVELOPMENT]', 'hello', 42)
  })

  it('devLog is silent in production', async () => {
    const env = await loadEnvironment('production')

    env.devLog('secret debugging detail')

    expect(logSpy).not.toHaveBeenCalled()
  })

  it('validateEnvironment returns the config for a valid environment', async () => {
    const env = await loadEnvironment('production')
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(env.validateEnvironment()).toBe(env.config)
    expect(warnSpy).not.toHaveBeenCalled()
  })
})

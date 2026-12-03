import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildEarlyApiScriptBody,
  buildEarlyApiScriptTag,
  buildEarlyApiUrl,
  EARLY_API_GLOBAL,
  takeEarlyApiResponse,
} from './earlyApi'

const PHOTOS_URL = 'https://api.rae-dev.com/?rest_route=/wp/v2/photo-collections'
const pending = () =>
  (window as unknown as Record<string, Record<string, Promise<Response>> | undefined>)[
    EARLY_API_GLOBAL
  ]

// Runs the inline script the way the browser would, at the given address.
const runScriptAt = (path: string, appEnv = 'production') => {
  window.history.pushState({}, '', path)
  new Function(buildEarlyApiScriptBody(appEnv))()
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]'))
  )
})

afterEach(() => {
  delete (window as unknown as Record<string, unknown>)[EARLY_API_GLOBAL]
  window.history.pushState({}, '', '/')
  vi.unstubAllGlobals()
})

describe('the inline early-request script', () => {
  it('requests the collections on /photos, with the same headers as the service', () => {
    runScriptAt('/photos')

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(PHOTOS_URL, { headers: { Accept: 'application/json' } })
    expect(pending()?.[PHOTOS_URL]).toBeInstanceOf(Promise)
  })

  it('treats a trailing slash as the same page', () => {
    runScriptAt('/photos/')

    expect(fetch).toHaveBeenCalledWith(PHOTOS_URL, expect.anything())
  })

  it.each(['/', '/resume', '/photos/studio-years', '/contact'])('requests nothing on %s', path => {
    runScriptAt(path)

    expect(fetch).not.toHaveBeenCalled()
    expect(pending()).toBeUndefined()
  })

  it.each([
    ['local', 'http://localhost:8080'],
    ['development', 'https://api-dev.rae-dev.com'],
    ['production', 'https://api.rae-dev.com'],
  ])('asks the %s build’s own WordPress host', (appEnv, origin) => {
    runScriptAt('/photos', appEnv)

    expect(fetch).toHaveBeenCalledWith(
      `${origin}/?rest_route=/wp/v2/photo-collections`,
      expect.anything()
    )
  })

  it('does not leave an unhandled rejection when the request fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'))
    const onUnhandled = vi.fn()
    const nodeProcess = (
      globalThis as unknown as {
        process: { on: (e: string, f: () => void) => void; off: (e: string, f: () => void) => void }
      }
    ).process
    nodeProcess.on('unhandledRejection', onUnhandled)

    runScriptAt('/photos')
    await new Promise(resolve => setTimeout(resolve, 10))

    nodeProcess.off('unhandledRejection', onUnhandled)
    expect(onUnhandled).not.toHaveBeenCalled()
  })

  it('is wrapped in a script tag for index.html', () => {
    const tag = buildEarlyApiScriptTag('production')

    expect(tag.startsWith('<script>')).toBe(true)
    expect(tag.endsWith('</script>')).toBe(true)
    expect(tag).toContain(PHOTOS_URL)
  })
})

describe('buildEarlyApiUrl', () => {
  it('builds the ?rest_route= address the service uses', () => {
    expect(buildEarlyApiUrl('https://api.rae-dev.com', '/photo-collections')).toBe(PHOTOS_URL)
  })
})

describe('takeEarlyApiResponse', () => {
  it('returns nothing when index.html started no request', () => {
    expect(takeEarlyApiResponse(PHOTOS_URL)).toBeUndefined()
  })

  it('hands over the in-flight request once, then nothing', () => {
    runScriptAt('/photos')

    expect(takeEarlyApiResponse(PHOTOS_URL)).toBeInstanceOf(Promise)
    expect(takeEarlyApiResponse(PHOTOS_URL)).toBeUndefined()
  })

  it('returns nothing for a different address', () => {
    runScriptAt('/photos')

    expect(takeEarlyApiResponse(`${PHOTOS_URL}&slug=travel`)).toBeUndefined()
  })
})

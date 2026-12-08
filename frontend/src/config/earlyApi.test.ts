import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildEarlyApiScriptBody,
  buildEarlyApiScriptTag,
  buildEarlyApiUrl,
  buildEarlyCollectionUrl,
  EARLY_API_GLOBAL,
  FEATURED_COVER_SIZES,
  PHOTOS_PER_PAGE,
  takeEarlyApiResponse,
} from './earlyApi'
import { buildSrcSet } from '../utils/photoUtils'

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
  document.head.querySelectorAll('link').forEach(link => link.remove())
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

  it.each(['/', '/resume', '/photos/studio-years/extra', '/contact', '/media/169'])(
    'requests nothing on %s',
    path => {
      runScriptAt(path)

      expect(fetch).not.toHaveBeenCalled()
      expect(pending()).toBeUndefined()
    }
  )

  describe('on a collection page', () => {
    it('requests the collection with its first page of photos', () => {
      runScriptAt('/photos/studio-years')

      const url = buildEarlyCollectionUrl('https://api.rae-dev.com', 'studio-years')
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(fetch).toHaveBeenCalledWith(url, { headers: { Accept: 'application/json' } })
      expect(new URL(url).searchParams.get('include_photos')).toBe(String(PHOTOS_PER_PAGE))
      expect(takeEarlyApiResponse(url)).toBeInstanceOf(Promise)
    })

    it.each([
      ['/photos/studio-years/', 'studio-years'],
      ['/photos/%C3%A9t%C3%A9%202024', 'été 2024'],
    ])('builds the address the service will ask for on %s', (path, slug) => {
      runScriptAt(path)

      expect(fetch).toHaveBeenCalledWith(
        buildEarlyCollectionUrl('https://api.rae-dev.com', slug),
        expect.anything()
      )
    })

    it('opens the media connection but preloads no image', async () => {
      vi.mocked(fetch).mockImplementation(
        async () => new Response(JSON.stringify([{ id: 1, cover: { url: 'https://x/c.webp' } }]))
      )

      runScriptAt('/photos/studio-years')
      await new Promise(resolve => setTimeout(resolve, 10))

      expect(document.head.querySelector('link[rel="preconnect"]')).toHaveAttribute(
        'href',
        'https://media.rae-dev.com'
      )
      expect(document.head.querySelector('link[rel="preload"]')).toBeNull()
    })

    it('requests nothing for an address that cannot be decoded', () => {
      runScriptAt('/photos/%E0%A4%A')

      expect(fetch).not.toHaveBeenCalled()
    })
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

  describe('getting the cover image started', () => {
    const cover = {
      url: 'https://media.rae-dev.com/cover.webp',
      width: 723,
      height: 960,
      sizes: [
        { url: 'https://media.rae-dev.com/cover-400.webp', width: 400, height: 531 },
        { url: 'https://media.rae-dev.com/cover.webp', width: 723, height: 960 },
      ],
    }
    const respondWith = (body: unknown, init?: ResponseInit) =>
      vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify(body), init))
    const link = (rel: string) => document.head.querySelector(`link[rel="${rel}"]`)
    const settle = () => new Promise(resolve => setTimeout(resolve, 10))

    it.each([
      ['local', 'https://media-dev.rae-dev.com'],
      ['development', 'https://media-dev.rae-dev.com'],
      ['production', 'https://media.rae-dev.com'],
    ])('opens the %s media connection straight away', (appEnv, origin) => {
      runScriptAt('/photos', appEnv)

      expect(link('preconnect')).toHaveAttribute('href', origin)
    })

    it('preloads the first collection’s cover exactly as the page will request it', async () => {
      respondWith([
        { id: 1, cover },
        { id: 2, cover: { ...cover, url: 'https://x/other.webp' } },
      ])

      runScriptAt('/photos')
      await settle()

      const preload = link('preload')
      expect(preload).toHaveAttribute('as', 'image')
      expect(preload).toHaveAttribute('href', cover.url)
      expect(preload).toHaveAttribute('fetchpriority', 'high')
      expect(preload).toHaveAttribute('imagesrcset', buildSrcSet(cover.sizes))
      expect(preload).toHaveAttribute('imagesizes', FEATURED_COVER_SIZES)
    })

    it('leaves the response readable for the app', async () => {
      respondWith([{ id: 1, cover }])

      runScriptAt('/photos')
      await settle()
      const response = await takeEarlyApiResponse(PHOTOS_URL)

      expect(await response?.json()).toEqual([{ id: 1, cover }])
    })

    it.each([
      ['there are no collections', []],
      ['the first collection has no cover', [{ id: 1, cover: null }]],
    ])('preloads nothing when %s', async (_case, body) => {
      respondWith(body)

      runScriptAt('/photos')
      await settle()

      expect(link('preload')).toBeNull()
    })

    it('preloads nothing from an error response', async () => {
      respondWith({ code: 'boom' }, { status: 500 })

      runScriptAt('/photos')
      await settle()

      expect(link('preload')).toBeNull()
    })

    it('adds no hints on other pages', () => {
      runScriptAt('/resume')

      expect(document.head.querySelector('link')).toBeNull()
    })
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

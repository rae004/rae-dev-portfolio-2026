import { describe, it, expect, beforeEach, vi } from 'vitest'

// Pin the API base so URL assertions don't depend on the build environment.
vi.mock('../config/environment', () => ({
  getWordPressApiBase: () => 'http://wp.test',
  validateEnvironment: () => ({ name: 'local' }),
  devLog: vi.fn(),
}))

import { wordpressApi, WordPressAPIError } from './wordpress'
import { buildEarlyCollectionUrl } from '../config/earlyApi'

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), { status: 200, ...init })

const calledUrl = (): URL => {
  const [url] = vi.mocked(globalThis.fetch).mock.calls[0]
  return new URL(url as string)
}

const catchError = async (promise: Promise<unknown>): Promise<WordPressAPIError> => {
  try {
    await promise
  } catch (error) {
    return error as WordPressAPIError
  }
  throw new Error('Expected the request to reject')
}

describe('wordpressApi request building', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.mocked(globalThis.fetch).mockImplementation(async () => jsonResponse([]))
  })

  it('uses the ?rest_route= query format (no pretty permalinks)', async () => {
    await wordpressApi.getResumeItems()

    const url = calledUrl()
    expect(url.origin).toBe('http://wp.test')
    expect(url.pathname).toBe('/')
    expect(url.searchParams.get('rest_route')).toBe('/wp/v2/resume')
  })

  it('asks for JSON', async () => {
    await wordpressApi.getResumeItems()

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/json' }),
      })
    )
  })

  it('sends only headers that avoid a CORS preflight', async () => {
    await wordpressApi.getResumeItems()

    const init = vi.mocked(globalThis.fetch).mock.calls[0][1]
    expect(init?.method).toBeUndefined()
    expect(Object.keys(init?.headers ?? {})).toEqual(['Accept'])
  })

  it('appends scalar query params and keeps rest_route intact', async () => {
    await wordpressApi.getSkills({ per_page: 100, status: 'publish', order: 'desc' })

    const url = calledUrl()
    expect(url.searchParams.get('rest_route')).toBe('/wp/v2/skills')
    expect(url.searchParams.get('per_page')).toBe('100')
    expect(url.searchParams.get('status')).toBe('publish')
    expect(url.searchParams.get('order')).toBe('desc')
  })

  it('serializes array params as repeated key[] entries', async () => {
    await wordpressApi.getBlogPosts({ include: [3, 7, 11] })

    expect(calledUrl().searchParams.getAll('include[]')).toEqual(['3', '7', '11'])
  })

  it('omits undefined params', async () => {
    await wordpressApi.getResumeItems({ search: undefined, page: 2 })

    const url = calledUrl()
    expect(url.searchParams.has('search')).toBe(false)
    expect(url.searchParams.get('page')).toBe('2')
  })

  it.each([
    ['getResumeItems', () => wordpressApi.getResumeItems(), '/wp/v2/resume'],
    ['getResumeItem', () => wordpressApi.getResumeItem(12), '/wp/v2/resume/12'],
    [
      'getResumeItem by slug',
      () => wordpressApi.getResumeItem('acme-engineer-iii'),
      '/wp/v2/resume/acme-engineer-iii',
    ],
    ['getSoftwareProjects', () => wordpressApi.getSoftwareProjects(), '/wp/v2/software-projects'],
    [
      'getSoftwareProject by slug',
      () => wordpressApi.getSoftwareProject('globe-ui'),
      '/wp/v2/software-projects/globe-ui',
    ],
    [
      'getMediaProject by slug',
      () => wordpressApi.getMediaProject('bummer-summer-flashlights'),
      '/wp/v2/media-projects/bummer-summer-flashlights',
    ],
    ['getSoftwareProject', () => wordpressApi.getSoftwareProject(4), '/wp/v2/software-projects/4'],
    ['getMediaProjects', () => wordpressApi.getMediaProjects(), '/wp/v2/media-projects'],
    ['getMediaProject', () => wordpressApi.getMediaProject(9), '/wp/v2/media-projects/9'],
    ['getSkills', () => wordpressApi.getSkills(), '/wp/v2/skills'],
    ['getSkill', () => wordpressApi.getSkill(5), '/wp/v2/skills/5'],
    ['getBlogPosts', () => wordpressApi.getBlogPosts(), '/wp/v2/posts'],
    ['getBlogPost', () => wordpressApi.getBlogPost(8), '/wp/v2/posts/8'],
    ['getSocialLinks', () => wordpressApi.getSocialLinks(), '/wp/v2/social-links'],
    ['healthCheck', () => wordpressApi.healthCheck(), '/wp/v2/'],
    ['getPhotoCollections', () => wordpressApi.getPhotoCollections(), '/wp/v2/photo-collections'],
    [
      'getCollectionPhotos',
      () => wordpressApi.getCollectionPhotos(323),
      '/wp/v2/photo-collections/323/photos',
    ],
  ])('%s requests %s', async (_name, call, route) => {
    await call()

    expect(calledUrl().searchParams.get('rest_route')).toBe(route)
  })

  it('passes the media project_type filter through', async () => {
    await wordpressApi.getMediaProjects({ project_type: 'Music' })

    expect(calledUrl().searchParams.get('project_type')).toBe('Music')
  })

  it('returns the parsed JSON body', async () => {
    const items = [{ id: 1 }, { id: 2 }]
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse(items))

    await expect(wordpressApi.getResumeItems()).resolves.toEqual(items)
  })
})

describe('wordpressApi.getSocialLinks params', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.mocked(globalThis.fetch).mockImplementation(async () => jsonResponse({ social_links: [] }))
  })

  it('converts enabled_only=true to "1" and limit to a string', async () => {
    await wordpressApi.getSocialLinks({ enabled_only: true, limit: 6 })

    const url = calledUrl()
    expect(url.searchParams.get('enabled_only')).toBe('1')
    expect(url.searchParams.get('limit')).toBe('6')
  })

  it('converts enabled_only=false to "0" instead of dropping it', async () => {
    await wordpressApi.getSocialLinks({ enabled_only: false })

    expect(calledUrl().searchParams.get('enabled_only')).toBe('0')
  })

  it('sends neither param when none are given', async () => {
    await wordpressApi.getSocialLinks()

    const url = calledUrl()
    expect(url.searchParams.has('enabled_only')).toBe(false)
    expect(url.searchParams.has('limit')).toBe(false)
  })
})

describe('wordpressApi photo collections', () => {
  const collection = (slug: string, id = 1) => ({
    id,
    slug,
    title: { rendered: slug },
    order: 1,
    photo_count: 3,
    cover: null,
    modified: '2026-11-29 00:00:00',
  })

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('looks a collection up by slug with the slug filter', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse([collection('travel', 7)]))

    const result = await wordpressApi.getPhotoCollectionBySlug('travel')

    const url = calledUrl()
    expect(url.searchParams.get('rest_route')).toBe('/wp/v2/photo-collections')
    expect(url.searchParams.get('slug')).toBe('travel')
    expect(result).toMatchObject({ id: 7, slug: 'travel' })
  })

  it('asks for the first page of photos in the same request', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse([collection('travel', 7)]))

    await wordpressApi.getPhotoCollectionBySlug('travel')

    expect(calledUrl().searchParams.get('include_photos')).toBe('40')
  })

  // index.html starts this request before the app loads; the app only picks
  // the response up if both build the address identically.
  it.each(['travel', 'studio-years', 'été 2024'])(
    'requests exactly the address index.html requests early for "%s"',
    async slug => {
      vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse([]))

      await wordpressApi.getPhotoCollectionBySlug(slug)

      expect(vi.mocked(globalThis.fetch).mock.calls[0][0]).toBe(
        buildEarlyCollectionUrl('http://wp.test', slug)
      )
    }
  )

  it('resolves null when no collection has that slug', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse([]))

    await expect(wordpressApi.getPhotoCollectionBySlug('nope')).resolves.toBeNull()
  })

  it('never returns a collection whose slug does not match', async () => {
    // A server that ignored the filter and returned everything.
    vi.mocked(globalThis.fetch).mockImplementation(async () =>
      jsonResponse([collection('family', 1), collection('travel', 2)])
    )

    await expect(wordpressApi.getPhotoCollectionBySlug('studio')).resolves.toBeNull()
    await expect(wordpressApi.getPhotoCollectionBySlug('travel')).resolves.toMatchObject({ id: 2 })
  })

  it('requests a page of photos and returns the page with its totals', async () => {
    const page = {
      collection_id: 323,
      page: 2,
      per_page: 40,
      total: 60,
      total_pages: 2,
      photos: [{ id: 9, url: 'https://cdn.test/9.jpg', width: 3, height: 2, alt: '', sizes: [] }],
    }
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse(page))

    const result = await wordpressApi.getCollectionPhotos(323, { page: 2, per_page: 40 })

    const url = calledUrl()
    expect(url.searchParams.get('rest_route')).toBe('/wp/v2/photo-collections/323/photos')
    expect(url.searchParams.get('page')).toBe('2')
    expect(url.searchParams.get('per_page')).toBe('40')
    expect(result).toEqual(page)
  })

  it('surfaces a 404 for an unknown collection', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      jsonResponse(
        { code: 'not_found', message: 'Photo collection not found', data: { status: 404 } },
        { status: 404 }
      )
    )

    const error = await catchError(wordpressApi.getCollectionPhotos(999999))

    expect(error.status).toBe(404)
    expect(error.code).toBe('not_found')
  })
})

describe('wordpressApi error handling', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('surfaces the WordPress error code, message and status from a JSON error body', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      jsonResponse(
        { code: 'rest_post_invalid_id', message: 'Invalid post ID.', data: { status: 404 } },
        { status: 404 }
      )
    )

    const error = await catchError(wordpressApi.getResumeItem(999))

    expect(error).toBeInstanceOf(WordPressAPIError)
    expect(error.name).toBe('WordPressAPIError')
    expect(error.message).toBe('Invalid post ID.')
    expect(error.code).toBe('rest_post_invalid_id')
    expect(error.status).toBe(404)
    expect(error.data).toMatchObject({ code: 'rest_post_invalid_id' })
  })

  it('falls back to the HTTP status when the JSON error body is sparse', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(jsonResponse({}, { status: 500 }))

    const error = await catchError(wordpressApi.getSkills())

    expect(error.message).toBe('HTTP 500')
    expect(error.code).toBe('api_error')
    expect(error.status).toBe(500)
  })

  it('reports http_error when the error body is not JSON (e.g. an HTML 502 page)', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response('<html>Bad Gateway</html>', { status: 502, statusText: 'Bad Gateway' })
    )

    const error = await catchError(wordpressApi.getSkills())

    expect(error).toBeInstanceOf(WordPressAPIError)
    expect(error.code).toBe('http_error')
    expect(error.status).toBe(502)
    expect(error.message).toBe('HTTP 502: Bad Gateway')
  })

  it('reports network_error with status 0 when fetch rejects', async () => {
    vi.mocked(globalThis.fetch).mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await catchError(wordpressApi.getMediaProjects())

    expect(error).toBeInstanceOf(WordPressAPIError)
    expect(error.code).toBe('network_error')
    expect(error.status).toBe(0)
    expect(error.message).toBe('Failed to fetch')
  })

  it('uses a generic message when the rejection is not an Error', async () => {
    vi.mocked(globalThis.fetch).mockRejectedValue('boom')

    const error = await catchError(wordpressApi.getMediaProjects())

    expect(error.code).toBe('network_error')
    expect(error.message).toBe('Unknown error occurred')
  })
})

// index.html starts the Photos page's first request itself (config/earlyApi.ts).
describe('wordpressApi picking up a request index.html already started', () => {
  const url = 'http://wp.test/?rest_route=/wp/v2/photo-collections'
  const early = (response: Promise<Response>) => {
    ;(window as unknown as Record<string, unknown>).__raeEarlyApi = { [url]: response }
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.mocked(globalThis.fetch).mockImplementation(async () => jsonResponse([{ id: 2 }]))
    delete (window as unknown as Record<string, unknown>).__raeEarlyApi
  })

  it('uses that response and makes no request of its own', async () => {
    early(Promise.resolve(jsonResponse([{ id: 1 }])))

    const result = await wordpressApi.getPhotoCollections()

    expect(result).toEqual([{ id: 1 }])
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('uses it once: the next call goes to the network', async () => {
    early(Promise.resolve(jsonResponse([{ id: 1 }])))

    await wordpressApi.getPhotoCollections()
    const second = await wordpressApi.getPhotoCollections()

    expect(second).toEqual([{ id: 2 }])
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('asks again itself when the early request failed', async () => {
    const failed = Promise.reject(new Error('offline'))
    failed.catch(() => {})
    early(failed)

    const result = await wordpressApi.getPhotoCollections()

    expect(result).toEqual([{ id: 2 }])
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('reports an early error response like any other', async () => {
    early(Promise.resolve(jsonResponse({ code: 'boom', message: 'Broken' }, { status: 500 })))

    const error = await catchError(wordpressApi.getPhotoCollections())

    expect(error.status).toBe(500)
  })

  it('leaves other requests alone', async () => {
    early(Promise.resolve(jsonResponse([{ id: 1 }])))

    await wordpressApi.getPhotoCollectionBySlug('travel')

    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('wordpressApi.getSkills paging', () => {
  const skillsPage = (count: number, firstId: number) =>
    Array.from({ length: count }, (_, index) => ({ id: firstId + index }))

  const requestedPages = () =>
    vi
      .mocked(globalThis.fetch)
      .mock.calls.map(([url]) => new URL(url as string).searchParams.get('page'))

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('fetches further pages until a short one and returns every skill', async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse(skillsPage(100, 1)))
      .mockResolvedValueOnce(jsonResponse(skillsPage(19, 101)))

    const skills = await wordpressApi.getSkills({ status: 'publish', per_page: 100 })

    expect(skills).toHaveLength(119)
    expect(skills[118].id).toBe(119)
    expect(requestedPages()).toEqual([null, '2'])
  })

  it('makes one request when the first page is not full', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonResponse(skillsPage(42, 1)))

    const skills = await wordpressApi.getSkills({ per_page: 100 })

    expect(skills).toHaveLength(42)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('asks once more when the last page is exactly full', async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse(skillsPage(100, 1)))
      .mockResolvedValueOnce(jsonResponse([]))

    const skills = await wordpressApi.getSkills()

    expect(skills).toHaveLength(100)
    expect(requestedPages()).toEqual([null, '2'])
  })

  it('returns only the page asked for when a page is named', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(jsonResponse(skillsPage(100, 1)))

    const skills = await wordpressApi.getSkills({ per_page: 100, page: 1 })

    expect(skills).toHaveLength(100)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })
})

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { MediaProject } from '../types/wordpress'

vi.mock('../services/wordpress', () => {
  class WordPressAPIError extends Error {
    code: string
    status: number
    constructor(message: string, code: string, status: number) {
      super(message)
      this.name = 'WordPressAPIError'
      this.code = code
      this.status = status
    }
  }
  return {
    WordPressAPIError,
    wordpressApi: {
      getResumeItems: vi.fn(),
      getResumeItem: vi.fn(),
      getSoftwareProjects: vi.fn(),
      getSoftwareProject: vi.fn(),
      getMediaProjects: vi.fn(),
      getMediaProject: vi.fn(),
      getSkills: vi.fn(),
      getSkill: vi.fn(),
      getBlogPosts: vi.fn(),
      getBlogPost: vi.fn(),
      getSocialLinks: vi.fn(),
      getPhotoCollections: vi.fn(),
      getPhotoCollectionBySlug: vi.fn(),
      getCollectionPhotos: vi.fn(),
      healthCheck: vi.fn(),
    },
  }
})

import { wordpressApi, WordPressAPIError } from '../services/wordpress'
import {
  queryKeys,
  useResumeItems,
  useResumeItemPages,
  useResumeItem,
  RESUME_PER_PAGE,
  useSoftwareProjects,
  useSoftwareProject,
  useMediaProjects,
  useMediaProject,
  useSkills,
  useSkill,
  useBlogPosts,
  useBlogPost,
  useSocialLinks,
  useWordPressHealth,
  useMediaProjectsWithSeparation,
  useMediaProjectFilters,
  usePhotoCollections,
  usePhotoCollection,
  useCollectionPhotos,
  PHOTOS_PER_PAGE,
} from './useWordPress'

const api = vi.mocked(wordpressApi)

const wrapper = ({ children }: { children: ReactNode }) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

const makeMedia = (overrides: Partial<MediaProject>): MediaProject =>
  ({
    id: 1,
    title: { rendered: 'Untitled' },
    project_type: null,
    related_skills: [],
    ...overrides,
  }) as unknown as MediaProject

const mediaProjects: MediaProject[] = [
  makeMedia({
    id: 1,
    project_type: 'Music',
    music_artist_name: 'Zed',
    music_genre: 'Rock',
    music_record_label: 'Indie Co',
  }),
  makeMedia({
    id: 2,
    project_type: 'Music',
    music_artist_name: 'Abba',
    music_genre: 'Rock',
    music_record_label: null,
  }),
  makeMedia({
    id: 3,
    project_type: 'Audio_Post_Production',
    audio_director: 'Kubrick',
    audio_studios: ['Skywalker', 'Abbey Road'],
    audio_genre: 'Documentary',
  }),
  makeMedia({ id: 4, project_type: null }),
]

beforeEach(() => {
  vi.clearAllMocks()
})

describe('queryKeys', () => {
  it('nests list and detail keys under the resource so one invalidation covers both', () => {
    expect(queryKeys.resume.list({ per_page: 5 }).slice(0, 1)).toEqual(queryKeys.resume.all)
    expect(queryKeys.resume.detail(3).slice(0, 1)).toEqual(queryKeys.resume.all)
    expect(queryKeys.resume.list({ per_page: 5 })).toEqual(['resume', 'list', { per_page: 5 }])
    expect(queryKeys.resume.detail(3)).toEqual(['resume', 'detail', 3])
  })

  it('gives every resource its own namespace', () => {
    const roots = [
      queryKeys.resume.all[0],
      queryKeys.softwareProjects.all[0],
      queryKeys.mediaProjects.all[0],
      queryKeys.skills.all[0],
      queryKeys.socialLinks.all[0],
      queryKeys.blog.all[0],
      queryKeys.photos.all[0],
      queryKeys.health[0],
    ]

    expect(new Set(roots).size).toBe(roots.length)
  })

  it('produces different keys for different params so results are cached separately', () => {
    expect(queryKeys.skills.list({ per_page: 10 })).not.toEqual(
      queryKeys.skills.list({ per_page: 100 })
    )
    expect(queryKeys.socialLinks.list({ limit: 6 })).toEqual(['social-links', { limit: 6 }])
    expect(queryKeys.softwareProjects.detail(2)).toEqual(['software-projects', 'detail', 2])
    expect(queryKeys.mediaProjects.detail(2)).toEqual(['media-projects', 'detail', 2])
    expect(queryKeys.mediaProjects.list({ project_type: 'Music' })).toEqual([
      'media-projects',
      'list',
      { project_type: 'Music' },
    ])
    expect(queryKeys.skills.detail(2)).toEqual(['skills', 'detail', 2])
    expect(queryKeys.blog.list()).toEqual(['blog', 'list', undefined])
    expect(queryKeys.blog.detail(2)).toEqual(['blog', 'detail', 2])
  })
})

describe('list hooks', () => {
  const params = { per_page: 10, order: 'desc' as const }

  it.each([
    ['useResumeItems', useResumeItems, 'getResumeItems'],
    ['useSoftwareProjects', useSoftwareProjects, 'getSoftwareProjects'],
    ['useMediaProjects', useMediaProjects, 'getMediaProjects'],
    ['useSkills', useSkills, 'getSkills'],
    ['useBlogPosts', useBlogPosts, 'getBlogPosts'],
  ] as const)('%s fetches with its params and returns the data', async (_name, useHook, method) => {
    const rows = [{ id: 1 }, { id: 2 }]
    api[method].mockResolvedValue(rows as never)

    const { result } = renderHook(() => useHook(params), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(rows)
    expect(api[method]).toHaveBeenCalledWith(params)
  })

  it('exposes the WordPressAPIError when a request fails', async () => {
    api.getResumeItems.mockRejectedValue(new WordPressAPIError('Server down', 'http_error', 502))

    const { result } = renderHook(() => useResumeItems(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBeInstanceOf(WordPressAPIError)
    expect(result.current.error?.status).toBe(502)
  })

  it('respects caller options such as enabled: false', () => {
    const { result } = renderHook(() => useSkills(undefined, { enabled: false }), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(api.getSkills).not.toHaveBeenCalled()
  })
})

describe('detail hooks', () => {
  const detailHooks = [
    ['useResumeItem', useResumeItem, 'getResumeItem'],
    ['useSoftwareProject', useSoftwareProject, 'getSoftwareProject'],
    ['useMediaProject', useMediaProject, 'getMediaProject'],
    ['useSkill', useSkill, 'getSkill'],
    ['useBlogPost', useBlogPost, 'getBlogPost'],
  ] as const

  it.each(detailHooks)('%s fetches the item by id', async (_name, useHook, method) => {
    api[method].mockResolvedValue({ id: 42 } as never)

    const { result } = renderHook(() => useHook(42), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ id: 42 })
    expect(api[method]).toHaveBeenCalledWith(42)
  })

  // Number('abc') from a bad route param is NaN; Number('') is 0. Neither is a
  // real post, so no request should go out.
  it.each(detailHooks)(
    '%s does not fetch for a missing or invalid id',
    (_name, useHook, method) => {
      const zero = renderHook(() => useHook(0), { wrapper })
      const nan = renderHook(() => useHook(Number('not-a-number')), { wrapper })

      expect(zero.result.current.fetchStatus).toBe('idle')
      expect(nan.result.current.fetchStatus).toBe('idle')
      expect(api[method]).not.toHaveBeenCalled()
    }
  )
})

// A detail page opened from a list should show the item at once.
describe('detail hooks started from a cached list', () => {
  const cases = [
    ['useResumeItem', useResumeItem, 'getResumeItem', queryKeys.resume],
    ['useSoftwareProject', useSoftwareProject, 'getSoftwareProject', queryKeys.softwareProjects],
    ['useMediaProject', useMediaProject, 'getMediaProject', queryKeys.mediaProjects],
  ] as const

  const withClient = () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
    })
    const clientWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    return { queryClient, clientWrapper }
  }

  it.each(cases)(
    '%s returns the item from a fresh list without loading or fetching',
    (_name, useHook, method, keys) => {
      const { queryClient, clientWrapper } = withClient()
      queryClient.setQueryData(keys.list({ per_page: 20 }), [
        { id: 7, title: { rendered: 'Seven' } },
        { id: 42, title: { rendered: 'From the list' } },
      ])

      const { result } = renderHook(() => useHook(42), { wrapper: clientWrapper })

      expect(result.current.isLoading).toBe(false)
      expect(result.current.data).toEqual({ id: 42, title: { rendered: 'From the list' } })
      expect(result.current.fetchStatus).toBe('idle')
      expect(api[method]).not.toHaveBeenCalled()
    }
  )

  it.each(cases)(
    '%s shows the item from an old list at once and refreshes it',
    async (_name, useHook, method, keys) => {
      const { queryClient, clientWrapper } = withClient()
      queryClient.setQueryData(keys.list(undefined), [{ id: 42, title: { rendered: 'Old' } }], {
        updatedAt: Date.now() - 10 * 60 * 1000,
      })
      api[method].mockResolvedValue({ id: 42, title: { rendered: 'New' } } as never)

      const { result } = renderHook(() => useHook(42), { wrapper: clientWrapper })

      expect(result.current.isLoading).toBe(false)
      expect(result.current.data).toEqual({ id: 42, title: { rendered: 'Old' } })
      await waitFor(() =>
        expect(result.current.data).toEqual({ id: 42, title: { rendered: 'New' } })
      )
      expect(api[method]).toHaveBeenCalledWith(42)
    }
  )

  it.each(cases)(
    '%s takes the item from the most recent list that has it',
    (_name, useHook, _method, keys) => {
      const { queryClient, clientWrapper } = withClient()
      queryClient.setQueryData(
        keys.list({ per_page: 2 }),
        [{ id: 42, title: { rendered: 'Older' } }],
        {
          updatedAt: Date.now() - 60 * 1000,
        }
      )
      queryClient.setQueryData(keys.list({ per_page: 100 }), [
        { id: 42, title: { rendered: 'Newer' } },
      ])

      const { result } = renderHook(() => useHook(42), { wrapper: clientWrapper })

      expect(result.current.data).toEqual({ id: 42, title: { rendered: 'Newer' } })
    }
  )

  it.each(cases)(
    '%s fetches as before when no cached list has the item',
    async (_name, useHook, method, keys) => {
      const { queryClient, clientWrapper } = withClient()
      queryClient.setQueryData(keys.list({ per_page: 20 }), [{ id: 7 }])
      // Another item's detail entry is not a list and must be ignored.
      queryClient.setQueryData(keys.detail(7), { id: 7 })
      api[method].mockResolvedValue({ id: 42 } as never)

      const { result } = renderHook(() => useHook(42), { wrapper: clientWrapper })

      expect(result.current.isLoading).toBe(true)
      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(api[method]).toHaveBeenCalledWith(42)
    }
  )

  it('useResumeItem returns an entry from the pages of the Resume page without fetching', () => {
    const { queryClient, clientWrapper } = withClient()
    queryClient.setQueryData(queryKeys.resume.pages(RESUME_PER_PAGE), {
      pages: [[{ id: 7 }], [{ id: 42, title: { rendered: 'From page two' } }]],
      pageParams: [1, 2],
    })

    const { result } = renderHook(() => useResumeItem(42), { wrapper: clientWrapper })

    expect(result.current.isLoading).toBe(false)
    expect(result.current.data).toEqual({ id: 42, title: { rendered: 'From page two' } })
    expect(api.getResumeItem).not.toHaveBeenCalled()
  })
})

describe('useResumeItemPages', () => {
  const entries = (firstId: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: firstId + index }))

  it('keeps its pages under the resume lists key', () => {
    expect(queryKeys.resume.pages(10)).toEqual(['resume', 'list', 'pages', 10])
  })

  it('asks for the first ten entries in job-date order', async () => {
    api.getResumeItems.mockResolvedValue(entries(1, 3) as never)

    const { result } = renderHook(() => useResumeItemPages(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(RESUME_PER_PAGE).toBe(10)
    expect(api.getResumeItems).toHaveBeenCalledWith({
      status: 'publish',
      orderby: 'job_date',
      page: 1,
      per_page: 10,
    })
  })

  it('has no next page when the page came back short', async () => {
    api.getResumeItems.mockResolvedValue(entries(1, 3) as never)

    const { result } = renderHook(() => useResumeItemPages(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(result.current.hasNextPage).toBe(false)
  })

  it('fetches the next page after a full one and stops at a short one', async () => {
    api.getResumeItems
      .mockResolvedValueOnce(entries(1, 2) as never)
      .mockResolvedValueOnce(entries(3, 1) as never)

    const { result } = renderHook(() => useResumeItemPages(2), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    // Read `data` and `hasNextPage` up front, as the page does while
    // rendering: TanStack Query only re-renders for fields that have been read.
    expect(result.current.data?.pages).toHaveLength(1)
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })

    expect(api.getResumeItems).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, per_page: 2 })
    )
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
    expect(result.current.data?.pages.flat().map(entry => entry.id)).toEqual([1, 2, 3])
    expect(result.current.hasNextPage).toBe(false)
  })

  it('ends on an empty page when the count is an exact multiple of the page size', async () => {
    api.getResumeItems
      .mockResolvedValueOnce(entries(1, 2) as never)
      .mockResolvedValueOnce([] as never)

    const { result } = renderHook(() => useResumeItemPages(2), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.pages).toHaveLength(1)
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
    expect(result.current.data?.pages.flat()).toHaveLength(2)
    expect(result.current.hasNextPage).toBe(false)
  })
})

describe('useSocialLinks', () => {
  it('fetches social links with its params', async () => {
    const response = { social_links: [], total: 0, max_allowed: 9, enabled_only: true }
    api.getSocialLinks.mockResolvedValue(response as never)

    const { result } = renderHook(() => useSocialLinks({ enabled_only: true, limit: 6 }), {
      wrapper,
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(response)
    expect(api.getSocialLinks).toHaveBeenCalledWith({ enabled_only: true, limit: 6 })
  })
})

describe('useWordPressHealth', () => {
  it('returns the API index', async () => {
    api.healthCheck.mockResolvedValue({ namespace: 'wp/v2', routes: {} })

    const { result } = renderHook(() => useWordPressHealth(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ namespace: 'wp/v2', routes: {} })
  })
})

describe('useMediaProjectsWithSeparation', () => {
  it('is loading with no data before the request resolves', () => {
    api.getMediaProjects.mockReturnValue(new Promise(() => {}))

    const { result } = renderHook(() => useMediaProjectsWithSeparation(), { wrapper })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toBeUndefined()
    expect(result.current.error).toBeNull()
  })

  it('splits projects into music, audio post and uncategorized with counts', async () => {
    api.getMediaProjects.mockResolvedValue(mediaProjects)

    const { result } = renderHook(() => useMediaProjectsWithSeparation({ per_page: 100 }), {
      wrapper,
    })

    await waitFor(() => expect(result.current.data).toBeDefined())
    const data = result.current.data!
    expect(data.all).toHaveLength(4)
    expect(data.musicProjects.map(p => p.id)).toEqual([1, 2])
    expect(data.audioPostProjects.map(p => p.id)).toEqual([3])
    expect(data.uncategorizedProjects.map(p => p.id)).toEqual([4])
    expect(data.counts).toEqual({ total: 4, music: 2, audioPost: 1, uncategorized: 1 })
    expect(api.getMediaProjects).toHaveBeenCalledWith({ per_page: 100 })
  })

  it('passes the error through and leaves data undefined', async () => {
    api.getMediaProjects.mockRejectedValue(new WordPressAPIError('Boom', 'network_error', 0))

    const { result } = renderHook(() => useMediaProjectsWithSeparation(), { wrapper })

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.code).toBe('network_error')
    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
  })
})

describe('useMediaProjectFilters', () => {
  it('returns empty option lists until projects load', () => {
    api.getMediaProjects.mockReturnValue(new Promise(() => {}))

    const { result } = renderHook(() => useMediaProjectFilters(), { wrapper })

    expect(result.current).toEqual({
      musicFilters: { artists: [], genres: [], recordLabels: [] },
      audioPostFilters: { directors: [], studios: [], genres: [] },
    })
  })

  it('derives sorted, de-duplicated filter options from the loaded projects', async () => {
    api.getMediaProjects.mockResolvedValue(mediaProjects)

    const { result } = renderHook(() => useMediaProjectFilters(), { wrapper })

    await waitFor(() => expect(result.current.musicFilters.artists).toHaveLength(2))
    expect(result.current.musicFilters).toEqual({
      artists: ['Abba', 'Zed'],
      genres: ['Rock'],
      recordLabels: ['Indie Co'],
    })
    expect(result.current.audioPostFilters).toEqual({
      directors: ['Kubrick'],
      studios: ['Abbey Road', 'Skywalker'],
      genres: ['Documentary'],
    })
  })
})

describe('photos query keys', () => {
  it('keeps collections, a single collection and photo pages apart under one root', () => {
    expect(queryKeys.photos.collections()).toEqual(['photos', 'collections'])
    expect(queryKeys.photos.collection('travel')).toEqual(['photos', 'collection', 'travel'])
    expect(queryKeys.photos.pages(7, 40)).toEqual(['photos', 'pages', 7, 40])
    expect(queryKeys.photos.pages(7, 40)).not.toEqual(queryKeys.photos.pages(8, 40))
    expect(queryKeys.photos.pages(7, 40)).not.toEqual(queryKeys.photos.pages(7, 20))
  })
})

describe('usePhotoCollections', () => {
  it('returns the collections', async () => {
    const collections = [{ id: 1, slug: 'family' }]
    api.getPhotoCollections.mockResolvedValue(collections as never)

    const { result } = renderHook(() => usePhotoCollections(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(collections)
  })

  it('exposes the error when the request fails', async () => {
    api.getPhotoCollections.mockRejectedValue(new WordPressAPIError('Down', 'http_error', 502))

    const { result } = renderHook(() => usePhotoCollections(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.status).toBe(502)
  })
})

describe('usePhotoCollection', () => {
  it('fetches the collection for a slug', async () => {
    api.getPhotoCollectionBySlug.mockResolvedValue({ id: 7, slug: 'travel' } as never)

    const { result } = renderHook(() => usePhotoCollection('travel'), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toMatchObject({ id: 7 })
    expect(api.getPhotoCollectionBySlug).toHaveBeenCalledWith('travel')
  })

  it('succeeds with null for a slug that matches nothing', async () => {
    api.getPhotoCollectionBySlug.mockResolvedValue(null)

    const { result } = renderHook(() => usePhotoCollection('nope'), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
  })

  it('does not fetch without a slug', () => {
    const { result } = renderHook(() => usePhotoCollection(''), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(api.getPhotoCollectionBySlug).not.toHaveBeenCalled()
  })
})

describe('useCollectionPhotos', () => {
  // The shared wrapper builds a new QueryClient on every render, which is
  // fine for a single fetch but would throw away the pages already loaded
  // here. These tests need one client for the life of the hook.
  let wrapper: ({ children }: { children: ReactNode }) => React.JSX.Element

  beforeEach(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: Infinity } },
    })
    wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
  })

  const page = (number: number, totalPages: number, ids: number[]) => ({
    collection_id: 7,
    page: number,
    per_page: 2,
    total: 5,
    total_pages: totalPages,
    photos: ids.map(id => ({ id, url: `u${id}`, width: 3, height: 2, alt: '', sizes: [] })),
  })

  it('loads the first page and knows there is more', async () => {
    api.getCollectionPhotos.mockResolvedValue(page(1, 3, [1, 2]))

    const { result } = renderHook(() => useCollectionPhotos(7, { perPage: 2 }), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 1, per_page: 2 })
    expect(result.current.data?.pages).toHaveLength(1)
    expect(result.current.hasNextPage).toBe(true)
  })

  describe('when the first page arrived with the collection', () => {
    it('uses it and does not request page 1', async () => {
      const { result } = renderHook(
        () => useCollectionPhotos(7, { perPage: 2, firstPage: page(1, 3, [1, 2]) }),
        { wrapper }
      )

      expect(result.current.data?.pages).toHaveLength(1)
      expect(result.current.data?.pages[0].photos.map(photo => photo.id)).toEqual([1, 2])
      expect(result.current.hasNextPage).toBe(true)
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(api.getCollectionPhotos).not.toHaveBeenCalled()
    })

    it('carries on from page 2', async () => {
      api.getCollectionPhotos.mockResolvedValue(page(2, 3, [3, 4]))
      const { result } = renderHook(
        () => useCollectionPhotos(7, { perPage: 2, firstPage: page(1, 3, [1, 2]) }),
        { wrapper }
      )
      // Read both up front so the hook re-renders when they change (see below).
      expect(result.current.data?.pages).toHaveLength(1)
      expect(result.current.hasNextPage).toBe(true)

      await act(async () => {
        await result.current.fetchNextPage()
      })

      expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 2, per_page: 2 })
      await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
    })

    it('ignores a first page cut at a different size and requests its own', async () => {
      api.getCollectionPhotos.mockResolvedValue(page(1, 3, [1, 2]))
      const other = { ...page(1, 1, [1, 2, 3, 4, 5]), per_page: 40 }

      const { result } = renderHook(
        () => useCollectionPhotos(7, { perPage: 2, firstPage: other }),
        {
          wrapper,
        }
      )

      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 1, per_page: 2 })
    })
  })

  it('fetches following pages in order until the last one', async () => {
    // Answer by the page asked for, not by call order, so a background
    // refetch of earlier pages cannot shift which response a call receives.
    const pages: Record<number, ReturnType<typeof page>> = {
      1: page(1, 3, [1, 2]),
      2: page(2, 3, [3, 4]),
      3: page(3, 3, [5]),
    }
    api.getCollectionPhotos.mockImplementation(async (_id, params) => pages[params?.page ?? 1])

    const { result } = renderHook(() => useCollectionPhotos(7, { perPage: 2 }), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    // Read `data` and `hasNextPage` up front, as a component would while
    // rendering. TanStack Query only re-renders for fields that have been
    // read, so without this the hook result would never show later pages.
    expect(result.current.data?.pages).toHaveLength(1)
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })
    expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 2, per_page: 2 })
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2))
    expect(result.current.hasNextPage).toBe(true)

    await act(async () => {
      await result.current.fetchNextPage()
    })
    expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 3, per_page: 2 })
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(3))
    expect(result.current.hasNextPage).toBe(false)

    const ids = result.current.data?.pages.flatMap(p => p.photos.map(photo => photo.id))
    expect(ids).toEqual([1, 2, 3, 4, 5])
  })

  it('has no next page for a collection that fits on one page, or is empty', async () => {
    api.getCollectionPhotos.mockResolvedValue({ ...page(1, 0, []), total: 0 })

    const { result } = renderHook(() => useCollectionPhotos(7), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.hasNextPage).toBe(false)
  })

  it('uses the default page size when none is given', async () => {
    api.getCollectionPhotos.mockResolvedValue(page(1, 1, [1]))

    const { result } = renderHook(() => useCollectionPhotos(7), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(api.getCollectionPhotos).toHaveBeenCalledWith(7, { page: 1, per_page: PHOTOS_PER_PAGE })
  })

  it('waits for a collection id before fetching', () => {
    const { result } = renderHook(() => useCollectionPhotos(undefined), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(api.getCollectionPhotos).not.toHaveBeenCalled()
  })

  it('can be held back with enabled: false', () => {
    const { result } = renderHook(() => useCollectionPhotos(7, { enabled: false }), { wrapper })

    expect(result.current.fetchStatus).toBe('idle')
    expect(api.getCollectionPhotos).not.toHaveBeenCalled()
  })

  it('exposes the error when a page fails to load', async () => {
    api.getCollectionPhotos.mockRejectedValue(new WordPressAPIError('Gone', 'not_found', 404))

    const { result } = renderHook(() => useCollectionPhotos(7), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.status).toBe(404)
  })
})

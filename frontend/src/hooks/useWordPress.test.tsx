import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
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
      healthCheck: vi.fn(),
    },
  }
})

import { wordpressApi, WordPressAPIError } from '../services/wordpress'
import {
  queryKeys,
  useResumeItems,
  useResumeItem,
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

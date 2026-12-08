import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  type UseQueryOptions,
} from '@tanstack/react-query'
import { useMemo } from 'react'
import { wordpressApi, WordPressAPIError } from '../services/wordpress'
import { PHOTOS_PER_PAGE } from '../config/earlyApi'
import type {
  ResumeItem,
  SoftwareProject,
  MediaProject,
  MediaProjectQueryParams,
  MusicProject,
  AudioPostProject,
  PhotoCollection,
  PhotoPage,
  SkillItem,
  SocialLinksQueryParams,
  SocialLinksResponse,
  WordPressPost,
  WordPressQueryParams,
} from '../types/wordpress'
import {
  separateProjectsByType,
  getMusicProjectFilters,
  getAudioPostProjectFilters,
  getProjectCounts,
} from '../utils/mediaProjectUtils'

// Query keys for consistent caching
export const queryKeys = {
  resume: {
    all: ['resume'] as const,
    lists: () => [...queryKeys.resume.all, 'list'] as const,
    list: (params?: WordPressQueryParams) => [...queryKeys.resume.lists(), params] as const,
    // Under lists(), so a detail page can start from an entry loaded here.
    pages: (perPage: number) => [...queryKeys.resume.lists(), 'pages', perPage] as const,
    details: () => [...queryKeys.resume.all, 'detail'] as const,
    detail: (id: number) => [...queryKeys.resume.details(), id] as const,
  },
  softwareProjects: {
    all: ['software-projects'] as const,
    lists: () => [...queryKeys.softwareProjects.all, 'list'] as const,
    list: (params?: WordPressQueryParams) =>
      [...queryKeys.softwareProjects.lists(), params] as const,
    details: () => [...queryKeys.softwareProjects.all, 'detail'] as const,
    detail: (id: number) => [...queryKeys.softwareProjects.details(), id] as const,
  },
  mediaProjects: {
    all: ['media-projects'] as const,
    lists: () => [...queryKeys.mediaProjects.all, 'list'] as const,
    list: (params?: MediaProjectQueryParams) =>
      [...queryKeys.mediaProjects.lists(), params] as const,
    details: () => [...queryKeys.mediaProjects.all, 'detail'] as const,
    detail: (id: number) => [...queryKeys.mediaProjects.details(), id] as const,
  },
  skills: {
    all: ['skills'] as const,
    lists: () => [...queryKeys.skills.all, 'list'] as const,
    list: (params?: WordPressQueryParams) => [...queryKeys.skills.lists(), params] as const,
    details: () => [...queryKeys.skills.all, 'detail'] as const,
    detail: (id: number) => [...queryKeys.skills.details(), id] as const,
  },
  socialLinks: {
    all: ['social-links'] as const,
    list: (params?: SocialLinksQueryParams) => [...queryKeys.socialLinks.all, params] as const,
  },
  blog: {
    all: ['blog'] as const,
    lists: () => [...queryKeys.blog.all, 'list'] as const,
    list: (params?: WordPressQueryParams) => [...queryKeys.blog.lists(), params] as const,
    details: () => [...queryKeys.blog.all, 'detail'] as const,
    detail: (id: number) => [...queryKeys.blog.details(), id] as const,
  },
  photos: {
    all: ['photos'] as const,
    collections: () => [...queryKeys.photos.all, 'collections'] as const,
    collection: (slug: string) => [...queryKeys.photos.all, 'collection', slug] as const,
    pages: (collectionId: number, perPage: number) =>
      [...queryKeys.photos.all, 'pages', collectionId, perPage] as const,
  },
  health: ['wordpress-health'] as const,
}

/**
 * An item the visitor has already received as part of a list.
 *
 * A list and a single-item request return the same object for an item, so a
 * detail page opened from a list can show it at once instead of a spinner.
 * The item keeps the age of the list it came from: it is refreshed as soon as
 * it is older than `staleTime`, exactly as if it had been fetched on its own.
 */
/**
 * The items a cached list query holds: a plain list, or the pages loaded so
 * far of a list that is fetched a page at a time.
 */
function cachedListItems<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]
  const pages = (data as { pages?: unknown } | undefined)?.pages
  if (!Array.isArray(pages)) return []
  return pages.flatMap(page => (Array.isArray(page) ? (page as T[]) : []))
}

function findInCachedLists<T extends { id: number }>(
  queryClient: QueryClient,
  listsKey: QueryKey,
  id: number
): { item: T; updatedAt: number } | undefined {
  let newest: { item: T; updatedAt: number } | undefined
  for (const query of queryClient.getQueryCache().findAll({ queryKey: listsKey })) {
    const { data, dataUpdatedAt } = query.state
    const item = cachedListItems<T>(data).find(entry => entry.id === id)
    if (item && (!newest || dataUpdatedAt > newest.updatedAt)) {
      newest = { item, updatedAt: dataUpdatedAt }
    }
  }
  return newest
}

/** `initialData` options that start a detail query from the cached lists. */
function useListItemAsInitialData<T extends { id: number }>(listsKey: QueryKey, id: number) {
  const queryClient = useQueryClient()
  return {
    initialData: () => findInCachedLists<T>(queryClient, listsKey, id)?.item,
    initialDataUpdatedAt: () => findInCachedLists<T>(queryClient, listsKey, id)?.updatedAt,
  }
}

// Resume hooks
export function useResumeItems(
  params?: WordPressQueryParams,
  options?: Omit<UseQueryOptions<ResumeItem[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.resume.list(params),
    queryFn: () => wordpressApi.getResumeItems(params),
    ...options,
  })
}

/** Resume entries per request on the Resume page. */
export const RESUME_PER_PAGE = 10

// The resume in job-date order (current role first), loaded a page at a time.
// `data.pages` holds the pages fetched so far; call `fetchNextPage()` while
// `hasNextPage` is true. The API returns a bare list with no total, so a full
// page means there may be more: when the count is an exact multiple of the
// page size, the last request comes back empty.
export function useResumeItemPages(perPage: number = RESUME_PER_PAGE) {
  return useInfiniteQuery<
    ResumeItem[],
    WordPressAPIError,
    InfiniteData<ResumeItem[]>,
    QueryKey,
    number
  >({
    queryKey: queryKeys.resume.pages(perPage),
    queryFn: ({ pageParam }) =>
      wordpressApi.getResumeItems({
        status: 'publish',
        orderby: 'job_date',
        page: pageParam,
        per_page: perPage,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length >= perPage ? allPages.length + 1 : undefined,
  })
}

export function useResumeItem(
  id: number,
  options?: Omit<UseQueryOptions<ResumeItem, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  const fromList = useListItemAsInitialData<ResumeItem>(queryKeys.resume.lists(), id)
  return useQuery({
    queryKey: queryKeys.resume.detail(id),
    queryFn: () => wordpressApi.getResumeItem(id),
    enabled: !!id,
    ...fromList,
    ...options,
  })
}

// Software projects hooks
export function useSoftwareProjects(
  params?: WordPressQueryParams,
  options?: Omit<UseQueryOptions<SoftwareProject[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.softwareProjects.list(params),
    queryFn: () => wordpressApi.getSoftwareProjects(params),
    ...options,
  })
}

export function useSoftwareProject(
  id: number,
  options?: Omit<UseQueryOptions<SoftwareProject, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  const fromList = useListItemAsInitialData<SoftwareProject>(queryKeys.softwareProjects.lists(), id)
  return useQuery({
    queryKey: queryKeys.softwareProjects.detail(id),
    queryFn: () => wordpressApi.getSoftwareProject(id),
    enabled: !!id,
    ...fromList,
    ...options,
  })
}

// Media projects hooks
export function useMediaProjects(
  params?: MediaProjectQueryParams,
  options?: Omit<UseQueryOptions<MediaProject[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.mediaProjects.list(params),
    queryFn: () => wordpressApi.getMediaProjects(params),
    ...options,
  })
}

export function useMediaProject(
  id: number,
  options?: Omit<UseQueryOptions<MediaProject, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  const fromList = useListItemAsInitialData<MediaProject>(queryKeys.mediaProjects.lists(), id)
  return useQuery({
    queryKey: queryKeys.mediaProjects.detail(id),
    queryFn: () => wordpressApi.getMediaProject(id),
    enabled: !!id,
    ...fromList,
    ...options,
  })
}

// Skills hooks
export function useSkills(
  params?: WordPressQueryParams,
  options?: Omit<UseQueryOptions<SkillItem[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.skills.list(params),
    queryFn: () => wordpressApi.getSkills(params),
    ...options,
  })
}

export function useSkill(
  id: number,
  options?: Omit<UseQueryOptions<SkillItem, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.skills.detail(id),
    queryFn: () => wordpressApi.getSkill(id),
    enabled: !!id,
    ...options,
  })
}

// Social links hooks
export function useSocialLinks(
  params?: SocialLinksQueryParams,
  options?: Omit<UseQueryOptions<SocialLinksResponse, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.socialLinks.list(params),
    queryFn: () => wordpressApi.getSocialLinks(params),
    // Cache social links for 5 minutes since they change infrequently
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
    // Retry on failure since these are important for the contact page
    retry: 3,
    retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 30000),
    ...options,
  })
}

// Blog hooks
export function useBlogPosts(
  params?: WordPressQueryParams,
  options?: Omit<UseQueryOptions<WordPressPost[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.blog.list(params),
    queryFn: () => wordpressApi.getBlogPosts(params),
    ...options,
  })
}

export function useBlogPost(
  id: number,
  options?: Omit<UseQueryOptions<WordPressPost, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.blog.detail(id),
    queryFn: () => wordpressApi.getBlogPost(id),
    enabled: !!id,
    ...options,
  })
}

// Photos hooks

// Photos per request on a theme's wall (defined with the early request that uses it).
export { PHOTOS_PER_PAGE }

// Every theme on the Photos page, in the order set in WordPress
export function usePhotoCollections(
  options?: Omit<UseQueryOptions<PhotoCollection[], WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.photos.collections(),
    queryFn: () => wordpressApi.getPhotoCollections(),
    ...options,
  })
}

// One theme by its URL slug. Data is null when no theme has that slug.
export function usePhotoCollection(
  slug: string,
  options?: Omit<UseQueryOptions<PhotoCollection | null, WordPressAPIError>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.photos.collection(slug),
    queryFn: () => wordpressApi.getPhotoCollectionBySlug(slug),
    enabled: !!slug,
    ...options,
  })
}

export interface UseCollectionPhotosOptions {
  perPage?: number
  enabled?: boolean
  /**
   * The first page, when it arrived with the collection itself. Saves the
   * request for it, provided it was cut at the same page size.
   */
  firstPage?: PhotoPage
}

// A theme's photos, loaded a page at a time. `data.pages` holds the pages
// fetched so far; call `fetchNextPage()` while `hasNextPage` is true.
export function useCollectionPhotos(
  collectionId: number | undefined,
  { perPage = PHOTOS_PER_PAGE, enabled = true, firstPage }: UseCollectionPhotosOptions = {}
) {
  const usableFirstPage =
    firstPage && firstPage.page === 1 && firstPage.per_page === perPage ? firstPage : undefined

  return useInfiniteQuery<PhotoPage, WordPressAPIError, InfiniteData<PhotoPage>, QueryKey, number>({
    queryKey: queryKeys.photos.pages(collectionId ?? 0, perPage),
    queryFn: ({ pageParam }) =>
      wordpressApi.getCollectionPhotos(collectionId as number, {
        page: pageParam,
        per_page: perPage,
      }),
    initialPageParam: 1,
    initialData: usableFirstPage ? { pages: [usableFirstPage], pageParams: [1] } : undefined,
    getNextPageParam: lastPage =>
      lastPage.page < lastPage.total_pages ? lastPage.page + 1 : undefined,
    enabled: enabled && !!collectionId,
  })
}

// WordPress health check hook
export function useWordPressHealth(
  options?: Omit<
    UseQueryOptions<{ namespace: string; routes: Record<string, unknown> }, WordPressAPIError>,
    'queryKey' | 'queryFn'
  >
) {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => wordpressApi.healthCheck(),
    // Check health less frequently
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 15 * 60 * 1000, // 15 minutes
    ...options,
  })
}

// Enhanced media project hooks with filtering and project type separation
export interface UseMediaProjectsWithSeparationResult {
  data?: {
    all: MediaProject[]
    musicProjects: MusicProject[]
    audioPostProjects: AudioPostProject[]
    uncategorizedProjects: MediaProject[]
    counts: {
      total: number
      music: number
      audioPost: number
      uncategorized: number
    }
  }
  isLoading: boolean
  error: WordPressAPIError | null
}

export function useMediaProjectsWithSeparation(
  params?: MediaProjectQueryParams,
  options?: Omit<UseQueryOptions<MediaProject[], WordPressAPIError>, 'queryKey' | 'queryFn'>
): UseMediaProjectsWithSeparationResult {
  const query = useMediaProjects(params, options)

  const processedData = useMemo(() => {
    if (!query.data) return undefined

    const separated = separateProjectsByType(query.data)
    const counts = getProjectCounts(query.data)

    return {
      all: query.data,
      ...separated,
      counts,
    }
  }, [query.data])

  return {
    data: processedData,
    isLoading: query.isLoading,
    error: query.error,
  }
}

export interface UseMediaProjectFiltersResult {
  musicFilters: {
    artists: string[]
    genres: string[]
    recordLabels: string[]
  }
  audioPostFilters: {
    directors: string[]
    studios: string[]
    genres: string[]
  }
}

export function useMediaProjectFilters(
  params?: MediaProjectQueryParams,
  options?: Omit<UseQueryOptions<MediaProject[], WordPressAPIError>, 'queryKey' | 'queryFn'>
): UseMediaProjectFiltersResult {
  const { data } = useMediaProjectsWithSeparation(params, options)

  const filters = useMemo(() => {
    if (!data) {
      return {
        musicFilters: { artists: [], genres: [], recordLabels: [] },
        audioPostFilters: { directors: [], studios: [], genres: [] },
      }
    }

    return {
      musicFilters: getMusicProjectFilters(data.musicProjects),
      audioPostFilters: getAudioPostProjectFilters(data.audioPostProjects),
    }
  }, [data])

  return filters
}

import type {
  MediaProject,
  MediaProjectQueryParams,
  PhotoCollection,
  PhotoPage,
  PhotoPageQueryParams,
  ResumeItem,
  SkillItem,
  SocialLinksQueryParams,
  SocialLinksResponse,
  SoftwareProject,
  WordPressError,
  WordPressPost,
  WordPressQueryParams,
} from '../types/wordpress'
import { devLog, getWordPressApiBase, validateEnvironment } from '../config/environment'
import { PHOTOS_PER_PAGE, takeEarlyApiResponse, WP_API_ROUTE } from '../config/earlyApi'

// Initialize and validate environment configuration
const environmentConfig = validateEnvironment()

// WordPress API configuration
const WP_API_BASE = getWordPressApiBase()

// Log configuration for debugging
devLog('WordPress Service initialized:', {
  environment: environmentConfig.name,
  apiBase: WP_API_BASE,
  apiRoute: WP_API_ROUTE,
})

class WordPressAPIError extends Error {
  public code: string
  public status: number
  public data?: unknown

  constructor(message: string, code: string, status: number, data?: unknown) {
    super(message)
    this.name = 'WordPressAPIError'
    this.code = code
    this.status = status
    this.data = data
  }
}

// Helper function to build API URLs
function buildApiUrl(endpoint: string, params?: WordPressQueryParams): string {
  const url = new URL(`${WP_API_BASE}${WP_API_ROUTE}${endpoint}`)

  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          value.forEach(v => url.searchParams.append(`${key}[]`, v.toString()))
        } else {
          url.searchParams.append(key, value.toString())
        }
      }
    })
  }

  return url.toString()
}

// Generic API request function
async function apiRequest<T>(endpoint: string, params?: WordPressQueryParams): Promise<T> {
  const url = buildApiUrl(endpoint, params)

  try {
    const request = () =>
      fetch(url, {
        // Accept only. A GET has no body, and sending Content-Type here made the
        // request "non-simple", so the browser sent a CORS preflight (an extra
        // round trip to WordPress) before every API call.
        headers: {
          Accept: 'application/json',
        },
      })
    // index.html may already have this exact request in flight (see
    // config/earlyApi.ts). If that one failed, ask again as normal.
    const early = takeEarlyApiResponse(url)
    const response = await (early ? early.catch(request) : request())

    if (!response.ok) {
      let errorData: WordPressError
      try {
        errorData = await response.json()
      } catch {
        throw new WordPressAPIError(
          `HTTP ${response.status}: ${response.statusText}`,
          'http_error',
          response.status
        )
      }

      throw new WordPressAPIError(
        errorData.message || `HTTP ${response.status}`,
        errorData.code || 'api_error',
        errorData.data?.status || response.status,
        errorData
      )
    }

    return await response.json()
  } catch (error) {
    if (error instanceof WordPressAPIError) {
      throw error
    }

    // Network or other errors
    throw new WordPressAPIError(
      error instanceof Error ? error.message : 'Unknown error occurred',
      'network_error',
      0
    )
  }
}

// API service functions

// The most skills the API returns per request (the server's default and its
// ceiling, RAE_API_Params::MAX_PER_PAGE), and a stop for the paging loop.
const SKILLS_PAGE_SIZE = 100
const SKILLS_MAX_PAGES = 10

export const wordpressApi = {
  // Resume items
  async getResumeItems(params?: WordPressQueryParams): Promise<ResumeItem[]> {
    return apiRequest<ResumeItem[]>('/resume', params)
  },

  // The single-item endpoints take a numeric ID or a slug.
  async getResumeItem(idOrSlug: number | string): Promise<ResumeItem> {
    return apiRequest<ResumeItem>(`/resume/${encodeURIComponent(idOrSlug)}`)
  },

  // Software projects
  async getSoftwareProjects(params?: WordPressQueryParams): Promise<SoftwareProject[]> {
    return apiRequest<SoftwareProject[]>('/software-projects', params)
  },

  async getSoftwareProject(idOrSlug: number | string): Promise<SoftwareProject> {
    return apiRequest<SoftwareProject>(`/software-projects/${encodeURIComponent(idOrSlug)}`)
  },

  // Media projects
  async getMediaProjects(params?: MediaProjectQueryParams): Promise<MediaProject[]> {
    return apiRequest<MediaProject[]>('/media-projects', params)
  },

  async getMediaProject(idOrSlug: number | string): Promise<MediaProject> {
    return apiRequest<MediaProject>(`/media-projects/${encodeURIComponent(idOrSlug)}`)
  },

  // Skills
  // Returns every skill, not one page of them. The API gives at most
  // SKILLS_PAGE_SIZE per request, and every caller needs the whole list (to
  // group it, or to look a related skill up by id), so further pages are
  // fetched until a short one arrives. The first request is sent exactly as
  // given, so it still matches the one index.html starts early.
  async getSkills(params?: WordPressQueryParams): Promise<SkillItem[]> {
    const firstPage = await apiRequest<SkillItem[]>('/skills', params)
    if (params?.page !== undefined) return firstPage

    const pageSize = Math.min(params?.per_page ?? SKILLS_PAGE_SIZE, SKILLS_PAGE_SIZE)
    const skills = [...firstPage]
    let lastPage = firstPage
    for (let page = 2; lastPage.length >= pageSize && page <= SKILLS_MAX_PAGES; page++) {
      lastPage = await apiRequest<SkillItem[]>('/skills', { ...params, page })
      skills.push(...lastPage)
    }
    return skills
  },

  async getSkill(id: number): Promise<SkillItem> {
    return apiRequest<SkillItem>(`/skills/${id}`)
  },

  // Blog posts
  async getBlogPosts(params?: WordPressQueryParams): Promise<WordPressPost[]> {
    return apiRequest<WordPressPost[]>('/posts', params)
  },

  async getBlogPost(id: number): Promise<WordPressPost> {
    return apiRequest<WordPressPost>(`/posts/${id}`)
  },

  // Social links
  async getSocialLinks(params?: SocialLinksQueryParams): Promise<SocialLinksResponse> {
    const queryParams: WordPressQueryParams = {}

    if (params?.enabled_only !== undefined) {
      queryParams.enabled_only = params.enabled_only ? '1' : '0'
    }

    if (params?.limit !== undefined) {
      queryParams.limit = params.limit.toString()
    }

    return apiRequest<SocialLinksResponse>('/social-links', queryParams)
  },

  // Photo collections (the themes on the Photos page)
  async getPhotoCollections(): Promise<PhotoCollection[]> {
    return apiRequest<PhotoCollection[]>('/photo-collections')
  },

  // Resolves to null when no collection has that slug. The slug is compared
  // again here rather than trusting the first result, so a server that
  // ignored the filter could never hand back an unrelated collection.
  //
  // Also asks for the first page of photos (`first_page`), so a collection
  // page opens with one request. The parameters and their order must match
  // buildEarlyCollectionUrl: index.html starts this same request early.
  async getPhotoCollectionBySlug(slug: string): Promise<PhotoCollection | null> {
    const matches = await apiRequest<PhotoCollection[]>('/photo-collections', {
      slug,
      include_photos: PHOTOS_PER_PAGE,
    })
    return matches.find(collection => collection.slug === slug) ?? null
  },

  // One page of a collection's photos, with the totals needed to page on
  async getCollectionPhotos(
    collectionId: number,
    params?: PhotoPageQueryParams
  ): Promise<PhotoPage> {
    return apiRequest<PhotoPage>(`/photo-collections/${collectionId}/photos`, params)
  },

  // Health check
  async healthCheck(): Promise<{ namespace: string; routes: Record<string, unknown> }> {
    return apiRequest<{ namespace: string; routes: Record<string, unknown> }>('/')
  },
}

export { WordPressAPIError }

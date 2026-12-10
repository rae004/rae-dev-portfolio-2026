// WordPress REST API types
export interface WordPressPost {
  id: number
  date: string
  date_gmt: string
  guid: {
    rendered: string
  }
  modified: string
  modified_gmt: string
  slug: string
  status: string
  type: string
  link: string
  title: {
    rendered: string
  }
  content: {
    rendered: string
    protected: boolean
  }
  excerpt: {
    rendered: string
    protected: boolean
  }
  author: number
  featured_media: number
  comment_status: string
  ping_status: string
  sticky: boolean
  template: string
  format: string
  meta: Record<string, unknown>
  categories: number[]
  tags: number[]
  acf_fields?: Record<string, unknown>
  featured_image_url?: string
  // Pixel size of the featured image, null when unknown; set on the <img> so its space is held before it loads
  featured_image_width?: number | null
  featured_image_height?: number | null
  _links: {
    self: Array<{ href: string }>
    collection: Array<{ href: string }>
    about: Array<{ href: string }>
    author: Array<{ embeddable: boolean; href: string }>
    replies: Array<{ embeddable: boolean; href: string }>
    'version-history': Array<{ count: number; href: string }>
    'predecessor-version': Array<{ id: number; href: string }>
    'wp:attachment': Array<{ href: string }>
    'wp:term': Array<{ taxonomy: string; embeddable: boolean; href: string }>
    curies: Array<{ name: string; href: string; templated: boolean }>
  }
}

// Employment date information for resume items
export interface EmploymentDates {
  start_date: string | null
  end_date: string | null
  currently_employed: boolean
  start_date_raw: string | null
  end_date_raw: string | null
  formatted_range: string | null
}

// Specific types for our custom post types
export interface ResumeItem extends WordPressPost {
  type: 'resume'
  employment_dates?: EmploymentDates
  related_skills: SkillItem[] // New field for explicit skill relationships
}

export interface SoftwareProject extends WordPressPost {
  type: 'software-project'
  project_release_date?: string | null
  project_demo_link?: string | null
  project_repo_link?: string | null
  project_state?: 'Ongoing' | 'Future' | 'Completed' | null
  tech_categories?: string[]
  gallery?: GalleryImage[] // Ordered gallery images; the featured image is separate
  related_skills: SkillItem[] // New field for explicit skill relationships
}

// Streaming link interface for music projects
export interface StreamingLink {
  platform: string
  url: string
  type: 'audio' | 'video'
}

// One image in a media or software project's gallery (resolved from a WP attachment)
export interface GalleryImage {
  id: number
  url: string
  thumbnail_url?: string
  alt: string
  caption?: string
  width?: number
  height?: number
}

// Base media project interface
export interface MediaProject extends WordPressPost {
  type: 'media-project'
  project_type: 'Music' | 'Audio_Post_Production' | null
  highlighted?: boolean // Picked by hand in WordPress admin; absent until the theme that adds it is live
  related_skills: SkillItem[] // New field for explicit skill relationships
  gallery?: GalleryImage[] // Ordered gallery images; the featured image is separate
  featured_image_thumbnail_url?: string | null // Small (300px) featured image for list pages

  // Music-specific fields
  music_artist_name?: string | null
  music_songs_list?: string[] | null
  music_release_date?: string | null
  music_artist_website?: string | null
  music_online_links?: StreamingLink[] | null
  music_genre?: string | null
  music_record_label?: string | null
  music_duration?: string | null
  music_studio?: string | null
  music_studios?: string[] | null
  music_role?: string | null
  music_producer?: string | null
  music_collaborators?: string[] | null
  music_credits?: string[] | null
  music_equipment_used?: string[] | null

  // Audio Post Production fields
  audio_project_name?: string | null
  audio_director?: string | null
  audio_writers?: string[] | null
  audio_producers?: string[] | null
  audio_actors?: string[] | null
  audio_studios?: string[] | null
  audio_production_company?: string | null
  audio_genre?: string | null
  audio_release_date?: string | null
  audio_project_type?: string | null
  audio_duration?: string | null
  audio_language?: string | null
  audio_role?: string | null
  audio_engineer?: string | null
  audio_sound_designer?: string | null
  audio_collaborators?: string[] | null
  audio_credits?: string[] | null
  audio_equipment_used?: string[] | null
  audio_awards?: string | null
  audio_distribution?: string | null
}

// Discriminated union types for type-safe access
export interface MusicProject extends MediaProject {
  project_type: 'Music'
  related_skills: SkillItem[] // Explicit for type safety
  music_artist_name: string | null
  music_genre: string | null
  music_record_label: string | null
}

export interface AudioPostProject extends MediaProject {
  project_type: 'Audio_Post_Production'
  related_skills: SkillItem[] // Explicit for type safety
  audio_director: string | null
  audio_studios: string[] | null
  audio_genre: string | null
}

// Flexible Skills type for dynamic categorization
export interface SkillItem extends WordPressPost {
  type: 'skill'
  skills_type: string // Dynamic category name (e.g., "Languages & Frameworks", "Cloud & DevOps")
  skills_value: string // Actual skill name (e.g., "TypeScript", "AWS", "Docker")
  skills_weight: number // Weight for sorting (higher numbers appear first, default: 0)
  skills_info_url?: string // Optional URL to documentation or information about the skill
}

// WordPress API Error Response
export interface WordPressError {
  code: string
  message: string
  data: {
    status: number
  }
  additional_errors?: unknown[]
}

// Query parameters for WordPress API
export interface WordPressQueryParams {
  page?: number
  per_page?: number
  search?: string
  orderby?:
    | 'date'
    | 'id'
    | 'include'
    | 'modified'
    | 'parent'
    | 'relevance'
    | 'slug'
    | 'title'
    // Resume list only: current roles first, then the most recently ended.
    | 'job_date'
  order?: 'asc' | 'desc'
  status?: 'publish' | 'future' | 'draft' | 'pending' | 'private'
  author?: number[]
  exclude?: number[]
  include?: number[]
  enabled_only?: string
  limit?: string
  slug?: string
  include_photos?: number
}

// Extended query parameters for media projects
export interface MediaProjectQueryParams extends WordPressQueryParams {
  project_type?: 'Music' | 'Audio_Post_Production' | ''
}

// Type guards for media project types
export function isMusicProject(project: MediaProject): project is MusicProject {
  return project.project_type === 'Music'
}

export function isAudioPostProject(project: MediaProject): project is AudioPostProject {
  return project.project_type === 'Audio_Post_Production'
}

// Social Links types
export interface SocialLink {
  id: string
  label: string
  url: string
  platform: string
  order: number
  enabled: boolean
}

export interface SocialLinksResponse {
  social_links: SocialLink[]
  total: number
  max_allowed: number
  enabled_only: boolean
  limit_applied: number
}

// Social link platform types
export type SocialPlatform =
  'linkedin' | 'github' | 'twitter' | 'facebook' | 'instagram' | 'youtube' | 'email' | 'generic'

// Query parameters for social links API
export interface SocialLinksQueryParams {
  enabled_only?: boolean
  limit?: number
}

// Photos page types

// One rendition of a photo, for responsive loading
export interface PhotoSize {
  url: string
  width: number
  height: number
}

// A photo in a collection. `width`/`height`/`url` describe the largest
// rendition; `sizes` lists every available one, smallest first.
export interface Photo {
  id: number
  url: string
  width: number
  height: number
  alt: string
  sizes: PhotoSize[]
}

// One theme on the Photos page. Deliberately has no photo list: photos are
// fetched a page at a time from the collection's photos endpoint.
export interface PhotoCollection {
  id: number
  slug: string
  title: {
    rendered: string
  }
  order: number
  photo_count: number
  cover: Photo | null
  modified: string
  /**
   * The first page of photos. Only present when the collection was looked up
   * by slug with `include_photos`.
   */
  first_page?: PhotoPage
}

// One page of a collection's photos
export interface PhotoPage {
  collection_id: number
  page: number
  per_page: number
  total: number
  total_pages: number
  photos: Photo[]
}

// Query parameters for a collection's photos
export interface PhotoPageQueryParams {
  page?: number
  per_page?: number
}

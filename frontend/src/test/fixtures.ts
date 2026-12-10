import type {
  MediaProject,
  Photo,
  PhotoCollection,
  PhotoPage,
  ResumeItem,
  SkillItem,
  SoftwareProject,
  WordPressPost,
} from '../types/wordpress'

/**
 * Minimal WordPress fixtures for page tests. Each builder fills only the
 * fields the UI reads; pass overrides for whatever a test cares about.
 */

export const makeSkill = (overrides: Partial<SkillItem> = {}): SkillItem =>
  ({
    id: 1,
    type: 'skill',
    skills_type: 'Languages & Frameworks',
    skills_value: 'TypeScript',
    skills_weight: 0,
    title: { rendered: 'TypeScript' },
    content: { rendered: '', protected: false },
    excerpt: { rendered: '', protected: false },
    ...overrides,
  }) as SkillItem

/** A slug derived from the id (`resume-42`) unless the test gives one. */
const withSlug = <T extends { id: number; slug?: string }>(prefix: string, item: T): T => ({
  ...item,
  slug: item.slug ?? `${prefix}-${item.id}`,
})

export const makeResume = (overrides: Partial<ResumeItem> = {}): ResumeItem =>
  withSlug('resume', {
    id: 42,
    type: 'resume',
    date: '2024-01-01T00:00:00',
    title: { rendered: 'Senior Engineer' },
    content: { rendered: '<p>Did things</p>', protected: false },
    excerpt: { rendered: '', protected: false },
    related_skills: [],
    ...overrides,
  }) as unknown as ResumeItem

export const makeSoftwareProject = (overrides: Partial<SoftwareProject> = {}): SoftwareProject =>
  withSlug('software', {
    id: 11,
    type: 'software-project',
    date: '2024-01-01T00:00:00',
    title: { rendered: 'My Project' },
    content: { rendered: '<p>Long content</p>', protected: false },
    excerpt: { rendered: '<p>Short excerpt</p>', protected: false },
    related_skills: [],
    tech_categories: [],
    ...overrides,
  }) as unknown as SoftwareProject

export const makeMediaProject = (overrides: Partial<MediaProject> = {}): MediaProject =>
  withSlug('media', {
    id: 21,
    type: 'media-project',
    date: '2024-01-01T00:00:00',
    title: { rendered: 'Untitled' },
    content: { rendered: '<p>Content</p>', protected: false },
    excerpt: { rendered: '<p>Excerpt</p>', protected: false },
    project_type: null,
    related_skills: [],
    ...overrides,
  }) as unknown as MediaProject

export const makePost = (overrides: Partial<WordPressPost> = {}): WordPressPost =>
  ({
    id: 31,
    type: 'post',
    date: '2024-01-01T00:00:00',
    title: { rendered: 'A Post' },
    content: { rendered: '<p>Body</p>', protected: false },
    excerpt: { rendered: '<p>Summary</p>', protected: false },
    ...overrides,
  }) as unknown as WordPressPost

export const makePhoto = (id: number, overrides: Partial<Photo> = {}): Photo => ({
  id,
  url: `https://cdn.test/photo-${id}-2560.jpg`,
  width: 2560,
  height: 1707,
  alt: `Photo ${id}`,
  sizes: [
    { url: `https://cdn.test/photo-${id}-768.jpg`, width: 768, height: 512 },
    { url: `https://cdn.test/photo-${id}-1536.jpg`, width: 1536, height: 1024 },
    { url: `https://cdn.test/photo-${id}-2560.jpg`, width: 2560, height: 1707 },
  ],
  ...overrides,
})

export const makePhotoCollection = (overrides: Partial<PhotoCollection> = {}): PhotoCollection => ({
  id: 7,
  slug: 'travel',
  title: { rendered: 'Travel' },
  order: 1,
  photo_count: 3,
  cover: makePhoto(100, { alt: '' }),
  modified: '2026-11-29 00:00:00',
  ...overrides,
})

export const makePhotoPage = (photos: Photo[], overrides: Partial<PhotoPage> = {}): PhotoPage => ({
  collection_id: 7,
  page: 1,
  per_page: 40,
  total: photos.length,
  total_pages: 1,
  photos,
  ...overrides,
})

/** Shape of a TanStack Query result, as far as the pages read it. */
export const queryResult = <T>(
  state: { data?: T; isLoading?: boolean; error?: Error | null } = {}
) => ({
  data: undefined as T | undefined,
  isLoading: false,
  error: null as Error | null,
  ...state,
})

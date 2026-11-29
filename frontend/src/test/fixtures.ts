import type {
  MediaProject,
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

export const makeResume = (overrides: Partial<ResumeItem> = {}): ResumeItem =>
  ({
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
  ({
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
  ({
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

/** Shape of a TanStack Query result, as far as the pages read it. */
export const queryResult = <T>(
  state: { data?: T; isLoading?: boolean; error?: Error | null } = {}
) => ({
  data: undefined as T | undefined,
  isLoading: false,
  error: null as Error | null,
  ...state,
})

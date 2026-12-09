import type { MediaProject } from '../types/wordpress'
import { isMusicProject, isAudioPostProject } from '../types/wordpress'
import { decodeHtml } from './decodeHtml'
import { stripHtml } from './stripHtml'

// Filtering for the list on /media. Every project is filtered the same way,
// whatever its type.
export interface MediaProjectFilters {
  search?: string
  artist?: string
  genre?: string
  recordLabel?: string
  studio?: string
}

// What the filter bar on /media holds: every filter always has a value, and
// an empty string means "not set".
export type MediaFilterState = Required<MediaProjectFilters>

export const EMPTY_MEDIA_FILTERS: MediaFilterState = {
  search: '',
  artist: '',
  genre: '',
  recordLabel: '',
  studio: '',
}

export interface MediaFilterOptions {
  artists: string[]
  genres: string[]
  recordLabels: string[]
  studios: string[]
}

type TextValue = string | string[] | null | undefined

// WordPress stores several values in one field as a comma-separated line
// ("Rock, Pop"), so each one is split into its own value.
const splitValues = (...values: TextValue[]): string[] =>
  values
    .flatMap(value => (Array.isArray(value) ? value : [value ?? '']))
    .flatMap(entry => decodeHtml(entry).split(','))
    .map(entry => entry.trim())
    .filter(Boolean)

const normalize = (value: string) => value.trim().toLowerCase()

// WordPress turns typed quotes into curly ones ("Ain’t"). Search treats
// both forms as the same character, so "ain't" finds it.
const straightenQuotes = (value: string) =>
  value.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')

// The values a project can be filtered by, one list per filter.
export function getMediaProjectFacets(project: MediaProject): MediaFilterOptions {
  return {
    // An artist name is one value: "Earth, Wind & Fire" must not be split.
    artists: project.music_artist_name ? [decodeHtml(project.music_artist_name).trim()] : [],
    genres: splitValues(project.music_genre, project.audio_genre),
    recordLabels: splitValues(project.music_record_label),
    studios: splitValues(project.music_studio, project.music_studios, project.audio_studios),
  }
}

// Every value in use across the projects: de-duplicated without regard to
// case (the first spelling wins) and sorted alphabetically.
export function getMediaFilterOptions(projects: MediaProject[]): MediaFilterOptions {
  const collect = (key: keyof MediaFilterOptions): string[] => {
    const seen = new Map<string, string>()
    projects.forEach(project => {
      getMediaProjectFacets(project)[key].forEach(value => {
        if (!seen.has(normalize(value))) seen.set(normalize(value), value)
      })
    })
    return Array.from(seen.values()).sort((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' })
    )
  }

  return {
    artists: collect('artists'),
    genres: collect('genres'),
    recordLabels: collect('recordLabels'),
    studios: collect('studios'),
  }
}

// Filters from a link can be out of date: an artist renamed since, say. A
// select value no project has is dropped, so the list is not left empty with
// nothing selected; a value that differs only in case takes the stored
// spelling. The search text is kept as typed.
export function resolveMediaFilters(
  filters: MediaFilterState,
  options: MediaFilterOptions
): MediaFilterState {
  const resolve = (value: string, available: string[]) =>
    available.find(option => normalize(option) === normalize(value)) ?? ''

  return {
    search: filters.search,
    artist: resolve(filters.artist, options.artists),
    genre: resolve(filters.genre, options.genres),
    recordLabel: resolve(filters.recordLabel, options.recordLabels),
    studio: resolve(filters.studio, options.studios),
  }
}

// Everything the search box looks at, as one lower-case string of plain text
// (entities decoded, HTML tags removed).
const searchableText = (project: MediaProject): string => {
  const facets = getMediaProjectFacets(project)
  return [
    decodeHtml(project.title.rendered),
    stripHtml(project.content.rendered),
    ...facets.artists,
    ...facets.genres,
    ...facets.recordLabels,
    ...facets.studios,
    ...splitValues(
      project.music_producer,
      project.music_collaborators,
      project.music_songs_list,
      project.music_role,
      project.audio_project_name,
      project.audio_director,
      project.audio_writers,
      project.audio_producers,
      project.audio_actors
    ),
  ]
    .map(straightenQuotes)
    .join(' \n ')
    .toLowerCase()
}

// A project stays in the list only if it matches every filter that is set.
export function filterMediaProjects<T extends MediaProject>(
  projects: T[],
  filters: MediaProjectFilters
): T[] {
  const search = straightenQuotes(normalize(filters.search ?? ''))
  const selected: [keyof MediaFilterOptions, string][] = [
    ['artists', normalize(filters.artist ?? '')],
    ['genres', normalize(filters.genre ?? '')],
    ['recordLabels', normalize(filters.recordLabel ?? '')],
    ['studios', normalize(filters.studio ?? '')],
  ]

  return projects.filter(project => {
    const facets = getMediaProjectFacets(project)
    const matchesSelects = selected.every(
      ([key, wanted]) => !wanted || facets[key].some(value => normalize(value) === wanted)
    )
    return matchesSelects && (!search || searchableText(project).includes(search))
  })
}

// Date helpers: a media project is dated by its release date; the WordPress
// publish date (`date`) is only a fallback for projects without one.
export function getMediaProjectDate(project: MediaProject): string | null {
  if (isMusicProject(project) && project.music_release_date) {
    return project.music_release_date
  }
  if (isAudioPostProject(project) && project.audio_release_date) {
    return project.audio_release_date
  }
  return project.date || null
}

// Parse the calendar day of a date string in local time. A bare "2006-10-24"
// would otherwise be read as UTC midnight and format as the day before in
// timezones west of UTC.
export function parseCalendarDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  }
  return new Date(value)
}

// Full date ("January 1, 2009") for a stored calendar date, read as that day
// rather than as UTC midnight. Unparseable values come back unchanged.
export function formatCalendarDate(value: string): string {
  const date = parseCalendarDate(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

export function formatMediaProjectDate(
  project: MediaProject,
  month: 'long' | 'short' = 'long'
): string | null {
  const value = getMediaProjectDate(project)
  if (!value) return null
  const date = parseCalendarDate(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-US', { year: 'numeric', month })
}

const mediaProjectTime = (project: MediaProject): number => {
  const value = getMediaProjectDate(project)
  const time = value ? parseCalendarDate(value).getTime() : NaN
  return Number.isNaN(time) ? 0 : time
}

// The order of the list on /media: newest release first, whatever the type.
// Projects with the same date keep the order they arrived in.
export function sortMediaProjectsForList<T extends MediaProject>(projects: T[]): T[] {
  return [...projects].sort((a, b) => mediaProjectTime(b) - mediaProjectTime(a))
}

// Validation utilities
export function validateProjectData(project: MediaProject): string[] {
  const warnings: string[] = []

  if (!project.project_type) {
    warnings.push('Missing project type')
  }

  if (isMusicProject(project)) {
    if (!project.music_artist_name) {
      warnings.push('Missing artist name for music project')
    }
  }

  if (isAudioPostProject(project)) {
    if (!project.audio_director) {
      warnings.push('Missing director for audio post production project')
    }
  }

  return warnings
}

// Export all utility functions
export const mediaProjectUtils = {
  getMediaProjectFacets,
  getMediaFilterOptions,
  resolveMediaFilters,
  filterMediaProjects,
  getMediaProjectDate,
  parseCalendarDate,
  formatMediaProjectDate,
  sortMediaProjectsForList,
  validateProjectData,
}

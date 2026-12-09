import { describe, it, expect } from 'vitest'
import {
  getMediaProjectFacets,
  getMediaFilterOptions,
  resolveMediaFilters,
  EMPTY_MEDIA_FILTERS,
  filterMediaProjects,
  validateProjectData,
  getMediaProjectDate,
  parseCalendarDate,
  formatMediaProjectDate,
  sortMediaProjectsForList,
} from './mediaProjectUtils'
import type { MediaProject, MusicProject, AudioPostProject } from '../types/wordpress'

const makeMedia = (overrides: Partial<MediaProject> = {}): MediaProject =>
  ({
    id: 1,
    date: '2025-01-01T00:00:00',
    title: { rendered: 'Project' },
    content: { rendered: '', protected: false },
    excerpt: { rendered: '', protected: false },
    project_type: null,
    related_skills: [],
    ...overrides,
  }) as MediaProject

const makeMusic = (overrides: Partial<MusicProject> = {}): MusicProject =>
  makeMedia({
    project_type: 'Music',
    music_artist_name: 'Artist A',
    music_genre: 'Rock',
    music_record_label: 'Label A',
    music_release_date: '2025-06-01',
    ...overrides,
  }) as MusicProject

const makeAudioPost = (overrides: Partial<AudioPostProject> = {}): AudioPostProject =>
  makeMedia({
    project_type: 'Audio_Post_Production',
    audio_director: 'Director A',
    audio_studios: ['Studio A'],
    audio_genre: 'Drama',
    audio_release_date: '2025-04-01',
    ...overrides,
  }) as AudioPostProject

describe('getMediaProjectFacets', () => {
  it('splits comma-separated genres, labels and studios into separate values', () => {
    const project = makeMusic({
      music_genre: 'Rock, Pop',
      music_record_label: 'Atlantic, Rhino',
      music_studio: 'Fidelitorium Recordings, Head In The Clouds',
      music_studios: ['Room B'],
    })

    expect(getMediaProjectFacets(project)).toEqual({
      artists: ['Artist A'],
      genres: ['Rock', 'Pop'],
      recordLabels: ['Atlantic', 'Rhino'],
      studios: ['Fidelitorium Recordings', 'Head In The Clouds', 'Room B'],
    })
  })

  it('keeps an artist name whole even when it contains a comma', () => {
    const project = makeMusic({ music_artist_name: 'Earth, Wind & Fire' })
    expect(getMediaProjectFacets(project).artists).toEqual(['Earth, Wind & Fire'])
  })

  it('reads genre and studios from an audio post project too', () => {
    const project = makeAudioPost({ audio_genre: 'Comedy', audio_studios: ['Studio A, Studio B'] })
    expect(getMediaProjectFacets(project)).toEqual({
      artists: [],
      genres: ['Comedy'],
      recordLabels: [],
      studios: ['Studio A', 'Studio B'],
    })
  })

  it('returns empty lists for blank fields', () => {
    const project = makeMedia({ music_genre: null, music_studio: ' , ' })
    expect(getMediaProjectFacets(project)).toEqual({
      artists: [],
      genres: [],
      recordLabels: [],
      studios: [],
    })
  })
})

describe('getMediaFilterOptions', () => {
  it('lists every value across all project types, de-duplicated and sorted', () => {
    const projects = [
      makeMusic({
        id: 1,
        music_artist_name: 'Zed',
        music_genre: 'Rock, Pop',
        music_record_label: 'Label Z',
        music_studio: 'Reflection Sound Studios',
      }),
      makeMusic({
        id: 2,
        music_artist_name: 'Abba',
        music_genre: 'rock',
        music_record_label: 'Label A',
        music_studio: 'Fidelitorium Recordings',
      }),
      makeAudioPost({ id: 3, audio_genre: 'Comedy', audio_studios: ['Fidelitorium Recordings'] }),
    ]

    expect(getMediaFilterOptions(projects)).toEqual({
      artists: ['Abba', 'Zed'],
      genres: ['Comedy', 'Pop', 'Rock'],
      recordLabels: ['Label A', 'Label Z'],
      studios: ['Fidelitorium Recordings', 'Reflection Sound Studios'],
    })
  })

  it('returns empty lists when there are no projects', () => {
    expect(getMediaFilterOptions([])).toEqual({
      artists: [],
      genres: [],
      recordLabels: [],
      studios: [],
    })
  })
})

describe('resolveMediaFilters', () => {
  const options = {
    artists: ['Anthony Hamilton'],
    genres: ['Rock'],
    recordLabels: ['Atlantic'],
    studios: ['Fidelitorium Recordings'],
  }

  it('keeps select values that a project still has', () => {
    const filters = {
      search: 'live',
      artist: 'Anthony Hamilton',
      genre: 'Rock',
      recordLabel: 'Atlantic',
      studio: 'Fidelitorium Recordings',
    }
    expect(resolveMediaFilters(filters, options)).toEqual(filters)
  })

  it('drops select values no project has, and keeps the rest', () => {
    expect(
      resolveMediaFilters(
        { ...EMPTY_MEDIA_FILTERS, artist: 'Renamed Artist', genre: 'Rock', studio: 'Gone Studio' },
        options
      )
    ).toEqual({ ...EMPTY_MEDIA_FILTERS, genre: 'Rock' })
  })

  it('takes the stored spelling for a value that differs only in case', () => {
    expect(
      resolveMediaFilters({ ...EMPTY_MEDIA_FILTERS, artist: 'anthony hamilton' }, options).artist
    ).toBe('Anthony Hamilton')
  })

  it('keeps the search text exactly as typed', () => {
    expect(
      resolveMediaFilters({ ...EMPTY_MEDIA_FILTERS, search: 'no such thing ' }, options).search
    ).toBe('no such thing ')
  })
})

describe('filterMediaProjects', () => {
  const rock = makeMusic({
    id: 1,
    title: { rendered: 'Ain&#8217;t Nobody Worryin&#8217;' },
    content: { rendered: '<p><strong>Role:</strong> Engineer, about cats</p>', protected: false },
    music_artist_name: 'Zed',
    music_genre: 'Rock, Pop',
    music_record_label: 'Atlantic, Rhino',
    music_studio: 'Reflection Sound Studios',
    music_producer: 'Don Dixon',
    music_songs_list: ['Morningside, The Arrow'],
  })
  const jazz = makeMusic({
    id: 2,
    title: { rendered: 'Blue Hours' },
    content: { rendered: '<p>about dogs</p>', protected: false },
    music_artist_name: 'Abba',
    music_genre: 'Jazz',
    music_record_label: 'Verve',
    music_studio: 'Fidelitorium Recordings',
  })
  const film = makeAudioPost({
    id: 3,
    title: { rendered: 'Observe and Report' },
    content: { rendered: '<p>a film</p>', protected: false },
    audio_director: 'Jody Hill',
    audio_genre: 'Comedy',
    audio_studios: ['Fidelitorium Recordings'],
  })
  const untyped = makeMedia({ id: 4, title: { rendered: 'Loose Ends' } })
  const projects = [rock, jazz, film, untyped]
  const ids = (filters: Parameters<typeof filterMediaProjects>[1]) =>
    filterMediaProjects(projects, filters).map(project => project.id)

  it('returns every project when no filter is set', () => {
    expect(ids({})).toEqual([1, 2, 3, 4])
    expect(ids({ search: '   ', artist: '' })).toEqual([1, 2, 3, 4])
  })

  it('artist removes every project that is not by that artist, including other types', () => {
    expect(ids({ artist: 'Zed' })).toEqual([1])
  })

  it('genre matches one value of a combined genre, and a film genre', () => {
    expect(ids({ genre: 'Pop' })).toEqual([1])
    expect(ids({ genre: 'Comedy' })).toEqual([3])
  })

  it('record label matches one value of a combined label', () => {
    expect(ids({ recordLabel: 'Rhino' })).toEqual([1])
  })

  it('studio matches music and audio post projects that used it', () => {
    expect(ids({ studio: 'Fidelitorium Recordings' })).toEqual([2, 3])
    expect(ids({ studio: 'Reflection Sound Studios' })).toEqual([1])
  })

  it('matches select values without regard to case', () => {
    expect(ids({ genre: 'jazz' })).toEqual([2])
  })

  it('requires a project to match every filter that is set', () => {
    expect(ids({ studio: 'Fidelitorium Recordings', genre: 'Jazz' })).toEqual([2])
    expect(ids({ studio: 'Fidelitorium Recordings', artist: 'Zed' })).toEqual([])
  })

  it('search finds a title typed with a plain apostrophe or its curly form', () => {
    expect(ids({ search: "ain't nobody worryin'" })).toEqual([1])
    expect(ids({ search: 'Ain\u2019t' })).toEqual([1])
  })

  it('search reads the description as text, not as HTML', () => {
    expect(ids({ search: 'cats' })).toEqual([1])
    expect(ids({ search: 'strong' })).toEqual([])
    expect(ids({ search: '<p>' })).toEqual([])
  })

  it('search covers artist, genre, label, studio, producer, songs and director', () => {
    expect(ids({ search: 'abba' })).toEqual([2])
    expect(ids({ search: 'comedy' })).toEqual([3])
    expect(ids({ search: 'rhino' })).toEqual([1])
    expect(ids({ search: 'reflection' })).toEqual([1])
    expect(ids({ search: 'don dixon' })).toEqual([1])
    expect(ids({ search: 'morningside' })).toEqual([1])
    expect(ids({ search: 'jody hill' })).toEqual([3])
  })

  it('search applies to projects with no type', () => {
    expect(ids({ search: 'loose' })).toEqual([4])
    expect(ids({ search: 'jazz' })).toEqual([2])
  })

  it('returns an empty list when nothing matches', () => {
    expect(ids({ search: 'reptiles' })).toEqual([])
  })
})

describe('validateProjectData', () => {
  it('flags missing project_type', () => {
    const warnings = validateProjectData(makeMedia({ project_type: null }))
    expect(warnings).toContain('Missing project type')
  })

  it('flags missing artist for music', () => {
    const project = makeMusic({ music_artist_name: null })
    expect(validateProjectData(project)).toContain('Missing artist name for music project')
  })

  it('flags missing director for audio post', () => {
    const project = makeAudioPost({ audio_director: null })
    expect(validateProjectData(project)).toContain(
      'Missing director for audio post production project'
    )
  })

  it('returns no warnings for a complete music project', () => {
    expect(validateProjectData(makeMusic())).toEqual([])
  })
})

describe('getMediaProjectDate', () => {
  it('prefers the release date over the publish date', () => {
    expect(getMediaProjectDate(makeMusic({ music_release_date: '2006-10-24' }))).toBe('2006-10-24')
    expect(getMediaProjectDate(makeAudioPost({ audio_release_date: '2010-02-03' }))).toBe(
      '2010-02-03'
    )
  })

  it('falls back to the publish date when there is no release date', () => {
    expect(getMediaProjectDate(makeMusic({ music_release_date: null }))).toBe('2025-01-01T00:00:00')
    expect(getMediaProjectDate(makeMedia({ project_type: null }))).toBe('2025-01-01T00:00:00')
  })
})

describe('formatMediaProjectDate', () => {
  it('formats a date-only release date without shifting the day or month', () => {
    // 1 June must stay June: UTC-midnight parsing would show May in the Americas.
    const project = makeMusic({ music_release_date: '2014-06-01' })
    expect(formatMediaProjectDate(project)).toBe('June 2014')
    expect(formatMediaProjectDate(project, 'short')).toBe('Jun 2014')
    expect(parseCalendarDate('2006-10-24').getDate()).toBe(24)
  })

  it('formats the WordPress publish date when that is all there is', () => {
    const project = makeMedia({ date: '2026-09-27 23:44:10' })
    expect(formatMediaProjectDate(project)).toBe('September 2026')
  })
})

describe('sortMediaProjectsForList', () => {
  it('orders every project newest release first, whatever its type', () => {
    const projects: MediaProject[] = [
      makeMedia({ id: 1, date: '2020-01-01T00:00:00' }),
      makeAudioPost({ id: 2, audio_release_date: '2012-01-01' }),
      makeMusic({ id: 3, music_release_date: '2008-10-31' }),
      makeMusic({ id: 4, music_release_date: '2014-06-01', date: '2000-01-01T00:00:00' }),
      makeAudioPost({ id: 5, audio_release_date: '2018-01-01' }),
      makeMedia({ id: 6, date: '2022-01-01T00:00:00' }),
    ]
    expect(sortMediaProjectsForList(projects).map(p => p.id)).toEqual([6, 1, 5, 4, 2, 3])
  })

  it('keeps projects with the same date in the order they arrived', () => {
    const projects = [
      makeMusic({ id: 1, music_release_date: '2009-01-01' }),
      makeMusic({ id: 2, music_release_date: '2009-01-01' }),
      makeMusic({ id: 3, music_release_date: '2009-01-01' }),
    ]
    expect(sortMediaProjectsForList(projects).map(p => p.id)).toEqual([1, 2, 3])
  })

  it('does not mutate its input', () => {
    const projects = [makeMusic({ id: 1 }), makeAudioPost({ id: 2 })]
    sortMediaProjectsForList(projects)
    expect(projects.map(p => p.id)).toEqual([1, 2])
  })
})

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { makeMediaProject, makeSkill, queryResult } from '../test/fixtures'
import type { MediaProject } from '../types/wordpress'
import { getProjectCounts, separateProjectsByType } from '../utils/mediaProjectUtils'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

// The card has its own tests; a stub keeps these focused on filtering.
vi.mock('../components/MediaProjectCard', () => ({
  default: ({ project }: { project: MediaProject }) => (
    <div data-testid='media-card'>{project.title.rendered}</div>
  ),
}))

const useMediaProjectsWithSeparation = vi.fn()
const useMediaProjectFilters = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useMediaProjectsWithSeparation: (...args: unknown[]) => useMediaProjectsWithSeparation(...args),
  useMediaProjectFilters: (...args: unknown[]) => useMediaProjectFilters(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import EnhancedMediaPage from './EnhancedMediaPage'

const projects: MediaProject[] = [
  makeMediaProject({
    id: 1,
    title: { rendered: 'Old Rock Album' },
    project_type: 'Music',
    music_artist_name: 'Zed',
    music_genre: 'Rock',
    music_release_date: '2015-01-01',
  }),
  makeMediaProject({
    id: 2,
    title: { rendered: 'New Jazz Album' },
    project_type: 'Music',
    music_artist_name: 'Abba',
    music_genre: 'Jazz',
    music_release_date: '2023-01-01',
  }),
  makeMediaProject({
    id: 3,
    title: { rendered: 'Short Film' },
    project_type: 'Audio_Post_Production',
    audio_director: 'Kubrick',
    audio_studios: ['Skywalker'],
    audio_genre: 'Documentary',
    audio_release_date: '2020-01-01',
  }),
]

const separated = (all: MediaProject[]) => ({
  all,
  ...separateProjectsByType(all),
  counts: getProjectCounts(all),
})

const availableFilters = {
  musicFilters: { artists: ['Abba', 'Zed'], genres: ['Jazz', 'Rock'], recordLabels: [] },
  audioPostFilters: { directors: ['Kubrick'], studios: ['Skywalker'], genres: ['Documentary'] },
}

const cardTitles = () => screen.queryAllByTestId('media-card').map(card => card.textContent)

const selectWithOption = (optionName: string) =>
  screen.getByRole('option', { name: optionName }).closest('select') as HTMLSelectElement

describe('EnhancedMediaPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useMediaProjectsWithSeparation.mockReturnValue(queryResult({ data: separated(projects) }))
    useMediaProjectFilters.mockReturnValue(availableFilters)
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('shows a loading message and no filters while projects load', () => {
    useMediaProjectsWithSeparation.mockReturnValue(queryResult({ isLoading: true }))

    render(<EnhancedMediaPage />)

    expect(screen.getByText('Loading media projects...')).toBeInTheDocument()
    expect(screen.queryByText('Filter Projects')).not.toBeInTheDocument()
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('shows the error and hides the project UI when the request fails', () => {
    useMediaProjectsWithSeparation.mockReturnValue(
      queryResult({ error: new Error('HTTP 502: Bad Gateway') })
    )

    render(<EnhancedMediaPage />)

    expect(
      screen.getByText('Error loading media projects: HTTP 502: Bad Gateway')
    ).toBeInTheDocument()
    expect(screen.queryByText('Filter Projects')).not.toBeInTheDocument()
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('shows an empty state when WordPress has no media projects', () => {
    useMediaProjectsWithSeparation.mockReturnValue(queryResult({ data: separated([]) }))

    render(<EnhancedMediaPage />)

    expect(screen.getByRole('heading', { name: 'No Media Projects Found' })).toBeInTheDocument()
  })

  it('lists music by release date (newest first), then audio post projects', () => {
    render(<EnhancedMediaPage />)

    expect(cardTitles()).toEqual(['New Jazz Album', 'Old Rock Album', 'Short Film'])
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('narrows both project types as the visitor searches', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'jazz' },
    })

    expect(cardTitles()).toEqual(['New Jazz Album'])
    expect(screen.getByText('1 active')).toBeInTheDocument()
  })

  it('filters music projects by artist without hiding audio post projects', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(selectWithOption('All Artists'), { target: { value: 'Zed' } })

    expect(cardTitles()).toEqual(['Old Rock Album', 'Short Film'])
  })

  it('filters audio post projects by director without hiding music projects', () => {
    useMediaProjectsWithSeparation.mockReturnValue(
      queryResult({
        data: separated([
          ...projects,
          makeMediaProject({
            id: 4,
            title: { rendered: 'Other Film' },
            project_type: 'Audio_Post_Production',
            audio_director: 'Lynch',
            audio_release_date: '2021-01-01',
          }),
        ]),
      })
    )
    render(<EnhancedMediaPage />)

    fireEvent.change(selectWithOption('All Directors'), { target: { value: 'Kubrick' } })

    expect(cardTitles()).toEqual(['New Jazz Album', 'Old Rock Album', 'Short Film'])
  })

  it('Clear All restores the full list', () => {
    render(<EnhancedMediaPage />)
    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'jazz' },
    })
    expect(cardTitles()).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(cardTitles()).toHaveLength(3)
    expect(screen.queryByText(/active$/)).not.toBeInTheDocument()
  })

  it('switching to the Music tab shows only music and narrows the filter bar to match', () => {
    render(<EnhancedMediaPage />)

    fireEvent.click(screen.getByRole('button', { name: /music projects/i }))

    expect(cardTitles()).toEqual(['New Jazz Album', 'Old Rock Album'])
    expect(screen.getByRole('button', { name: /music projects/i })).toHaveClass('tab-active')
    expect(screen.getByRole('option', { name: 'All Artists' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'All Directors' })).not.toBeInTheDocument()
  })

  it('switching to the Audio Post tab shows only audio post projects', () => {
    render(<EnhancedMediaPage />)

    fireEvent.click(screen.getByRole('button', { name: /audio post production/i }))

    expect(cardTitles()).toEqual(['Short Film'])
    expect(screen.queryByRole('option', { name: 'All Artists' })).not.toBeInTheDocument()
  })

  it('returning to the All tab brings every project back', () => {
    render(<EnhancedMediaPage />)
    fireEvent.click(screen.getByRole('button', { name: /music projects/i }))

    fireEvent.click(screen.getByRole('button', { name: /all projects/i }))

    expect(cardTitles()).toHaveLength(3)
    expect(screen.getByRole('button', { name: /all projects/i })).toHaveClass('tab-active')
  })

  it('keeps tab counts in step with the active search', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'album' },
    })

    expect(
      within(screen.getByRole('button', { name: /music projects/i })).getByText('2')
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('button', { name: /audio post production/i })).getByText('0')
    ).toBeInTheDocument()
  })

  it('summarizes the skills used across projects, de-duplicated', () => {
    const proTools = makeSkill({ id: 9, skills_type: 'Audio', skills_value: 'Pro Tools' })
    const mixing = makeSkill({ id: 10, skills_type: 'Audio', skills_value: 'Mixing' })
    useMediaProjectsWithSeparation.mockReturnValue(
      queryResult({
        data: separated([
          { ...projects[0], related_skills: [proTools, mixing] },
          { ...projects[2], related_skills: [proTools] },
        ]),
      })
    )
    useSkills.mockReturnValue(queryResult({ data: [proTools, mixing] }))

    render(<EnhancedMediaPage />)

    expect(screen.getByRole('heading', { name: 'Skills Developed' })).toBeInTheDocument()
    expect(screen.getAllByText('Pro Tools')).toHaveLength(1)
    expect(screen.getByText('Mixing')).toBeInTheDocument()
  })

  it('omits the skills summary when no project has skills', () => {
    render(<EnhancedMediaPage />)

    expect(screen.queryByRole('heading', { name: 'Skills Developed' })).not.toBeInTheDocument()
  })
})

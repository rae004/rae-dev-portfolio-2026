import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { makeMediaProject, makeSkill, queryResult } from '../test/fixtures'
import type { MediaProject } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

// The card has its own tests; a stub keeps these focused on filtering.
vi.mock('../components/MediaProjectCard', () => ({
  default: ({ project }: { project: MediaProject }) => (
    <div data-testid='media-card'>{project.title.rendered}</div>
  ),
}))

const useMediaProjects = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useMediaProjects: (...args: unknown[]) => useMediaProjects(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import EnhancedMediaPage from './EnhancedMediaPage'

const projects: MediaProject[] = [
  makeMediaProject({
    id: 1,
    title: { rendered: 'Old Rock Album' },
    project_type: 'Music',
    music_artist_name: 'Zed',
    music_genre: 'Rock, Pop',
    music_studio: 'Reflection Sound Studios',
    music_release_date: '2015-01-01',
  }),
  makeMediaProject({
    id: 2,
    title: { rendered: 'New Jazz Album' },
    project_type: 'Music',
    music_artist_name: 'Abba',
    music_genre: 'Jazz',
    music_studio: 'Fidelitorium Recordings',
    music_release_date: '2023-01-01',
  }),
  makeMediaProject({
    id: 3,
    title: { rendered: 'Short Film' },
    project_type: 'Audio_Post_Production',
    audio_director: 'Kubrick',
    audio_studios: ['Fidelitorium Recordings'],
    audio_genre: 'Documentary',
    audio_release_date: '2020-01-01',
  }),
]

const cardTitles = () => screen.queryAllByTestId('media-card').map(card => card.textContent)

const selectWithOption = (optionName: string) =>
  screen.getByRole('option', { name: optionName }).closest('select') as HTMLSelectElement

const optionsOf = (allOption: string) =>
  Array.from(selectWithOption(allOption).options)
    .map(option => option.textContent)
    .slice(1)

describe('EnhancedMediaPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useMediaProjects.mockReturnValue(queryResult({ data: projects }))
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('shows a loading message and no filters while projects load', () => {
    useMediaProjects.mockReturnValue(queryResult({ isLoading: true }))

    render(<EnhancedMediaPage />)

    expect(screen.getByText('Loading media projects...')).toBeInTheDocument()
    expect(screen.queryByText('Filter Projects')).not.toBeInTheDocument()
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('shows the error and hides the project UI when the request fails', () => {
    useMediaProjects.mockReturnValue(queryResult({ error: new Error('HTTP 502: Bad Gateway') }))

    render(<EnhancedMediaPage />)

    expect(
      screen.getByText('Error loading media projects: HTTP 502: Bad Gateway')
    ).toBeInTheDocument()
    expect(screen.queryByText('Filter Projects')).not.toBeInTheDocument()
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('shows an empty state, and no filters, when WordPress has no media projects', () => {
    useMediaProjects.mockReturnValue(queryResult({ data: [] }))

    render(<EnhancedMediaPage />)

    expect(screen.getByRole('heading', { name: 'No Media Projects Found' })).toBeInTheDocument()
    expect(screen.queryByText('Filter Projects')).not.toBeInTheDocument()
  })

  it('lists every project in one list, newest release first, with no tabs', () => {
    render(<EnhancedMediaPage />)

    expect(cardTitles()).toEqual(['New Jazz Album', 'Short Film', 'Old Rock Album'])
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Showing 3 of 3 projects')
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()
  })

  it('narrows the list as the visitor searches', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'jazz' },
    })

    expect(cardTitles()).toEqual(['New Jazz Album'])
    expect(screen.getByText('1 active')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 projects')
  })

  it('filtering by artist removes every other project, the film included', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(selectWithOption('All Artists'), { target: { value: 'Zed' } })

    expect(cardTitles()).toEqual(['Old Rock Album'])
  })

  it('offers the studios of every project, and filters all types by studio', () => {
    render(<EnhancedMediaPage />)

    expect(optionsOf('All Studios')).toEqual([
      'Fidelitorium Recordings',
      'Reflection Sound Studios',
    ])

    fireEvent.change(selectWithOption('All Studios'), {
      target: { value: 'Fidelitorium Recordings' },
    })

    expect(cardTitles()).toEqual(['New Jazz Album', 'Short Film'])
  })

  it('offers each genre once, splitting combined genres, across all types', () => {
    render(<EnhancedMediaPage />)

    expect(optionsOf('All Genres')).toEqual(['Documentary', 'Jazz', 'Pop', 'Rock'])

    fireEvent.change(selectWithOption('All Genres'), { target: { value: 'Pop' } })

    expect(cardTitles()).toEqual(['Old Rock Album'])
  })

  it('combines filters: a project must match all of them', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(selectWithOption('All Studios'), {
      target: { value: 'Fidelitorium Recordings' },
    })
    fireEvent.change(selectWithOption('All Genres'), { target: { value: 'Documentary' } })

    expect(cardTitles()).toEqual(['Short Film'])
    expect(screen.getByText('2 active')).toBeInTheDocument()
  })

  it('keeps every filter option available while the list is narrowed', () => {
    render(<EnhancedMediaPage />)

    fireEvent.change(selectWithOption('All Artists'), { target: { value: 'Zed' } })

    expect(optionsOf('All Artists')).toEqual(['Abba', 'Zed'])
  })

  it('says so when nothing matches, and the reset there restores the list', () => {
    render(<EnhancedMediaPage />)
    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'reptiles' },
    })

    expect(cardTitles()).toEqual([])
    expect(screen.getByText('No projects match these filters.')).toBeInTheDocument()
    expect(screen.queryByText('No Media Projects Found')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(cardTitles()).toHaveLength(3)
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

  it('summarizes the skills used across projects, de-duplicated', () => {
    const proTools = makeSkill({ id: 9, skills_type: 'Audio', skills_value: 'Pro Tools' })
    const mixing = makeSkill({ id: 10, skills_type: 'Audio', skills_value: 'Mixing' })
    useMediaProjects.mockReturnValue(
      queryResult({
        data: [
          { ...projects[0], related_skills: [proTools, mixing] },
          { ...projects[2], related_skills: [proTools] },
        ],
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

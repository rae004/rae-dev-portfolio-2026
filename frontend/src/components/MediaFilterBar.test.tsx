import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MediaFilterBar, { type MediaFilterState } from './MediaFilterBar'
import type { UseMediaProjectFiltersResult } from '../hooks/useWordPress'

const emptyFilters: MediaFilterState = {
  projectType: 'all',
  musicArtist: '',
  musicGenre: '',
  musicRecordLabel: '',
  audioDirector: '',
  audioStudio: '',
  audioGenre: '',
  search: '',
}

const availableFilters: UseMediaProjectFiltersResult = {
  musicFilters: {
    artists: ['Abba', 'Zed'],
    genres: ['Rock'],
    recordLabels: ['Indie Co'],
  },
  audioPostFilters: {
    directors: ['Kubrick'],
    studios: ['Skywalker'],
    genres: ['Documentary'],
  },
}

const renderBar = (filters: Partial<MediaFilterState> = {}) => {
  const onFiltersChange = vi.fn()
  const state = { ...emptyFilters, ...filters }
  render(
    <MediaFilterBar
      filters={state}
      onFiltersChange={onFiltersChange}
      availableFilters={availableFilters}
    />
  )
  return { onFiltersChange, state }
}

// Find each select through its default "All …" option.
const selectWithOption = (optionName: string) =>
  screen.getByRole('option', { name: optionName }).closest('select') as HTMLSelectElement

describe('MediaFilterBar', () => {
  it.each([
    ['Search Projects', 'textbox'],
    ['Artist', 'combobox'],
    ['Music Genre', 'combobox'],
    ['Record Label', 'combobox'],
    ['Director', 'combobox'],
    ['Studio', 'combobox'],
    ['Audio Genre', 'combobox'],
  ])('gives the %s control an accessible name from its visible label', (name, role) => {
    renderBar()

    expect(screen.getByRole(role, { name })).toBeInTheDocument()
  })

  it('starts collapsed and toggles the expanded state for assistive tech', () => {
    renderBar()

    const toggle = screen.getByRole('button', { name: 'Show filters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(toggle)

    const expanded = screen.getByRole('button', { name: 'Hide filters' })
    expect(expanded).toHaveAttribute('aria-expanded', 'true')
    expect(expanded).toHaveTextContent('Hide Filters')

    fireEvent.click(expanded)
    expect(screen.getByRole('button', { name: 'Show filters' })).toBeInTheDocument()
  })

  // Collapsed must mean out of the tab order and the accessibility tree,
  // not only out of sight. jsdom does not apply `inert`, so the attribute
  // itself is what is checked here.
  it('makes the collapsed panel inert, and usable again once opened', () => {
    renderBar()

    const toggle = screen.getByRole('button', { name: 'Show filters' })
    const panel = document.getElementById(toggle.getAttribute('aria-controls') as string)
    expect(panel).not.toBeNull()
    expect(panel).toContainElement(screen.getByLabelText('Search Projects'))
    expect(panel).toHaveAttribute('inert')
    expect(panel).toHaveClass('invisible')

    fireEvent.click(toggle)
    expect(panel).not.toHaveAttribute('inert')
    expect(panel).not.toHaveClass('invisible')

    fireEvent.click(screen.getByRole('button', { name: 'Hide filters' }))
    expect(panel).toHaveAttribute('inert')
  })

  it('animates the panel only for visitors who have not asked for less motion', () => {
    renderBar()

    const toggle = screen.getByRole('button', { name: 'Show filters' })
    const panel = document.getElementById(toggle.getAttribute('aria-controls') as string)
    const transitions = Array.from(panel!.classList).filter(name =>
      /transition|duration/.test(name)
    )
    expect(transitions.length).toBeGreaterThan(0)
    for (const name of transitions) expect(name).toMatch(/^motion-safe:/)
  })

  it('hides the active badge and Clear All when no filters are set', () => {
    renderBar()

    expect(screen.queryByText(/active$/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /clear all/i })).not.toBeInTheDocument()
  })

  it('counts every active filter, including a non-default project type', () => {
    renderBar({ projectType: 'Music', search: 'live', musicGenre: 'Rock' })

    expect(screen.getByText('3 active')).toBeInTheDocument()
  })

  it('Clear All resets every filter, including project type and search', () => {
    const { onFiltersChange } = renderBar({
      projectType: 'Audio_Post_Production',
      search: 'doc',
      audioDirector: 'Kubrick',
    })

    fireEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(onFiltersChange).toHaveBeenCalledWith(emptyFilters)
  })

  it('updates only the search term as the user types', () => {
    const { onFiltersChange, state } = renderBar({ musicArtist: 'Abba' })

    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'abbey' },
    })

    expect(onFiltersChange).toHaveBeenCalledWith({ ...state, search: 'abbey' })
  })

  it('lists the available options from the loaded projects', () => {
    renderBar()

    expect(screen.getByRole('option', { name: 'Abba' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Zed' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Indie Co' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Kubrick' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Skywalker' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Documentary' })).toBeInTheDocument()
  })

  it.each([
    ['All Artists', 'musicArtist', 'Zed'],
    ['All Labels', 'musicRecordLabel', 'Indie Co'],
    ['All Directors', 'audioDirector', 'Kubrick'],
    ['All Studios', 'audioStudio', 'Skywalker'],
  ] as const)(
    'choosing from "%s" sets %s and leaves other filters alone',
    (allOption, key, value) => {
      const { onFiltersChange, state } = renderBar({ search: 'keep me' })

      fireEvent.change(selectWithOption(allOption), { target: { value } })

      expect(onFiltersChange).toHaveBeenCalledWith({ ...state, [key]: value })
    }
  )

  it('keeps the music and audio genre filters independent', () => {
    const { onFiltersChange, state } = renderBar()
    const [musicGenre, audioGenre] = screen
      .getAllByRole('option', { name: 'All Genres' })
      .map(option => option.closest('select') as HTMLSelectElement)

    fireEvent.change(musicGenre, { target: { value: 'Rock' } })
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...state, musicGenre: 'Rock' })

    fireEvent.change(audioGenre, { target: { value: 'Documentary' } })
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...state, audioGenre: 'Documentary' })
  })

  it('shows only music filters when the project type is Music', () => {
    renderBar({ projectType: 'Music' })

    expect(screen.getByRole('option', { name: 'All Artists' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'All Directors' })).not.toBeInTheDocument()
  })

  it('shows only audio post filters when the project type is Audio Post Production', () => {
    renderBar({ projectType: 'Audio_Post_Production' })

    expect(screen.getByRole('option', { name: 'All Directors' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'All Artists' })).not.toBeInTheDocument()
  })

  it('reflects the current filter values in the controls', () => {
    renderBar({ search: 'live', musicArtist: 'Zed' })

    expect(screen.getByPlaceholderText(/search by title/i)).toHaveValue('live')
    expect(selectWithOption('All Artists')).toHaveValue('Zed')
  })
})

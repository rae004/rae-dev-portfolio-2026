import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MediaFilterBar from './MediaFilterBar'
import {
  EMPTY_MEDIA_FILTERS,
  type MediaFilterOptions,
  type MediaFilterState,
} from '../utils/mediaProjectUtils'

const emptyFilters = EMPTY_MEDIA_FILTERS

const availableFilters: MediaFilterOptions = {
  artists: ['Abba', 'Zed'],
  genres: ['Comedy', 'Rock'],
  recordLabels: ['Indie Co'],
  studios: ['Reflection Sound Studios', 'Skywalker'],
}

const renderBar = (filters: Partial<MediaFilterState> = {}, defaultExpanded?: boolean) => {
  const onFiltersChange = vi.fn()
  const state = { ...emptyFilters, ...filters }
  render(
    <MediaFilterBar
      filters={state}
      onFiltersChange={onFiltersChange}
      availableFilters={availableFilters}
      defaultExpanded={defaultExpanded}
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
    ['Genre', 'combobox'],
    ['Record Label', 'combobox'],
    ['Studio', 'combobox'],
  ])('gives the %s control an accessible name from its visible label', (name, role) => {
    renderBar()

    expect(screen.getByRole(role, { name })).toBeInTheDocument()
  })

  it('has one set of filters, with no per-type controls', () => {
    renderBar()

    expect(screen.getAllByRole('combobox')).toHaveLength(4)
    expect(screen.queryByRole('combobox', { name: 'Director' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Audio Genre' })).not.toBeInTheDocument()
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

  it('can start open, for a link that arrives with filters set', () => {
    renderBar({ genre: 'Rock' }, true)

    const toggle = screen.getByRole('button', { name: 'Hide filters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const panel = document.getElementById(toggle.getAttribute('aria-controls') as string)
    expect(panel).not.toHaveAttribute('inert')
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

  it('counts every active filter', () => {
    renderBar({ search: 'live', genre: 'Rock', studio: 'Skywalker' })

    expect(screen.getByText('3 active')).toBeInTheDocument()
  })

  it('does not count a search of only spaces as active', () => {
    renderBar({ search: '   ' })

    expect(screen.queryByText(/active$/)).not.toBeInTheDocument()
  })

  it('Clear All resets every filter, including search', () => {
    const { onFiltersChange } = renderBar({ search: 'doc', artist: 'Abba', studio: 'Skywalker' })

    fireEvent.click(screen.getByRole('button', { name: /clear all/i }))

    expect(onFiltersChange).toHaveBeenCalledWith(emptyFilters)
  })

  it('updates only the search term as the user types', () => {
    const { onFiltersChange, state } = renderBar({ artist: 'Abba' })

    fireEvent.change(screen.getByPlaceholderText(/search by title/i), {
      target: { value: 'abbey' },
    })

    expect(onFiltersChange).toHaveBeenCalledWith({ ...state, search: 'abbey' })
  })

  it('lists the available options from the loaded projects', () => {
    renderBar()

    for (const name of ['Abba', 'Zed', 'Comedy', 'Rock', 'Indie Co', 'Skywalker']) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('option', { name: 'Reflection Sound Studios' })).toBeInTheDocument()
  })

  it.each([
    ['All Artists', 'artist', 'Zed'],
    ['All Genres', 'genre', 'Rock'],
    ['All Labels', 'recordLabel', 'Indie Co'],
    ['All Studios', 'studio', 'Skywalker'],
  ] as const)(
    'choosing from "%s" sets %s and leaves other filters alone',
    (allOption, key, value) => {
      const { onFiltersChange, state } = renderBar({ search: 'keep me' })

      fireEvent.change(selectWithOption(allOption), { target: { value } })

      expect(onFiltersChange).toHaveBeenCalledWith({ ...state, [key]: value })
    }
  )

  it('reflects the current filter values in the controls', () => {
    renderBar({ search: 'live', artist: 'Zed' })

    expect(screen.getByPlaceholderText(/search by title/i)).toHaveValue('live')
    expect(selectWithOption('All Artists')).toHaveValue('Zed')
  })
})

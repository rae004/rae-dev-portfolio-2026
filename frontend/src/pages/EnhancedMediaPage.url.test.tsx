import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { makeMediaProject, queryResult } from '../test/fixtures'
import type { MediaProject } from '../types/wordpress'
import { parseMediaSearch, toMediaSearch } from '../utils/mediaSearchParams'

// These tests run the page inside a real router (no router mock), to check the
// filters against a real URL: read on load, written on change, followed on
// Back / Forward.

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
    music_artist_name: 'Anthony Hamilton',
    music_genre: 'Rock, Pop',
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
]

// The same route definition as src/routes/media/index.tsx, without the lazy import.
const renderAt = (url: string) => {
  const rootRoute = createRootRoute({ component: Outlet })
  const mediaRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/media/',
    validateSearch: (search: Record<string, unknown>) => toMediaSearch(parseMediaSearch(search)),
    component: EnhancedMediaPage,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([mediaRoute]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  // The app's router is registered for types; this stand-in has the same shape at run time.
  render(<RouterProvider router={router as never} />)
  return router
}

const cardTitles = () => screen.queryAllByTestId('media-card').map(card => card.textContent)
const selectWithOption = (optionName: string) =>
  screen.getByRole('option', { name: optionName }).closest('select') as HTMLSelectElement

describe('EnhancedMediaPage in a real router', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useMediaProjects.mockReturnValue(queryResult({ data: projects }))
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('opens a shared link with its filters applied', async () => {
    renderAt('/media?artist=Anthony+Hamilton&genre=Pop')

    await waitFor(() => expect(cardTitles()).toEqual(['Old Rock Album']))
    expect(selectWithOption('All Artists')).toHaveValue('Anthony Hamilton')
    expect(selectWithOption('All Genres')).toHaveValue('Pop')
    expect(screen.getByRole('button', { name: 'Hide filters' })).toBeInTheDocument()
  })

  it('puts a chosen filter in the URL and takes it out again on Clear All', async () => {
    const router = renderAt('/media')
    await waitFor(() => expect(cardTitles()).toHaveLength(2))

    fireEvent.change(selectWithOption('All Artists'), { target: { value: 'Anthony Hamilton' } })

    await waitFor(() =>
      expect(router.state.location.search).toEqual({ artist: 'Anthony Hamilton' })
    )
    expect(router.state.location.searchStr).toBe('?artist=Anthony+Hamilton')
    expect(cardTitles()).toEqual(['Old Rock Album'])

    fireEvent.click(screen.getByRole('button', { name: /clear all/i }))

    await waitFor(() => expect(router.state.location.searchStr).toBe(''))
    expect(cardTitles()).toHaveLength(2)
  })

  it('keeps what is typed in the search box while the URL follows along', async () => {
    const router = renderAt('/media')
    await waitFor(() => expect(cardTitles()).toHaveLength(2))
    const box = screen.getByPlaceholderText(/search by title/i)

    fireEvent.change(box, { target: { value: 'new ' } })
    fireEvent.change(box, { target: { value: 'new j' } })

    await waitFor(() => expect(router.state.location.search).toEqual({ q: 'new j' }))
    expect(box).toHaveValue('new j')
    expect(cardTitles()).toEqual(['New Jazz Album'])
  })

  it('removes a filter value no project has from the URL', async () => {
    const router = renderAt('/media?artist=Renamed+Artist&genre=jazz')

    await waitFor(() => expect(router.state.location.search).toEqual({ genre: 'Jazz' }))
    expect(cardTitles()).toEqual(['New Jazz Album'])
  })

  it('follows the URL when the visitor navigates to another filtered link', async () => {
    const router = renderAt('/media?genre=Jazz')
    await waitFor(() => expect(cardTitles()).toEqual(['New Jazz Album']))

    await router.navigate({ to: '/media', search: { artist: 'Anthony Hamilton' } } as never)

    await waitFor(() => expect(cardTitles()).toEqual(['Old Rock Album']))
    expect(selectWithOption('All Genres')).toHaveValue('')
  })
})

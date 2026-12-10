import { describe, it, expect, beforeEach, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { makePhotoCollection, queryResult } from '../test/fixtures'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const usePhotoCollections = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  usePhotoCollections: (...args: unknown[]) => usePhotoCollections(...args),
}))

import PhotosPage from './PhotosPage'

const collections = [
  makePhotoCollection({ id: 1, slug: 'family', title: { rendered: 'Family' }, photo_count: 40 }),
  makePhotoCollection({ id: 2, slug: 'travel', title: { rendered: 'Travel' }, photo_count: 60 }),
  makePhotoCollection({ id: 3, slug: 'studio', title: { rendered: 'Studio' }, photo_count: 12 }),
]

const result = (state: Parameters<typeof queryResult>[0] = {}) => ({
  ...queryResult(state),
  refetch: vi.fn(),
})

// The links on the page itself, leaving out the breadcrumb trail.
const tileLinks = () =>
  screen.queryAllByRole('link').filter(link => !link.closest('[aria-label="Breadcrumb"]'))

describe('PhotosPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a Home › Photos breadcrumb with the current page unlinked', () => {
    usePhotoCollections.mockReturnValue(result({ data: collections }))

    render(<PhotosPage />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).queryByRole('link', { name: 'Photos' })).not.toBeInTheDocument()
    expect(within(trail).getByText('Photos')).toHaveAttribute('aria-current', 'page')
  })

  it('has a page heading', () => {
    usePhotoCollections.mockReturnValue(result({ data: collections }))

    render(<PhotosPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Photos' })).toBeInTheDocument()
  })

  it('shows a tile per theme, in the order WordPress gives, linking to its page', () => {
    usePhotoCollections.mockReturnValue(result({ data: collections }))

    render(<PhotosPage />)

    expect(tileLinks().map(link => link.getAttribute('href'))).toEqual([
      '/photos/family',
      '/photos/travel',
      '/photos/studio',
    ])
    expect(screen.getByRole('link', { name: /travel.*60 photos/i })).toBeInTheDocument()
  })

  it('leaves out themes that have no photos yet', () => {
    usePhotoCollections.mockReturnValue(
      result({
        data: [
          ...collections,
          makePhotoCollection({
            id: 4,
            slug: 'empty',
            title: { rendered: 'Empty' },
            photo_count: 0,
          }),
        ],
      })
    )

    render(<PhotosPage />)

    expect(screen.queryByRole('link', { name: /empty/i })).not.toBeInTheDocument()
    expect(tileLinks()).toHaveLength(3)
  })

  it('features the first theme and loads the first tiles eagerly', () => {
    usePhotoCollections.mockReturnValue(result({ data: collections }))

    const { container } = render(<PhotosPage />)

    const images = [...container.querySelectorAll('img')]
    expect(images.map(img => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'lazy'])
    expect(images[0].getAttribute('sizes')).toContain('66vw')
    expect(images[1].getAttribute('sizes')).toContain('33vw')
  })

  it('shows a labelled loading state and no empty message while loading', () => {
    usePhotoCollections.mockReturnValue(result({ isLoading: true }))

    render(<PhotosPage />)

    expect(screen.getByRole('status', { name: 'Loading photos' })).toBeInTheDocument()
    expect(screen.queryByText(/no photos yet/i)).not.toBeInTheDocument()
    expect(tileLinks()).toHaveLength(0)
  })

  it('shows the error with a retry that refetches', () => {
    const state = result({ error: new Error('HTTP 502: Bad Gateway') })
    usePhotoCollections.mockReturnValue(state)

    render(<PhotosPage />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to load photos. HTTP 502: Bad Gateway'
    )
    expect(screen.queryByText(/no photos yet/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(state.refetch).toHaveBeenCalledTimes(1)
  })

  it('shows an empty state when there are no themes', () => {
    usePhotoCollections.mockReturnValue(result({ data: [] }))

    render(<PhotosPage />)

    expect(screen.getByRole('heading', { name: 'No photos yet' })).toBeInTheDocument()
  })

  it('shows the empty state when every theme is still empty', () => {
    usePhotoCollections.mockReturnValue(result({ data: [makePhotoCollection({ photo_count: 0 })] }))

    render(<PhotosPage />)

    expect(screen.getByRole('heading', { name: 'No photos yet' })).toBeInTheDocument()
    expect(tileLinks()).toHaveLength(0)
  })
})

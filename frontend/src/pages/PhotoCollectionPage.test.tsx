import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { makePhoto, makePhotoCollection, makePhotoPage, queryResult } from '../test/fixtures'
import { useParams } from '../test/routerMock'
import { installIntersectionObserverMock } from '../test/intersectionObserverMock'
import type { PhotoPage } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

// jsdom does no layout; give the wall a width to lay its rows out in.
vi.mock('../hooks/useElementWidth', () => ({
  useElementWidth: () => [() => {}, 1000] as const,
}))

const usePhotoCollection = vi.fn()
const useCollectionPhotos = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  usePhotoCollection: (...args: unknown[]) => usePhotoCollection(...args),
  useCollectionPhotos: (...args: unknown[]) => useCollectionPhotos(...args),
}))

import PhotoCollectionPage from './PhotoCollectionPage'

const collection = makePhotoCollection({
  id: 7,
  slug: 'travel',
  title: { rendered: 'Travel' },
  photo_count: 5,
})

const photosResult = (
  pages: PhotoPage[] | undefined,
  state: {
    isLoading?: boolean
    error?: Error | null
    hasNextPage?: boolean
    isFetchingNextPage?: boolean
  } = {}
) => ({
  data: pages ? { pages } : undefined,
  isLoading: false,
  error: null,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  ...state,
})

const collectionResult = (state: Parameters<typeof queryResult>[0] = {}) => ({
  ...queryResult(state),
  refetch: vi.fn(),
})

const fivePhotos = [1, 2, 3, 4, 5].map(id => makePhoto(id))
const wallButtons = () => within(screen.getByTestId('photo-wall')).getAllByRole('button')

describe('PhotoCollectionPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useParams.mockReturnValue({ collectionSlug: 'travel' })
    usePhotoCollection.mockReturnValue(collectionResult({ data: collection }))
    useCollectionPhotos.mockReturnValue(photosResult([makePhotoPage(fivePhotos)]))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('loading the theme', () => {
    it('titles the document with the collection once loaded', () => {
      render(<PhotoCollectionPage />)
      expect(document.title).toBe('Travel | Rae Dev Portfolio')
    })

    it('looks the theme up by the slug in the URL', () => {
      render(<PhotoCollectionPage />)

      expect(usePhotoCollection).toHaveBeenCalledWith('travel')
    })

    it('asks for photos only once it knows the theme id', () => {
      usePhotoCollection.mockReturnValue(collectionResult({ isLoading: true }))
      render(<PhotoCollectionPage />)
      expect(useCollectionPhotos).toHaveBeenLastCalledWith(undefined, { firstPage: undefined })

      usePhotoCollection.mockReturnValue(collectionResult({ data: collection }))
      render(<PhotoCollectionPage />)
      expect(useCollectionPhotos).toHaveBeenLastCalledWith(7, { firstPage: undefined })
    })

    it('hands over the first page of photos when it came with the theme', () => {
      const firstPage = {
        collection_id: 7,
        page: 1,
        per_page: 40,
        total: 0,
        total_pages: 0,
        photos: [],
      }
      usePhotoCollection.mockReturnValue(
        collectionResult({ data: { ...collection, first_page: firstPage } })
      )

      render(<PhotoCollectionPage />)

      expect(useCollectionPhotos).toHaveBeenLastCalledWith(7, { firstPage })
    })

    it('shows a loading state while the theme loads', () => {
      usePhotoCollection.mockReturnValue(collectionResult({ isLoading: true }))

      render(<PhotoCollectionPage />)

      expect(screen.getByRole('status')).toHaveTextContent('Loading photos...')
      expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    })

    it('says so, with a way back, when no theme has that slug', () => {
      usePhotoCollection.mockReturnValue(collectionResult({ data: null }))

      render(<PhotoCollectionPage />)

      expect(screen.getByRole('alert')).toHaveTextContent(/could not be found/i)
      expect(
        within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByText('Not found')
      ).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('link', { name: 'Back to Photos' })).toHaveAttribute(
        'href',
        '/photos'
      )
      expect(screen.queryByTestId('photo-wall')).not.toBeInTheDocument()
    })

    it('shows the error with a retry and a way back when the theme fails to load', () => {
      const state = collectionResult({ error: new Error('HTTP 500') })
      usePhotoCollection.mockReturnValue(state)

      render(<PhotoCollectionPage />)

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Unable to load this collection. HTTP 500'
      )
      fireEvent.click(screen.getByRole('button', { name: /try again/i }))
      expect(state.refetch).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('link', { name: 'Back to Photos' })).toBeInTheDocument()
    })
  })

  describe('the theme page', () => {
    it('shows the decoded title, the photo count and a breadcrumb', () => {
      usePhotoCollection.mockReturnValue(
        collectionResult({
          data: { ...collection, title: { rendered: 'Friends &amp; Family' } },
        })
      )

      render(<PhotoCollectionPage />)

      expect(
        screen.getByRole('heading', { level: 1, name: 'Friends & Family' })
      ).toBeInTheDocument()
      expect(screen.getByText('5 photos')).toBeInTheDocument()
      const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
      expect(within(breadcrumb).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
      expect(within(breadcrumb).getByRole('link', { name: 'Photos' })).toHaveAttribute(
        'href',
        '/photos'
      )
    })

    it('shows every loaded photo on the wall', () => {
      render(<PhotoCollectionPage />)

      expect(wallButtons()).toHaveLength(5)
    })

    it('joins the photos of every loaded page, in order', () => {
      useCollectionPhotos.mockReturnValue(
        photosResult([
          makePhotoPage([makePhoto(1), makePhoto(2)], { total: 4, total_pages: 2 }),
          makePhotoPage([makePhoto(3), makePhoto(4)], { page: 2, total: 4, total_pages: 2 }),
        ])
      )

      render(<PhotoCollectionPage />)

      expect(wallButtons().map(button => button.querySelector('img')?.alt)).toEqual([
        'Photo 1',
        'Photo 2',
        'Photo 3',
        'Photo 4',
      ])
    })

    it('shows a loading state while the first photos load, under the title', () => {
      useCollectionPhotos.mockReturnValue(photosResult(undefined, { isLoading: true }))

      render(<PhotoCollectionPage />)

      expect(screen.getByRole('heading', { level: 1, name: 'Travel' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Loading photos...')
      // Before the first page arrives the count comes from the theme itself.
      expect(screen.getByText('5 photos')).toBeInTheDocument()
    })

    it('says a theme has no photos yet rather than showing an empty wall', () => {
      useCollectionPhotos.mockReturnValue(photosResult([makePhotoPage([])]))

      render(<PhotoCollectionPage />)

      expect(screen.getByText(/no photos in this collection yet/i)).toBeInTheDocument()
      expect(screen.queryByTestId('photo-wall')).not.toBeInTheDocument()
    })

    it('shows the error with a retry when the photos fail to load', () => {
      const state = photosResult(undefined, { error: new Error('HTTP 502') })
      useCollectionPhotos.mockReturnValue(state)

      render(<PhotoCollectionPage />)

      expect(screen.getByRole('alert')).toHaveTextContent('Unable to load these photos. HTTP 502')
      fireEvent.click(screen.getByRole('button', { name: /try again/i }))
      expect(state.refetch).toHaveBeenCalledTimes(1)
    })

    it('always offers a way back to the themes', () => {
      render(<PhotoCollectionPage />)

      expect(screen.getByRole('link', { name: 'Back to Photos' })).toHaveAttribute(
        'href',
        '/photos'
      )
    })
  })

  describe('loading more', () => {
    const firstOfTwoPages = () =>
      photosResult([makePhotoPage(fivePhotos, { total: 80, total_pages: 2 })], {
        hasNextPage: true,
      })

    it('offers no load-more control when everything is loaded', () => {
      render(<PhotoCollectionPage />)

      expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument()
    })

    it('says how many are showing and loads more from the button', () => {
      const state = firstOfTwoPages()
      useCollectionPhotos.mockReturnValue(state)

      render(<PhotoCollectionPage />)

      expect(screen.getByText('Showing 5 of 80')).toBeInTheDocument()
      // The count under the title is the theme's total, not what is loaded.
      expect(screen.getByText('80 photos')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Load more photos' }))
      expect(state.fetchNextPage).toHaveBeenCalledTimes(1)
    })

    it('loads more automatically as the end of the wall approaches the viewport', () => {
      const io = installIntersectionObserverMock()
      const state = firstOfTwoPages()
      useCollectionPhotos.mockReturnValue(state)
      render(<PhotoCollectionPage />)
      expect(state.fetchNextPage).not.toHaveBeenCalled()

      act(() => io.intersectAll())

      expect(state.fetchNextPage).toHaveBeenCalledTimes(1)
      // It watches from well below the fold, so the page arrives early.
      expect(io.options).toContainEqual({ rootMargin: '0px 0px 800px 0px' })
    })

    it('does not ask again while a page is already on its way', () => {
      const io = installIntersectionObserverMock()
      const state = photosResult([makePhotoPage(fivePhotos, { total: 80, total_pages: 2 })], {
        hasNextPage: true,
        isFetchingNextPage: true,
      })
      useCollectionPhotos.mockReturnValue(state)
      render(<PhotoCollectionPage />)

      act(() => io.intersectAll())

      const button = screen.getByRole('button', { name: 'Loading more photos...' })
      expect(button).toBeDisabled()
      expect(state.fetchNextPage).not.toHaveBeenCalled()
    })

    it('stops watching for the end of the wall once everything is loaded', () => {
      const io = installIntersectionObserverMock()
      useCollectionPhotos.mockReturnValue(firstOfTwoPages())
      const { rerender } = render(<PhotoCollectionPage />)
      const watching = () => io.options.filter(o => o?.rootMargin === '0px 0px 800px 0px')
      expect(watching().length).toBeGreaterThan(0)
      const sentinelsBefore = io.observed.filter(el => el.getAttribute('aria-hidden') === 'true')
      expect(sentinelsBefore).toHaveLength(1)

      useCollectionPhotos.mockReturnValue(photosResult([makePhotoPage(fivePhotos)]))
      rerender(<PhotoCollectionPage />)

      expect(io.observed.filter(el => el.getAttribute('aria-hidden') === 'true')).toHaveLength(0)
    })

    it('still works from the button where IntersectionObserver does not exist', () => {
      vi.stubGlobal('IntersectionObserver', undefined)
      const state = firstOfTwoPages()
      useCollectionPhotos.mockReturnValue(state)

      render(<PhotoCollectionPage />)
      expect(state.fetchNextPage).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Load more photos' }))
      expect(state.fetchNextPage).toHaveBeenCalledTimes(1)
    })

    it('keeps the wall and offers a retry when a later page fails', () => {
      const state = photosResult([makePhotoPage(fivePhotos, { total: 80, total_pages: 2 })], {
        hasNextPage: true,
        error: new Error('HTTP 502'),
      })
      useCollectionPhotos.mockReturnValue(state)

      render(<PhotoCollectionPage />)

      expect(wallButtons()).toHaveLength(5)
      expect(screen.getByRole('alert')).toHaveTextContent(/some photos could not be loaded/i)
      fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: /try again/i }))
      expect(state.fetchNextPage).toHaveBeenCalledTimes(1)
    })
  })

  describe('the lightbox', () => {
    it('is closed until a photo is activated', () => {
      render(<PhotoCollectionPage />)

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('opens on the activated photo, numbered against the whole theme', () => {
      useCollectionPhotos.mockReturnValue(
        photosResult([makePhotoPage(fivePhotos, { total: 80, total_pages: 2 })], {
          hasNextPage: true,
        })
      )
      render(<PhotoCollectionPage />)

      fireEvent.click(wallButtons()[2])

      const dialog = screen.getByRole('dialog', { name: 'Image 3 of 80' })
      expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'Photo 3')
    })

    it('shows a rendition sized for the screen rather than always the largest', () => {
      vi.stubGlobal('innerWidth', 1280)
      vi.stubGlobal('devicePixelRatio', 1)
      render(<PhotoCollectionPage />)

      fireEvent.click(wallButtons()[0])

      // 1280px wide at 1x: the 1536px rendition, not the 2560px one.
      expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute(
        'src',
        'https://cdn.test/photo-1-1536.jpg'
      )
    })

    it('names a photo without alt text by theme and position', () => {
      useCollectionPhotos.mockReturnValue(
        photosResult([makePhotoPage([makePhoto(1), makePhoto(2, { alt: '' })])])
      )
      render(<PhotoCollectionPage />)

      fireEvent.click(wallButtons()[1])

      expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute(
        'alt',
        'Travel, photo 2 of 2'
      )
    })

    it('steps through the photos and never shows a caption', () => {
      render(<PhotoCollectionPage />)
      fireEvent.click(wallButtons()[0])

      fireEvent.click(screen.getByRole('button', { name: 'Next image' }))

      const dialog = screen.getByRole('dialog', { name: 'Image 2 of 5' })
      expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'Photo 2')
      expect(dialog.querySelector('p')).toBeNull()
    })

    it('closes on Escape and returns focus to the photo that opened it', () => {
      render(<PhotoCollectionPage />)
      const third = wallButtons()[2]
      fireEvent.click(third)
      expect(screen.getByRole('button', { name: 'Close image viewer' })).toHaveFocus()

      fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(third).toHaveFocus()
    })

    it('fetches the next page as the viewer nears the end of what is loaded', () => {
      const state = photosResult([makePhotoPage(fivePhotos, { total: 80, total_pages: 2 })], {
        hasNextPage: true,
      })
      useCollectionPhotos.mockReturnValue(state)
      render(<PhotoCollectionPage />)

      // Opening on the last loaded photo is within reach of the end.
      fireEvent.click(wallButtons()[4])

      expect(state.fetchNextPage).toHaveBeenCalled()
      // It waits on the next page instead of wrapping back to the first photo.
      expect(screen.getByRole('button', { name: 'Next image' })).toBeDisabled()
    })

    it('carries on into the next page once it arrives', () => {
      useCollectionPhotos.mockReturnValue(
        photosResult([makePhotoPage(fivePhotos, { total: 7, total_pages: 2 })], {
          hasNextPage: true,
        })
      )
      const { rerender } = render(<PhotoCollectionPage />)
      fireEvent.click(wallButtons()[4])

      useCollectionPhotos.mockReturnValue(
        photosResult([
          makePhotoPage(fivePhotos, { total: 7, total_pages: 2 }),
          makePhotoPage([makePhoto(6), makePhoto(7)], { page: 2, total: 7, total_pages: 2 }),
        ])
      )
      rerender(<PhotoCollectionPage />)
      fireEvent.click(screen.getByRole('button', { name: 'Next image' }))

      expect(screen.getByRole('dialog', { name: 'Image 6 of 7' })).toBeInTheDocument()
    })
  })
})

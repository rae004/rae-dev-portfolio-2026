import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { makePhoto, makePhotoCollection } from '../../test/fixtures'

vi.mock('@tanstack/react-router', () => import('../../test/routerMock'))

import CollectionTile from './CollectionTile'

describe('CollectionTile', () => {
  it('links to the theme page, named by the title and photo count', () => {
    render(<CollectionTile collection={makePhotoCollection({ slug: 'travel', photo_count: 60 })} />)

    const link = screen.getByRole('link', { name: /travel.*60 photos/i })
    expect(link).toHaveAttribute('href', '/photos/travel')
  })

  it('decodes HTML entities in the title', () => {
    render(
      <CollectionTile
        collection={makePhotoCollection({ title: { rendered: 'Friends &amp; Family' } })}
      />
    )

    expect(screen.getByText('Friends & Family')).toBeInTheDocument()
  })

  it('uses the singular for a single photo', () => {
    render(<CollectionTile collection={makePhotoCollection({ photo_count: 1 })} />)

    expect(screen.getByText('1 photo')).toBeInTheDocument()
  })

  it('shows the cover as a decorative image, so the link is not named twice', () => {
    const { container } = render(
      <CollectionTile collection={makePhotoCollection({ cover: makePhoto(5) })} />
    )

    const img = container.querySelector('img') as HTMLImageElement
    expect(img).toHaveAttribute('alt', '')
    expect(img.getAttribute('srcset')).toContain('photo-5-768.jpg 768w')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('still renders, with its name, when the theme has no cover', () => {
    const { container } = render(
      <CollectionTile collection={makePhotoCollection({ cover: null })} />
    )

    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('link', { name: /travel/i })).toBeInTheDocument()
  })

  it('loads the cover lazily unless told the tile is in the first screen', () => {
    const { container, rerender } = render(<CollectionTile collection={makePhotoCollection()} />)
    expect(container.querySelector('img')).toHaveAttribute('loading', 'lazy')

    rerender(<CollectionTile collection={makePhotoCollection()} eager />)
    expect(container.querySelector('img')).toHaveAttribute('loading', 'eager')
  })

  it('fetches the featured cover ahead of the other covers', () => {
    const { container, rerender } = render(
      <CollectionTile collection={makePhotoCollection()} eager />
    )
    expect(container.querySelector('img')).not.toHaveAttribute('fetchpriority')

    rerender(<CollectionTile collection={makePhotoCollection()} featured />)
    expect(container.querySelector('img')).toHaveAttribute('fetchpriority', 'high')
    expect(container.querySelector('img')).toHaveAttribute('loading', 'eager')
  })

  it('tells the browser a featured tile is displayed wider', () => {
    const { container, rerender } = render(<CollectionTile collection={makePhotoCollection()} />)
    const regular = container.querySelector('img')?.getAttribute('sizes')

    rerender(<CollectionTile collection={makePhotoCollection()} featured />)
    const featured = container.querySelector('img')?.getAttribute('sizes')

    expect(regular).toContain('33vw')
    expect(featured).toContain('66vw')
  })

  it('has a visible keyboard focus style', () => {
    render(<CollectionTile collection={makePhotoCollection()} />)

    expect(screen.getByRole('link').className).toContain('focus-visible:outline')
  })
})

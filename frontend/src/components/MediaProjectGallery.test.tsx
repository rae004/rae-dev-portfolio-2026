import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import MediaProjectGallery from './MediaProjectGallery'
import type { GalleryImage } from '../types/wordpress'

const image = (id: number, overrides: Partial<GalleryImage> = {}): GalleryImage => ({
  id,
  url: `https://cdn.example/full-${id}.jpg`,
  thumbnail_url: `https://cdn.example/thumb-${id}.jpg`,
  alt: `Image ${id}`,
  ...overrides,
})

describe('MediaProjectGallery', () => {
  it('renders nothing when there are no images', () => {
    const { container } = render(<MediaProjectGallery images={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('uses the thumbnail in the grid and the full image in the lightbox', () => {
    render(<MediaProjectGallery images={[image(1)]} />)

    const thumb = screen.getByRole('img', { name: 'Image 1' })
    expect(thumb).toHaveAttribute('src', 'https://cdn.example/thumb-1.jpg')

    fireEvent.click(thumb)
    const full = screen
      .getAllByRole('img', { name: 'Image 1' })
      .find(img => img.getAttribute('src') === 'https://cdn.example/full-1.jpg')
    expect(full).toBeDefined()
  })

  it('falls back to the full URL when no thumbnail is provided', () => {
    render(<MediaProjectGallery images={[image(2, { thumbnail_url: undefined })]} />)
    expect(screen.getByRole('img', { name: 'Image 2' })).toHaveAttribute(
      'src',
      'https://cdn.example/full-2.jpg'
    )
  })

  it('paginates according to imagesPerPage', () => {
    const images = [1, 2, 3].map(id => image(id))
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)

    expect(screen.getAllByRole('img')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /next/i }))
    expect(screen.getByRole('img', { name: 'Image 3' })).toBeInTheDocument()
  })
})

describe('MediaProjectGallery pagination', () => {
  const images = [1, 2, 3, 4, 5].map(id => image(id))
  const gridAlts = () => screen.getAllByRole('img').map(img => img.getAttribute('alt'))

  it('hides the pager when everything fits on one page', () => {
    render(<MediaProjectGallery images={images.slice(0, 2)} imagesPerPage={2} />)

    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()
    expect(screen.getByText('Showing 1-2 of 2 images')).toBeInTheDocument()
  })

  it('disables Previous on the first page and Next on the last', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)

    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Page 3' }))

    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  it('jumps straight to a numbered page and marks it as the current page', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)

    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }))

    expect(gridAlts()).toEqual(['Image 3', 'Image 4'])
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveClass('btn-primary')
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Page 1' })).not.toHaveClass('btn-primary')
    expect(screen.getByRole('button', { name: 'Page 1' })).not.toHaveAttribute('aria-current')
  })

  it('steps back with Previous', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))

    expect(gridAlts()).toEqual(['Image 1', 'Image 2'])
  })

  it('reports the visible range, clamped on a short last page', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)
    expect(screen.getByText('Showing 1-2 of 5 images')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Page 3' }))

    expect(gridAlts()).toEqual(['Image 5'])
    expect(screen.getByText('Showing 5-5 of 5 images')).toBeInTheDocument()
  })

  it('uses the given title, or a default', () => {
    const { unmount } = render(<MediaProjectGallery images={images} title='Studio Photos' />)
    expect(screen.getByRole('heading', { name: 'Studio Photos' })).toBeInTheDocument()
    unmount()

    render(<MediaProjectGallery images={images} />)
    expect(screen.getByRole('heading', { name: 'Project Gallery' })).toBeInTheDocument()
  })

  it('shows a caption on thumbnails that have one', () => {
    render(<MediaProjectGallery images={[image(1, { caption: 'Tracking day' }), image(2)]} />)

    expect(screen.getAllByText('Tracking day')).toHaveLength(1)
  })
})

describe('MediaProjectGallery thumbnails', () => {
  it('are real buttons named after their position and alt text', () => {
    render(<MediaProjectGallery images={[image(1), image(2)]} />)

    expect(screen.getByRole('button', { name: 'View image 1 of 2: Image 1' })).toHaveAttribute(
      'type',
      'button'
    )
    expect(screen.getByRole('button', { name: 'View image 2 of 2: Image 2' })).toBeInTheDocument()
  })

  it('still have a usable name when WordPress supplies no alt text', () => {
    render(<MediaProjectGallery images={[image(1, { alt: '' })]} />)

    expect(screen.getByRole('button', { name: 'View image 1 of 1' })).toBeInTheDocument()
  })

  it('number themselves across the whole gallery, not the current page', () => {
    render(<MediaProjectGallery images={[1, 2, 3].map(id => image(id))} imagesPerPage={2} />)

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    expect(screen.getByRole('button', { name: 'View image 3 of 3: Image 3' })).toBeInTheDocument()
  })
})

describe('MediaProjectGallery lightbox', () => {
  const images = [
    image(1, { caption: 'First caption' }),
    image(2),
    image(3, { caption: 'Third caption' }),
  ]

  const dialog = () => screen.getByRole('dialog')
  const queryDialog = () => screen.queryByRole('dialog')
  const lightboxImage = () => within(dialog()).getByRole('img')
  const closeButton = () => screen.getByRole('button', { name: 'Close image viewer' })
  const prevButton = () => screen.getByRole('button', { name: 'Previous image' })
  const nextButton = () => screen.getByRole('button', { name: 'Next image' })
  const thumbnail = (n: number) =>
    screen.getByRole('button', { name: new RegExp(`^View image ${n} of`) })
  const openImage = (n: number) => fireEvent.click(thumbnail(n))
  const pressKey = (key: string, init: KeyboardEventInit = {}) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init })

  it('is closed until a thumbnail is activated', () => {
    render(<MediaProjectGallery images={images} />)

    expect(queryDialog()).not.toBeInTheDocument()
  })

  it('opens as a modal dialog labelled by its position heading', () => {
    render(<MediaProjectGallery images={images} />)

    openImage(3)

    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('dialog', { name: 'Image 3 of 3' })).toBeInTheDocument()
  })

  it('opens on the chosen image with its full-size source and caption', () => {
    render(<MediaProjectGallery images={images} />)

    openImage(3)

    expect(lightboxImage()).toHaveAttribute('src', 'https://cdn.example/full-3.jpg')
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 3')
    expect(within(dialog()).getByText('Third caption')).toBeInTheDocument()
  })

  it('shows no caption block for an image without one', () => {
    render(<MediaProjectGallery images={images} />)

    openImage(2)

    expect(dialog().querySelector('p')).toBeNull()
  })

  it('steps forward and back through the images', () => {
    render(<MediaProjectGallery images={images} />)
    openImage(1)

    fireEvent.click(nextButton())
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 2')
    expect(within(dialog()).getByRole('heading', { name: 'Image 2 of 3' })).toBeInTheDocument()
    expect(within(dialog()).queryByText('First caption')).not.toBeInTheDocument()

    fireEvent.click(prevButton())
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 1')
    expect(within(dialog()).getByText('First caption')).toBeInTheDocument()
  })

  it('announces the new position to screen readers while stepping through', () => {
    render(<MediaProjectGallery images={images} />)
    openImage(1)

    expect(within(dialog()).getByRole('heading')).toHaveAttribute('aria-live', 'polite')
  })

  it('wraps from the last image to the first, and from the first to the last', () => {
    render(<MediaProjectGallery images={images} />)
    openImage(3)

    fireEvent.click(nextButton())
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 1')

    fireEvent.click(prevButton())
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 3')
  })

  it('closes from the close button', () => {
    render(<MediaProjectGallery images={images} />)
    openImage(1)

    fireEvent.click(closeButton())

    expect(queryDialog()).not.toBeInTheDocument()
    expect(screen.getAllByRole('img')).toHaveLength(3)
  })

  it('closes when the backdrop is clicked', () => {
    render(<MediaProjectGallery images={images} />)
    openImage(1)

    fireEvent.click(document.querySelector('.modal-backdrop') as HTMLElement)

    expect(queryDialog()).not.toBeInTheDocument()
  })

  it('opens the right image from a later grid page', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))

    openImage(3)

    expect(screen.getByRole('dialog', { name: 'Image 3 of 3' })).toBeInTheDocument()
    expect(lightboxImage()).toHaveAttribute('src', 'https://cdn.example/full-3.jpg')
  })

  it('walks the whole gallery, not just the current grid page', () => {
    render(<MediaProjectGallery images={images} imagesPerPage={2} />)
    openImage(2)

    fireEvent.click(nextButton())

    expect(lightboxImage()).toHaveAttribute('alt', 'Image 3')
  })

  it('shows a single-image gallery with no arrows to step with', () => {
    render(<MediaProjectGallery images={[image(7)]} />)
    openImage(1)

    expect(screen.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Previous image' })).not.toBeInTheDocument()
    expect(lightboxImage()).toHaveAttribute('alt', 'Image 7')
    expect(screen.getByRole('dialog', { name: 'Image 1 of 1' })).toBeInTheDocument()
  })

  it('leaves the lightbox to the page when it is given onSelectImage', () => {
    const onSelectImage = vi.fn()
    render(<MediaProjectGallery images={images} onSelectImage={onSelectImage} />)

    const opener = screen.getByRole('button', { name: /View image 2 of/ })
    fireEvent.click(opener)

    expect(onSelectImage).toHaveBeenCalledWith(1, opener)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reports the index in the whole list, not the page, to onSelectImage', () => {
    const onSelectImage = vi.fn()
    render(<MediaProjectGallery images={images} imagesPerPage={2} onSelectImage={onSelectImage} />)

    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    fireEvent.click(screen.getByRole('button', { name: /View image 3 of/ }))

    expect(onSelectImage).toHaveBeenCalledWith(2, expect.any(HTMLElement))
  })

  describe('keyboard and focus', () => {
    it('moves focus to the close button when it opens', () => {
      render(<MediaProjectGallery images={images} />)

      openImage(2)

      expect(closeButton()).toHaveFocus()
    })

    it('closes on Escape and returns focus to the thumbnail that opened it', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(2)

      pressKey('Escape')

      expect(queryDialog()).not.toBeInTheDocument()
      expect(thumbnail(2)).toHaveFocus()
    })

    it('returns focus to the opening thumbnail when closed with the button', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(3)
      fireEvent.click(nextButton())

      fireEvent.click(closeButton())

      // Focus goes back to where the visitor started, not to the image they ended on.
      expect(thumbnail(3)).toHaveFocus()
    })

    it('steps through images with the arrow keys, wrapping at the ends', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(1)

      pressKey('ArrowRight')
      expect(lightboxImage()).toHaveAttribute('alt', 'Image 2')

      pressKey('ArrowLeft')
      pressKey('ArrowLeft')
      expect(lightboxImage()).toHaveAttribute('alt', 'Image 3')
    })

    it('keeps Tab inside the lightbox', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(1)

      // Shift+Tab from the first control wraps to the last.
      expect(closeButton()).toHaveFocus()
      pressKey('Tab', { shiftKey: true })
      expect(nextButton()).toHaveFocus()

      // Tab from the last control wraps to the first.
      pressKey('Tab')
      expect(closeButton()).toHaveFocus()
    })

    it('leaves Tab alone between controls in the middle of the lightbox', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(1)
      prevButton().focus()

      const notPrevented = pressKey('Tab')

      // fireEvent returns false when preventDefault was called.
      expect(notPrevented).toBe(true)
      expect(prevButton()).toHaveFocus()
    })

    it('ignores other keys', () => {
      render(<MediaProjectGallery images={images} />)
      openImage(1)

      pressKey('a')

      expect(screen.getByRole('dialog', { name: 'Image 1 of 3' })).toBeInTheDocument()
    })

    it('does not react to Escape or arrow keys while closed', () => {
      render(<MediaProjectGallery images={images} />)
      thumbnail(1).focus()

      pressKey('Escape')
      pressKey('ArrowRight')

      expect(queryDialog()).not.toBeInTheDocument()
      expect(thumbnail(1)).toHaveFocus()
    })
  })
})

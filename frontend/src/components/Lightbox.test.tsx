import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import Lightbox, { type LightboxImage } from './Lightbox'

const image = (n: number, overrides: Partial<LightboxImage> = {}): LightboxImage => ({
  id: n,
  url: `https://cdn.example/full-${n}.jpg`,
  alt: `Photo ${n}`,
  ...overrides,
})

const images = (count: number) => Array.from({ length: count }, (_, i) => image(i + 1))

// A parent that owns the index, as a real caller does.
const Harness = ({
  list,
  start = 0,
  onClose = () => {},
  ...props
}: {
  list: LightboxImage[]
  start?: number
  onClose?: () => void
} & Partial<React.ComponentProps<typeof Lightbox>>) => {
  const [index, setIndex] = useState(start)
  return (
    <Lightbox images={list} index={index} onIndexChange={setIndex} onClose={onClose} {...props} />
  )
}

const shown = () => screen.getByRole('dialog').querySelector('img') as HTMLImageElement
const closeButton = () => screen.getByRole('button', { name: 'Close image viewer' })
const previousButton = () => screen.getByRole('button', { name: 'Previous image' })
const nextButton = () => screen.getByRole('button', { name: 'Next image' })
const pressKey = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init })

describe('Lightbox', () => {
  describe('what it shows', () => {
    it('is a modal dialog named after the position of the image', () => {
      render(<Harness list={images(3)} start={1} />)

      const dialog = screen.getByRole('dialog', { name: 'Image 2 of 3' })
      expect(dialog).toHaveAttribute('aria-modal', 'true')
    })

    it('shows the image at the given index with its alt text', () => {
      render(<Harness list={images(3)} start={2} />)

      expect(shown()).toHaveAttribute('src', 'https://cdn.example/full-3.jpg')
      expect(shown()).toHaveAttribute('alt', 'Photo 3')
    })

    it('announces the position politely as it changes', () => {
      render(<Harness list={images(3)} />)

      expect(screen.getByRole('heading', { name: 'Image 1 of 3' })).toHaveAttribute(
        'aria-live',
        'polite'
      )
    })

    it('renders nothing when the index points at no image', () => {
      const { container } = render(<Harness list={[]} />)

      expect(container).toBeEmptyDOMElement()
    })
  })

  describe('captions', () => {
    const withCaption = [image(1, { caption: 'Tracking day' }), image(2)]

    it('shows a caption by default', () => {
      render(<Harness list={withCaption} />)

      expect(screen.getByText('Tracking day')).toBeInTheDocument()
    })

    it('shows no caption block for an image without one', () => {
      render(<Harness list={withCaption} start={1} />)

      expect(screen.getByRole('dialog').querySelector('p')).toBeNull()
    })

    it('hides captions when asked to', () => {
      render(<Harness list={withCaption} showCaptions={false} />)

      expect(screen.queryByText('Tracking day')).not.toBeInTheDocument()
    })
  })

  describe('stepping when every image is loaded', () => {
    it('steps forward and back with the buttons', () => {
      render(<Harness list={images(3)} />)

      fireEvent.click(nextButton())
      expect(shown()).toHaveAttribute('alt', 'Photo 2')

      fireEvent.click(previousButton())
      expect(shown()).toHaveAttribute('alt', 'Photo 1')
    })

    it('wraps around at both ends', () => {
      render(<Harness list={images(3)} start={2} />)

      fireEvent.click(nextButton())
      expect(shown()).toHaveAttribute('alt', 'Photo 1')

      fireEvent.click(previousButton())
      expect(shown()).toHaveAttribute('alt', 'Photo 3')
    })

    it('steps with the arrow keys', () => {
      render(<Harness list={images(3)} />)

      pressKey('ArrowRight')
      expect(shown()).toHaveAttribute('alt', 'Photo 2')

      pressKey('ArrowLeft')
      pressKey('ArrowLeft')
      expect(shown()).toHaveAttribute('alt', 'Photo 3')
    })

    it('stays put on a single image, with no arrows to step with', () => {
      render(<Harness list={images(1)} />)

      expect(screen.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Previous image' })).not.toBeInTheDocument()
      pressKey('ArrowLeft')
      pressKey('ArrowRight')

      expect(shown()).toHaveAttribute('alt', 'Photo 1')
      // The position is not shown for one image, but the dialog keeps its name.
      expect(screen.getByRole('dialog', { name: 'Image 1 of 1' })).toBeInTheDocument()
      expect(screen.getByText('Image 1 of 1')).toHaveClass('sr-only')
    })
  })

  describe('stepping through a list that is still loading', () => {
    it('counts against the total, not just what is loaded', () => {
      render(<Harness list={images(5)} total={80} start={4} />)

      expect(screen.getByRole('dialog', { name: 'Image 5 of 80' })).toBeInTheDocument()
    })

    it('does not wrap forward from the last loaded image', () => {
      render(<Harness list={images(5)} total={80} start={4} />)

      expect(nextButton()).toBeDisabled()
      pressKey('ArrowRight')

      expect(shown()).toHaveAttribute('alt', 'Photo 5')
    })

    it('does not wrap backward from the first image to a "last" that is not loaded', () => {
      render(<Harness list={images(5)} total={80} />)

      expect(previousButton()).toBeDisabled()
      pressKey('ArrowLeft')

      expect(shown()).toHaveAttribute('alt', 'Photo 1')
    })

    it('continues once the next page arrives', () => {
      const { rerender } = render(<Harness list={images(5)} total={80} start={4} />)
      expect(nextButton()).toBeDisabled()

      rerender(<Harness list={images(10)} total={80} start={4} />)
      fireEvent.click(nextButton())

      expect(shown()).toHaveAttribute('alt', 'Photo 6')
    })

    it('asks for more shortly before the end of what is loaded', () => {
      const onNearEnd = vi.fn()
      render(<Harness list={images(10)} total={80} onNearEnd={onNearEnd} />)
      expect(onNearEnd).not.toHaveBeenCalled()

      // Photos 1-6 are far from the end; reaching photo 7 of 10 is within three.
      for (let step = 0; step < 5; step++) fireEvent.click(nextButton())
      expect(onNearEnd).not.toHaveBeenCalled()

      fireEvent.click(nextButton())
      expect(onNearEnd).toHaveBeenCalled()
    })

    it('asks straight away when opened near the end', () => {
      const onNearEnd = vi.fn()
      render(<Harness list={images(10)} total={80} start={9} onNearEnd={onNearEnd} />)

      expect(onNearEnd).toHaveBeenCalled()
    })

    it('never asks for more when everything is loaded', () => {
      const onNearEnd = vi.fn()
      render(<Harness list={images(4)} total={4} start={3} onNearEnd={onNearEnd} />)

      fireEvent.click(nextButton())

      expect(onNearEnd).not.toHaveBeenCalled()
    })

    it('treats a total smaller than the loaded list as fully loaded', () => {
      render(<Harness list={images(4)} total={2} start={3} />)

      expect(screen.getByRole('dialog', { name: 'Image 4 of 4' })).toBeInTheDocument()
      expect(nextButton()).toBeEnabled()
    })
  })

  describe('closing', () => {
    it('closes from the close button', () => {
      const onClose = vi.fn()
      render(<Harness list={images(3)} onClose={onClose} />)

      fireEvent.click(closeButton())

      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes when the backdrop is clicked', () => {
      const onClose = vi.fn()
      render(<Harness list={images(3)} onClose={onClose} />)

      fireEvent.click(document.querySelector('.modal-backdrop') as HTMLElement)

      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('closes on Escape', () => {
      const onClose = vi.fn()
      render(<Harness list={images(3)} onClose={onClose} />)

      pressKey('Escape')

      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('ignores other keys', () => {
      const onClose = vi.fn()
      render(<Harness list={images(3)} onClose={onClose} />)

      pressKey('a')

      expect(onClose).not.toHaveBeenCalled()
      expect(shown()).toHaveAttribute('alt', 'Photo 1')
    })
  })

  describe('focus', () => {
    it('moves focus to the close button when it opens', () => {
      render(<Harness list={images(3)} />)

      expect(closeButton()).toHaveFocus()
    })

    it('returns focus to the given element when it closes', () => {
      const opener = document.createElement('button')
      document.body.appendChild(opener)
      const { unmount } = render(<Harness list={images(3)} returnFocusTo={opener} />)
      expect(opener).not.toHaveFocus()

      unmount()

      expect(opener).toHaveFocus()
      opener.remove()
    })

    it('keeps Tab inside the dialog', () => {
      render(<Harness list={images(3)} />)

      pressKey('Tab', { shiftKey: true })
      expect(nextButton()).toHaveFocus()

      pressKey('Tab')
      expect(closeButton()).toHaveFocus()
    })

    it('skips disabled controls when trapping Tab', () => {
      // First image of a partly loaded list: Previous is disabled.
      render(<Harness list={images(5)} total={80} />)

      pressKey('Tab', { shiftKey: true })
      expect(nextButton()).toHaveFocus()

      pressKey('Tab')
      expect(closeButton()).toHaveFocus()
    })

    it('leaves Tab alone between controls in the middle', () => {
      render(<Harness list={images(3)} />)
      previousButton().focus()

      const notPrevented = pressKey('Tab')

      expect(notPrevented).toBe(true)
    })
  })

  describe('preloading', () => {
    const loaded: string[] = []

    beforeEach(() => {
      loaded.length = 0
      vi.stubGlobal(
        'Image',
        class {
          set src(url: string) {
            loaded.push(url)
          }
        }
      )
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('warms the next and previous images so stepping is instant', () => {
      render(<Harness list={images(5)} start={2} />)

      expect(loaded).toEqual(
        expect.arrayContaining(['https://cdn.example/full-4.jpg', 'https://cdn.example/full-2.jpg'])
      )
      expect(loaded).not.toContain('https://cdn.example/full-3.jpg')
    })

    it('preloads the new neighbours after a step', () => {
      render(<Harness list={images(5)} start={2} />)
      loaded.length = 0

      fireEvent.click(nextButton())

      expect(loaded).toContain('https://cdn.example/full-5.jpg')
    })

    it('preloads nothing for a single image', () => {
      render(<Harness list={images(1)} />)

      expect(loaded).toEqual([])
    })
  })
})

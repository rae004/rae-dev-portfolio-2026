import React, { useEffect, useId, useRef } from 'react'
import { ChevronLeft, ChevronRight, CloseIcon } from './icons'

export interface LightboxImage {
  id: number | string
  url: string
  alt: string
  caption?: string
}

interface LightboxProps {
  /** The images loaded so far. May be fewer than `total` when the list is paged. */
  images: LightboxImage[]
  /** Index into `images` of the one being shown. */
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
  /**
   * How many images exist in all, when `images` is only the pages loaded so
   * far. Defaults to `images.length`.
   */
  total?: number
  /**
   * Called when the viewer is within a few images of the end of what is
   * loaded and more exist, so the owner can fetch the next page.
   */
  onNearEnd?: () => void
  /** Show each image's caption under it. On by default. */
  showCaptions?: boolean
  /** Element to return keyboard focus to when the lightbox closes. */
  returnFocusTo?: HTMLElement | null
}

// Ask for more this many images before the end of what is loaded.
const NEAR_END_THRESHOLD = 3

/**
 * A modal image viewer: one image at a time, with previous/next and close.
 *
 * Keyboard: Escape closes, the left and right arrows step, and Tab stays
 * inside the dialog. Focus moves to the close button on open and back to
 * `returnFocusTo` on close. The position heading is a live region, so a
 * screen reader announces "Image 4 of 80" as the visitor steps through.
 *
 * Stepping wraps around once every image is loaded. While more remain to be
 * fetched it does not wrap: "next" on the last loaded image waits for the
 * next page instead of jumping back to the first.
 */
const Lightbox: React.FC<LightboxProps> = ({
  images,
  index,
  onIndexChange,
  onClose,
  total,
  onNearEnd,
  showCaptions = true,
  returnFocusTo = null,
}) => {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)

  const count = images.length
  const totalCount = Math.max(total ?? count, count)
  const allLoaded = count >= totalCount
  const hasSeveral = totalCount > 1
  const image = images[index]

  const canGoPrevious = count > 0 && (index > 0 || allLoaded)
  const canGoNext = count > 0 && (index < count - 1 || allLoaded)

  // Move keyboard focus into the dialog when it opens.
  useEffect(() => {
    closeButtonRef.current?.focus()
  }, [])

  // ...and hand it back when the dialog goes away. Read through a ref so the
  // cleanup sees the element current at close time, not at open time.
  const returnFocusRef = useRef(returnFocusTo)
  useEffect(() => {
    returnFocusRef.current = returnFocusTo
  }, [returnFocusTo])
  useEffect(() => {
    return () => {
      returnFocusRef.current?.focus()
    }
  }, [])

  // Fetch the next page shortly before the viewer reaches the end of it.
  useEffect(() => {
    if (!allLoaded && index >= count - 1 - NEAR_END_THRESHOLD) {
      onNearEnd?.()
    }
  }, [allLoaded, count, index, onNearEnd])

  // Warm the browser cache for the neighbours so stepping feels instant.
  const previousUrl = count > 1 ? images[(index - 1 + count) % count]?.url : undefined
  const nextUrl = count > 1 ? images[(index + 1) % count]?.url : undefined
  useEffect(() => {
    for (const url of [nextUrl, previousUrl]) {
      if (url) {
        new Image().src = url
      }
    }
  }, [nextUrl, previousUrl])

  const goPrevious = () => {
    if (!canGoPrevious) return
    onIndexChange(index > 0 ? index - 1 : count - 1)
  }

  const goNext = () => {
    if (!canGoNext) return
    onIndexChange(index < count - 1 ? index + 1 : 0)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      goPrevious()
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      goNext()
    } else if (event.key === 'Tab') {
      // Keep Tab inside the dialog while it covers the page.
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (!focusable || focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  if (!image) {
    return null
  }

  return (
    <div className='modal modal-open' onKeyDown={handleKeyDown}>
      <div
        ref={dialogRef}
        role='dialog'
        aria-modal='true'
        aria-labelledby={titleId}
        // A column: the header and caption take what they need and the image
        // area takes the rest, so the whole photo fits without scrolling
        // inside the dialog.
        className='modal-box flex flex-col max-w-6xl w-full h-full max-h-screen p-4'
      >
        <div className='flex shrink-0 justify-between items-center mb-4'>
          {/* aria-live announces the new position as the visitor steps through */}
          {/* A lone image has no position to show, but the dialog still needs its name */}
          <h3
            id={titleId}
            className={`text-lg font-semibold ${hasSeveral ? '' : 'sr-only'}`}
            aria-live='polite'
          >
            Image {index + 1} of {totalCount}
          </h3>
          <button
            ref={closeButtonRef}
            type='button'
            className='btn btn-sm btn-circle ml-auto'
            onClick={onClose}
            aria-label='Close image viewer'
          >
            <CloseIcon size='sm' />
          </button>
        </div>

        <div className='relative flex flex-1 min-h-0 justify-center items-center'>
          {hasSeveral && (
            <button
              type='button'
              className='btn btn-circle btn-primary absolute left-4 z-10'
              onClick={goPrevious}
              disabled={!canGoPrevious}
              aria-label='Previous image'
            >
              <ChevronLeft size='md' />
            </button>
          )}

          <img src={image.url} alt={image.alt} className='max-w-full max-h-full object-contain' />

          {hasSeveral && (
            <button
              type='button'
              className='btn btn-circle btn-primary absolute right-4 z-10'
              onClick={goNext}
              disabled={!canGoNext}
              aria-label='Next image'
            >
              <ChevronRight size='md' />
            </button>
          )}
        </div>

        {showCaptions && image.caption && (
          <div className='mt-4 shrink-0 text-center'>
            <p className='text-base-content/80'>{image.caption}</p>
          </div>
        )}
      </div>
      <div className='modal-backdrop' onClick={onClose}></div>
    </div>
  )
}

export default Lightbox

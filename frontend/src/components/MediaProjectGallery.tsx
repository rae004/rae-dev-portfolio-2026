import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CloseIcon, SearchIcon } from './icons'
import type { GalleryImage } from '../types/wordpress'

interface MediaProjectGalleryProps {
  images: GalleryImage[]
  title?: string
  imagesPerPage?: number
}

const MediaProjectGallery: React.FC<MediaProjectGalleryProps> = ({
  images,
  title = 'Project Gallery',
  imagesPerPage = 6,
}) => {
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedImage, setSelectedImage] = useState<number | null>(null)

  const totalPages = Math.ceil(images.length / imagesPerPage)
  const startIndex = (currentPage - 1) * imagesPerPage
  const currentImages = images.slice(startIndex, startIndex + imagesPerPage)

  const lightboxTitleId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)
  // The thumbnail that opened the lightbox, so focus can return to it on close
  const triggerRef = useRef<HTMLElement | null>(null)

  const isLightboxOpen = selectedImage !== null

  // Move keyboard focus into the lightbox when it opens
  useEffect(() => {
    if (isLightboxOpen) {
      closeButtonRef.current?.focus()
    }
  }, [isLightboxOpen])

  const openLightbox = (index: number, trigger: HTMLElement) => {
    triggerRef.current = trigger
    setSelectedImage(startIndex + index)
  }

  const closeLightbox = () => {
    setSelectedImage(null)
    triggerRef.current?.focus()
    triggerRef.current = null
  }

  const navigateLightbox = (direction: 'prev' | 'next') => {
    if (selectedImage === null) return

    if (direction === 'prev') {
      setSelectedImage(selectedImage > 0 ? selectedImage - 1 : images.length - 1)
    } else {
      setSelectedImage(selectedImage < images.length - 1 ? selectedImage + 1 : 0)
    }
  }

  const handleLightboxKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeLightbox()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      navigateLightbox('prev')
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      navigateLightbox('next')
    } else if (event.key === 'Tab') {
      // Keep Tab inside the lightbox while it covers the page
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button')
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

  if (images.length === 0) {
    return null
  }

  return (
    <div className='card bg-base-100 shadow-xl'>
      <div className='card-body'>
        <h2 className='card-title text-2xl mb-4'>{title}</h2>
        <div className='divider'></div>

        {/* Gallery Grid */}
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6'>
          {currentImages.map((image, index) => (
            <button
              key={image.id}
              type='button'
              className='block w-full p-0 cursor-pointer group relative overflow-hidden rounded-lg aspect-square focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
              onClick={event => openLightbox(index, event.currentTarget)}
              aria-label={`View image ${startIndex + index + 1} of ${images.length}${image.alt ? `: ${image.alt}` : ''}`}
            >
              <img
                src={image.thumbnail_url ?? image.url}
                alt={image.alt}
                loading='lazy'
                className='w-full h-full object-cover transition-transform group-hover:scale-105'
              />
              <span className='absolute inset-0 bg-black/0 group-hover:bg-black/20 group-focus-visible:bg-black/20 transition-colors flex items-center justify-center'>
                <SearchIcon
                  className='text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity'
                  size='xl'
                />
              </span>
              {image.caption && (
                <span className='absolute bottom-0 left-0 right-0 bg-black/70 text-white p-2 text-sm opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity'>
                  {image.caption}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className='flex justify-center items-center gap-2'>
            <button
              className='btn btn-sm'
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              aria-label='Previous page'
            >
              <ChevronLeft size='sm' />
            </button>

            <div className='flex gap-1'>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                <button
                  key={page}
                  className={`btn btn-sm ${page === currentPage ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setCurrentPage(page)}
                  aria-label={`Page ${page}`}
                  aria-current={page === currentPage ? 'page' : undefined}
                >
                  {page}
                </button>
              ))}
            </div>

            <button
              className='btn btn-sm'
              onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              aria-label='Next page'
            >
              <ChevronRight size='sm' />
            </button>
          </div>
        )}

        <div className='text-center text-sm text-base-content/70 mt-2'>
          Showing {startIndex + 1}-{Math.min(startIndex + imagesPerPage, images.length)} of{' '}
          {images.length} images
        </div>
      </div>

      {/* Lightbox Modal */}
      {selectedImage !== null && (
        <div className='modal modal-open' onKeyDown={handleLightboxKeyDown}>
          <div
            ref={dialogRef}
            role='dialog'
            aria-modal='true'
            aria-labelledby={lightboxTitleId}
            className='modal-box max-w-6xl w-full h-full max-h-screen p-4'
          >
            <div className='flex justify-between items-center mb-4'>
              {/* aria-live announces the new position as the visitor steps through */}
              <h3 id={lightboxTitleId} className='text-lg font-semibold' aria-live='polite'>
                Image {selectedImage + 1} of {images.length}
              </h3>
              <button
                ref={closeButtonRef}
                type='button'
                className='btn btn-sm btn-circle'
                onClick={closeLightbox}
                aria-label='Close image viewer'
              >
                <CloseIcon size='sm' />
              </button>
            </div>

            <div className='relative flex justify-center items-center h-full'>
              <button
                type='button'
                className='btn btn-circle btn-primary absolute left-4 z-10'
                onClick={() => navigateLightbox('prev')}
                aria-label='Previous image'
              >
                <ChevronLeft size='md' />
              </button>

              <img
                src={images[selectedImage].url}
                alt={images[selectedImage].alt}
                className='max-w-full max-h-full object-contain'
              />

              <button
                type='button'
                className='btn btn-circle btn-primary absolute right-4 z-10'
                onClick={() => navigateLightbox('next')}
                aria-label='Next image'
              >
                <ChevronRight size='md' />
              </button>
            </div>

            {images[selectedImage].caption && (
              <div className='mt-4 text-center'>
                <p className='text-base-content/70'>{images[selectedImage].caption}</p>
              </div>
            )}
          </div>
          <div className='modal-backdrop' onClick={closeLightbox}></div>
        </div>
      )}
    </div>
  )
}

export default MediaProjectGallery

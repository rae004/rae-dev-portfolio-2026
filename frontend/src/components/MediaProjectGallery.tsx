import React, { useState } from 'react'
import { ChevronLeft, ChevronRight, SearchIcon } from './icons'
import Lightbox from './Lightbox'
import type { GalleryImage } from '../types/wordpress'

interface MediaProjectGalleryProps {
  images: GalleryImage[]
  title?: string
  imagesPerPage?: number
  /**
   * When given, the page owns the lightbox: a click reports the image's index
   * in `images` and the button that was clicked, and the gallery opens nothing
   * itself. Without it the gallery opens its own lightbox over `images`.
   */
  onSelectImage?: (index: number, opener: HTMLElement) => void
}

const MediaProjectGallery: React.FC<MediaProjectGalleryProps> = ({
  images,
  title = 'Project Gallery',
  imagesPerPage = 6,
  onSelectImage,
}) => {
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedImage, setSelectedImage] = useState<number | null>(null)

  const totalPages = Math.ceil(images.length / imagesPerPage)
  const startIndex = (currentPage - 1) * imagesPerPage
  const currentImages = images.slice(startIndex, startIndex + imagesPerPage)

  // The thumbnail that opened the lightbox, so focus can return to it on close
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)

  const openLightbox = (index: number, opener: HTMLElement) => {
    if (onSelectImage) {
      onSelectImage(startIndex + index, opener)
      return
    }
    setTrigger(opener)
    setSelectedImage(startIndex + index)
  }

  const closeLightbox = () => {
    setSelectedImage(null)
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

        <div className='text-center text-sm text-base-content/80 mt-2'>
          Showing {startIndex + 1}-{Math.min(startIndex + imagesPerPage, images.length)} of{' '}
          {images.length} images
        </div>
      </div>

      {selectedImage !== null && (
        <Lightbox
          images={images}
          index={selectedImage}
          onIndexChange={setSelectedImage}
          onClose={closeLightbox}
          returnFocusTo={trigger}
        />
      )}
    </div>
  )
}

export default MediaProjectGallery

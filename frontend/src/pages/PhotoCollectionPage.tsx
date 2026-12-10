import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useCollectionPhotos, usePhotoCollection } from '../hooks/useWordPress'
import { decodeHtml } from '../utils/decodeHtml'
import { formatPhotoCount, photoAltText, pickSize } from '../utils/photoUtils'
import Lightbox, { type LightboxImage } from '../components/Lightbox'
import PhotoWall from '../components/photos/PhotoWall'
import Breadcrumbs from '../components/Breadcrumbs'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useNoIndex } from '../hooks/useNoIndex'

// Start fetching the next page this far before the end of the wall reaches
// the viewport, so it has usually arrived by the time the visitor gets there.
const LOAD_AHEAD = '800px'

/**
 * One theme's photos: a justified wall that loads more as the visitor
 * scrolls, with each photo opening in the lightbox.
 */
const PhotoCollectionPage: React.FC = () => {
  const { collectionSlug } = useParams({ from: '/photos/$collectionSlug' })

  const {
    data: collection,
    isLoading: collectionLoading,
    error: collectionError,
    refetch: refetchCollection,
  } = usePhotoCollection(collectionSlug)

  const {
    data: photoPages,
    isLoading: photosLoading,
    error: photosError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch: refetchPhotos,
  } = useCollectionPhotos(collection?.id, { firstPage: collection?.first_page })

  const photos = useMemo(() => photoPages?.pages.flatMap(page => page.photos) ?? [], [photoPages])

  // The count the wall and lightbox number against. The photos endpoint's own
  // total is the most accurate; the collection's count covers the moment
  // before the first page arrives.
  const total = photoPages?.pages[0]?.total ?? collection?.photo_count ?? 0
  const title = collection ? decodeHtml(collection.title.rendered) : ''

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage()
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage])

  // Load the next page as the end of the wall approaches the viewport. The
  // button below does the same job for keyboards and for browsers without
  // IntersectionObserver.
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!sentinel || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          loadMore()
        }
      },
      { rootMargin: `0px 0px ${LOAD_AHEAD} 0px` }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [sentinel, loadMore])

  // Lightbox: which photo is open, and the wall button that opened it.
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)

  const lightboxImages: LightboxImage[] = useMemo(() => {
    // Enough pixels for the visitor's screen, without always fetching the
    // largest file.
    const wanted =
      typeof window === 'undefined' ? 2048 : window.innerWidth * (window.devicePixelRatio || 1)
    return photos.map((photo, index) => ({
      id: photo.id,
      url: pickSize(photo, wanted).url,
      alt: photoAltText(photo, title, index + 1, total),
    }))
  }, [photos, title, total])
  useDocumentTitle(title)
  useNoIndex(!collectionLoading && (!!collectionError || !collection))

  if (collectionLoading) {
    return (
      <div className='container mx-auto px-4 py-8'>
        {/* Tall enough to fill the first screen, so nothing visible jumps
            when the wall replaces it. */}
        <div role='status' className='flex justify-center items-center min-h-[70vh]'>
          <span className='loading loading-spinner loading-lg'></span>
          <span className='ml-3'>Loading photos...</span>
        </div>
      </div>
    )
  }

  if (collectionError) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: 'Not found' }]} />
        <div role='alert' className='alert alert-error'>
          <span>Unable to load this collection. {collectionError.message}</span>
          <button type='button' className='btn btn-sm' onClick={() => refetchCollection()}>
            Try again
          </button>
        </div>
        <Link to='/photos' className='btn btn-primary mt-4'>
          Back to Photos
        </Link>
      </div>
    )
  }

  if (!collection) {
    return (
      <div className='container mx-auto px-4 py-8'>
        <Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: 'Not found' }]} />
        <div role='alert' className='alert alert-warning'>
          <span>That photo collection could not be found.</span>
        </div>
        <Link to='/photos' className='btn btn-primary mt-4'>
          Back to Photos
        </Link>
      </div>
    )
  }

  return (
    <div className='container mx-auto px-4 py-8'>
      <Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: title }]} />

      <header className='mb-8'>
        <h1 className='text-4xl font-bold'>{title}</h1>
        <p className='mt-2 text-base-content/80'>{formatPhotoCount(total)}</p>
      </header>

      {photosLoading && (
        <div role='status' className='flex justify-center items-center min-h-[70vh]'>
          <span className='loading loading-spinner loading-lg'></span>
          <span className='ml-3'>Loading photos...</span>
        </div>
      )}

      {photosError && photos.length === 0 && (
        <div role='alert' className='alert alert-error'>
          <span>Unable to load these photos. {photosError.message}</span>
          <button type='button' className='btn btn-sm' onClick={() => refetchPhotos()}>
            Try again
          </button>
        </div>
      )}

      {!photosLoading && !photosError && photos.length === 0 && (
        <p className='py-16 text-center text-base-content/80'>
          There are no photos in this collection yet.
        </p>
      )}

      {photos.length > 0 && (
        <PhotoWall
          photos={photos}
          themeTitle={title}
          total={total}
          onOpen={(index, opener) => {
            setTrigger(opener)
            setOpenIndex(index)
          }}
        />
      )}

      {hasNextPage && (
        <div className='mt-8 flex flex-col items-center gap-3'>
          <div ref={setSentinel} aria-hidden='true' />
          <button
            type='button'
            className='btn btn-outline'
            onClick={loadMore}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? 'Loading more photos...' : 'Load more photos'}
          </button>
          <p className='text-sm text-base-content/80'>
            Showing {photos.length} of {total}
          </p>
        </div>
      )}

      {/* A later page failed after earlier ones loaded: keep the wall, offer a retry. */}
      {photosError && photos.length > 0 && (
        <div role='alert' className='alert alert-warning mt-8'>
          <span>Some photos could not be loaded.</span>
          <button type='button' className='btn btn-sm' onClick={() => fetchNextPage()}>
            Try again
          </button>
        </div>
      )}

      <div className='mt-12 flex justify-center'>
        <Link to='/photos' className='btn btn-primary'>
          Back to Photos
        </Link>
      </div>

      {openIndex !== null && lightboxImages[openIndex] && (
        <Lightbox
          images={lightboxImages}
          index={openIndex}
          total={total}
          onIndexChange={setOpenIndex}
          onClose={() => setOpenIndex(null)}
          onNearEnd={loadMore}
          showCaptions={false}
          returnFocusTo={trigger}
        />
      )}
    </div>
  )
}

export default PhotoCollectionPage

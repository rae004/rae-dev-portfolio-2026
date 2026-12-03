import { FEATURED_COVER_SIZES } from '../../config/earlyApi'
import React from 'react'
import { Link } from '@tanstack/react-router'
import type { PhotoCollection } from '../../types/wordpress'
import { decodeHtml } from '../../utils/decodeHtml'
import { formatPhotoCount } from '../../utils/photoUtils'
import PhotoImage from './PhotoImage'

interface CollectionTileProps {
  collection: PhotoCollection
  /** The first tile is shown larger, as the page's opening image. */
  featured?: boolean
  /** Load the cover straight away (for tiles in the first screen). */
  eager?: boolean
}

/**
 * One theme on the Photos landing page: its cover photo with the theme's
 * name and photo count over it, linking to the theme's page.
 */
const CollectionTile: React.FC<CollectionTileProps> = ({
  collection,
  featured = false,
  eager = false,
}) => {
  const title = decodeHtml(collection.title.rendered)

  return (
    <Link
      to='/photos/$collectionSlug'
      params={{ collectionSlug: collection.slug }}
      className={`group relative block overflow-hidden rounded-2xl bg-base-300 shadow-xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-primary ${
        featured
          ? 'aspect-[4/5] sm:aspect-[16/9] lg:aspect-auto lg:h-full lg:min-h-[28rem]'
          : 'aspect-[4/5]'
      }`}
    >
      {collection.cover && (
        // Decorative: the link is named by the theme's title below.
        <PhotoImage
          photo={collection.cover}
          alt=''
          eager={eager}
          // The featured cover is the largest thing on the page's first screen.
          priority={featured}
          sizes={
            featured
              ? FEATURED_COVER_SIZES
              : '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'
          }
          className='absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out motion-safe:group-hover:scale-105 motion-safe:group-focus-visible:scale-105'
        />
      )}

      {/* Darken the lower half so the title reads over any photo and theme. */}
      <span
        aria-hidden='true'
        className='absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent'
      />

      <span className='absolute inset-x-0 bottom-0 p-6 text-white'>
        <span
          className={`block font-bold leading-tight motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:-translate-y-1 ${
            featured ? 'text-3xl md:text-5xl' : 'text-2xl md:text-3xl'
          }`}
        >
          {title}
        </span>
        <span className='mt-1 block text-sm text-white/80'>
          {formatPhotoCount(collection.photo_count)}
        </span>
      </span>
    </Link>
  )
}

export default CollectionTile

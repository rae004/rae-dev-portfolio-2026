import React from 'react'
import { usePhotoCollections } from '../hooks/useWordPress'
import CollectionTile from '../components/photos/CollectionTile'
import Reveal from '../components/photos/Reveal'
import Breadcrumbs from '../components/Breadcrumbs'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

/**
 * Photos landing page: one large cover tile per theme.
 *
 * Themes come from WordPress photo collections, in the order set there. A
 * theme with no photos yet is left out rather than shown as an empty tile.
 */
const PhotosPage: React.FC = () => {
  const { data: collections, isLoading, error, refetch } = usePhotoCollections()

  const themes = (collections ?? []).filter(collection => collection.photo_count > 0)

  useDocumentTitle('Photos')

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <Breadcrumbs items={[{ label: 'Photos' }]} />
        <h1 className='text-4xl font-bold mb-8'>Photos</h1>

        {isLoading && (
          <div
            role='status'
            aria-label='Loading photos'
            className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3'
          >
            {[0, 1, 2].map(placeholder => (
              <div
                key={placeholder}
                className='aspect-[4/5] rounded-2xl bg-base-300 motion-safe:animate-pulse'
              />
            ))}
          </div>
        )}

        {error && (
          <div role='alert' className='alert alert-error'>
            <span>Unable to load photos. {error.message}</span>
            <button type='button' className='btn btn-sm' onClick={() => refetch()}>
              Try again
            </button>
          </div>
        )}

        {!isLoading && !error && themes.length === 0 && (
          <div className='text-center py-16'>
            <h2 className='text-2xl font-semibold mb-2'>No photos yet</h2>
            <p className='text-base-content/80'>Photo collections will appear here soon.</p>
          </div>
        )}

        {themes.length > 0 && (
          <div className='grid gap-6 sm:grid-cols-2 lg:grid-cols-3'>
            {themes.map((collection, index) => (
              <Reveal key={collection.id} className={index === 0 ? 'sm:col-span-2' : ''}>
                <CollectionTile
                  collection={collection}
                  featured={index === 0}
                  // The first row is in view on arrival; the rest can wait.
                  eager={index < 2}
                />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default PhotosPage

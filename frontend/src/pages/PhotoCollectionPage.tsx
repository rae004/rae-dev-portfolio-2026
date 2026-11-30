import React from 'react'
import { useParams } from '@tanstack/react-router'

/**
 * One theme's photos.
 *
 * Placeholder. The photo wall arrives with the "Photos 3: The experience"
 * milestone; this exists so the route can be wired up first.
 */
const PhotoCollectionPage: React.FC = () => {
  const { collectionSlug } = useParams({ from: '/photos/$collectionSlug' })

  return (
    <div className='container mx-auto px-4 py-8'>
      <div className='max-w-6xl mx-auto'>
        <h1 className='text-4xl font-bold mb-8'>Photos</h1>
        <p className='text-base-content/70'>{collectionSlug}</p>
      </div>
    </div>
  )
}

export default PhotoCollectionPage

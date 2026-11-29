import { createFileRoute } from '@tanstack/react-router'
import PhotoCollectionPage from '../../pages/PhotoCollectionPage'

export const Route = createFileRoute('/photos/$collectionSlug')({
  component: PhotoCollectionPage,
})

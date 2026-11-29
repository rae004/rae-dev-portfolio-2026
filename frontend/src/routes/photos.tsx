import { createFileRoute, Outlet, redirect, useMatches as UseMatches } from '@tanstack/react-router'
import PhotosPage from '../pages/PhotosPage'
import { FEATURES } from '../config/features'

export const Route = createFileRoute('/photos')({
  // While Photos is switched off, a direct visit to /photos (or to any theme
  // under it: a parent's beforeLoad runs for its children too) goes home
  // instead of showing an unfinished page. The routes stay registered so
  // switching the feature on is a one-flag change.
  beforeLoad: () => {
    if (!FEATURES.photos) throw redirect({ to: '/' })
  },
  component: () => {
    const matches = UseMatches()

    // Check if we have any child routes active (like /photos/$collectionSlug)
    const hasChildRoute = matches.some(
      match => match.id !== '/photos' && match.id.startsWith('/photos/')
    )

    // If we have child routes, render the outlet, otherwise render PhotosPage
    return hasChildRoute ? <Outlet /> : <PhotosPage />
  },
})

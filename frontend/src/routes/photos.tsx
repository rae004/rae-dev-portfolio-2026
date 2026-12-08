import { createFileRoute, redirect } from '@tanstack/react-router'
import { FEATURES } from '../config/features'

// Layout for /photos and every collection under it. It renders nothing of its
// own (the default is the matched child); it exists for the feature switch.
export const Route = createFileRoute('/photos')({
  // While Photos is switched off, a direct visit to /photos (or to any theme
  // under it: a parent's beforeLoad runs for its children too) goes home
  // instead of showing an unfinished page. The routes stay registered so
  // switching the feature on is a one-flag change.
  beforeLoad: () => {
    if (!FEATURES.photos) throw redirect({ to: '/' })
  },
})

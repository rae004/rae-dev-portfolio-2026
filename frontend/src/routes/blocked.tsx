import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

// Loaded on demand. (The reCAPTCHA gate renders BlockedPage itself; this route
// only serves a direct visit to /blocked.)
export const Route = createFileRoute('/blocked')({
  component: lazyRouteComponent(() => import('../pages/BlockedPage')),
})
